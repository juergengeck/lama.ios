/**
 * Verifiable Credential (VC) Manager
 *
 * Handles the exchange and verification of DeviceIdentityCredentials.
 */

import { IQuicTransport, DeviceIdentityCredential, VCRequestMessage, VCPresentationMessage, NetworkServiceType } from '../interfaces';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import Debug from 'debug';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'; 
import type { Person } from '@refinio/one.core/lib/recipes.js';
import * as tweetnacl from 'tweetnacl';
import { QuicTransport } from '../transport/QuicTransport';
import { UdpRemoteInfo } from '../UdpModel';
import { CredentialVerifier } from '../credentials/CredentialVerifier';

// Use one.core crypto helpers instead of direct imports
import { createCryptoHash } from '@refinio/one.core/lib/system/crypto-helpers.js';

const debug = Debug('one:vc:manager');

// Type alias for the function that gets an issuer's public key
export type GetIssuerPublicKeyFunc = (issuerPersonId: SHA256IdHash<Person>) => Promise<string | null>;

// Type alias for the function that verifies a VC's signature
export type VerifyVCSignatureFunc = (
  canonicalizedVcData: string, 
  signatureValue: string, // Expected to be base64url or raw binary hex, function should handle parsing
  issuerPublicKeyHex: string,
  proofType: string // e.g., "Ed25519Signature2020"
) => Promise<boolean>;

export interface VCManagerConfig {
  transport: IQuicTransport;
  ownPersonId: SHA256IdHash<Person>; 
  getIssuerPublicKey: GetIssuerPublicKeyFunc;
  verifyVCSignature: VerifyVCSignatureFunc;
  trustedIssuers?: SHA256IdHash<Person>[]; 
}

export interface VerifiedVCInfo {
  vc: DeviceIdentityCredential;
  subjectPublicKeyHex: string;
  subjectDeviceId: string;
  issuerPersonId: SHA256IdHash<Person>;
}

export class VCManager {
  private transport: IQuicTransport;
  private config: VCManagerConfig;
  private initialized: boolean = false;
  private verifiedCache: Map<string, { info: VerifiedVCInfo, timestamp: number }> = new Map();
  // private vcRequestTimeoutMs: number = 10000; // Not used in current simplified fetchAndVerifyVC

  public readonly onVCVerified = new OEvent<(verifiedInfo: VerifiedVCInfo) => void>();
  public readonly onVCVerificationFailed = new OEvent<(deviceId: string, reason: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  constructor(config: VCManagerConfig) {
    this.config = config;
    this.transport = config.transport;
    debug('VCManager created');
  }

  public async init(): Promise<boolean> {
    if (this.initialized) return true;
    debug('Initializing VCManager...');
    try {
      this.transport.addService(NetworkServiceType.VC_EXCHANGE_SERVICE, this.handleVCMessage.bind(this));
      this.initialized = true;
      debug('VCManager initialized successfully.');
      return true;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.onError.emit(err);
      debug('VCManager initialization failed:', err);
      return false;
    }
  }

  public async fetchAndVerifyVC(remoteDeviceId: string, remoteAddress: string, remotePort: number): Promise<void> {
    if (!this.initialized) {
      const err = new Error('VCManager not initialized.');
      this.onError.emit(err);
      this.onVCVerificationFailed.emit(remoteDeviceId, err.message); // Notify failure
      return;
    }
    if (remoteDeviceId === this.config.ownPersonId) {
        debug('Skipping VC request to self.');
        // Optionally emit a specific event or handle as a pre-verified self-identity if needed
        return;
    }

    debug(`Requesting VC from ${remoteDeviceId} at ${remoteAddress}:${remotePort}`);
    try {
      const requestMessage: VCRequestMessage = { type: 'request_vc' };
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.VC_EXCHANGE_SERVICE]),
        Buffer.from(JSON.stringify(requestMessage))
      ]);
      await this.transport.send(packet, remoteAddress, remotePort);
      debug(`VC request sent to ${remoteDeviceId}`);
      // Response will be handled by handleVCMessage, which will emit events.
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.onError.emit(err);
      this.onVCVerificationFailed.emit(remoteDeviceId, `Error requesting VC: ${err.message}`);
    }
  }

  private async handleVCMessage(data: Buffer, rinfo: { address: string, port: number }): Promise<void> {
    debug(`VC_EXCHANGE_SERVICE: Received message from ${rinfo.address}:${rinfo.port}`);
    let messagePayload;
    try {
      messagePayload = JSON.parse(data.toString());
    } catch (e) {
      debug('Failed to parse VC message JSON:', e);
      this.onError.emit(new Error('Invalid VC message format'));
      return;
    }

    if (messagePayload.type === 'present_vc') {
      const presentation = messagePayload as VCPresentationMessage;
      const vc = presentation.vc;
      const subjectDeviceId = vc.credentialSubject.id;
      debug(`Received VCPresentationMessage from ${subjectDeviceId} (issuer: ${vc.issuer})`);

      const issuerPersonId = vc.issuer as SHA256IdHash<Person>;
      let isIssuerTrusted = false;
      if (this.config.trustedIssuers && this.config.trustedIssuers.includes(issuerPersonId)) {
        isIssuerTrusted = true;
      } else if (issuerPersonId === this.config.ownPersonId) {
        isIssuerTrusted = true;
        debug(`VC issuer ${issuerPersonId} is self (ownPersonId), considered trusted.`);
      } else {
        debug(`Issuer ${issuerPersonId} not in explicit trust list and not self. Verification will depend on external trust policy if implemented.`);
        // For Phase 1, if not self and not in trustedIssuers, we might reject, or rely on a global policy.
        // For now, let's assume if not explicitly trusted, it's a failure for this basic manager.
        // isIssuerTrusted = false; // Or, let it proceed and higher layers decide if the issuer is acceptable.
      }

      if (!isIssuerTrusted) {
        this.onVCVerificationFailed.emit(subjectDeviceId, `Issuer ${issuerPersonId} not trusted by VCManager policy.`);
        return;
      }

      const issuerPublicKeyHex = await this.config.getIssuerPublicKey(issuerPersonId);
      if (!issuerPublicKeyHex) {
        this.onVCVerificationFailed.emit(subjectDeviceId, `Could not retrieve public key for issuer ${issuerPersonId}.`);
        return;
      }
      
      const vcDataToVerify = { ...vc };
      delete (vcDataToVerify as any).proof; 
      // IMPORTANT: Use a stable JSON canonicalization method here instead of JSON.stringify
      const canonicalizedVcData = JSON.stringify(vcDataToVerify); // Placeholder!

      // VerifyVCSignatureFunc will handle hex to byte conversion for its inputs if needed
      const signatureValid = await this.config.verifyVCSignature(
        canonicalizedVcData, 
        vc.proof.proofValue, // vc.proof.proofValue is base64url string from VC spec
        issuerPublicKeyHex,
        vc.proof.type
      );

      if (!signatureValid) {
        this.onVCVerificationFailed.emit(subjectDeviceId, 'VC signature verification failed.');
        return;
      }
      debug(`VC signature for ${subjectDeviceId} is valid.`);

      if (vc.expirationDate && new Date(vc.expirationDate) < new Date()) {
        this.onVCVerificationFailed.emit(subjectDeviceId, 'VC has expired.');
        return;
      }

      const verifiedInfo: VerifiedVCInfo = {
        vc,
        subjectDeviceId: vc.credentialSubject.id,
        subjectPublicKeyHex: vc.credentialSubject.publicKeyHex,
        issuerPersonId,
      };
      
      this.verifiedCache.set(subjectDeviceId, { info: verifiedInfo, timestamp: Date.now() });
      this.onVCVerified.emit(verifiedInfo);
      debug(`VC for ${subjectDeviceId} successfully verified and processed.`);

    } else if (messagePayload.type === 'request_vc') {
      debug(`Received VCRequestMessage from ${rinfo.address}. This instance is primarily a verifier and does not auto-respond with its own VC.`);
      // Logic for this instance to *present* its own VC would be initiated by a higher layer, 
      // e.g., AppModel deciding to send its VC to a peer.
    } else {
      debug('Received unknown message type on VC_EXCHANGE_SERVICE:', messagePayload);
    }
  }

  public getVerifiedInfo(deviceId: string): VerifiedVCInfo | null {
    const entry = this.verifiedCache.get(deviceId);
    // Example cache TTL: 1 hour for explicitly trusted, 1 minute otherwise (or if not specified)
    const cacheDuration = (this.config.trustedIssuers && this.config.trustedIssuers.length > 0) ? 3600000 : 60000;
    if (entry && (Date.now() - entry.timestamp < cacheDuration)) { 
        return entry.info;
    }
    this.verifiedCache.delete(deviceId); // Remove stale entry
    return null;
  }

  public async shutdown(): Promise<void> {
    debug('Shutting down VCManager...');
    this.transport.removeService(NetworkServiceType.VC_EXCHANGE_SERVICE);
    this.verifiedCache.clear();
    debug('VCManager shutdown complete.');
  }
} 
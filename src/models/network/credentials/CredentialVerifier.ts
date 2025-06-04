/**
 * Credential Verification Module
 * 
 * Provides device authentication without relying on TLS certificates.
 * This implements a custom credential system on top of our QUIC transport.
 */

import { IQuicTransport, NetworkServiceType } from '../interfaces';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import Debug from 'debug';

// Expo and TweetNaCl for crypto operations
import * as expoCrypto from 'expo-crypto';
import * as tweetnacl from 'tweetnacl';

// Import buffer conversion utilities from one.core
// Adjust the path if the primary export is different, e.g., directly from '@refinio/one.core/lib/system/buffer'
import { fromString } from '@refinio/one.core/lib/system/expo/buffer.js';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:credentials:verifier');

// --- Helper functions for Uint8Array and Hex conversion ---
function hexToUint8Array(hexString: string): Uint8Array {
  if (hexString.length % 2 !== 0) {
    throw new Error('Invalid hex string');
  }
  const byteArray = new Uint8Array(hexString.length / 2);
  for (let i = 0; i < byteArray.length; i++){
    byteArray[i] = parseInt(hexString.substring(i * 2, i * 2 + 2), 16);
  }
  return byteArray;
}

function uint8ArrayToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('hex'); // Using Buffer for robust conversion
}
// --- End Helper functions ---

/**
 * Credential types
 */
export enum CredentialType {
  CHALLENGE_REQUEST = 1,
  CHALLENGE_RESPONSE = 2,
  VERIFICATION_SUCCESS = 3,
  VERIFICATION_FAILURE = 4
}

/**
 * Credential status
 */
export enum CredentialStatus {
  UNKNOWN = 'unknown',
  PENDING = 'pending',
  VERIFIED = 'verified',
  REJECTED = 'rejected'
}

/**
 * Credential data structure
 */
export interface Credential {
  deviceId: string;
  publicKey: string; // Stored as hex
  issuedAt: number;
  expiresAt: number;
  signature: string; // Stored as hex
}

/**
 * Credential verification configuration
 */
export interface CredentialVerifierConfig {
  deviceId: string;
  // For tweetnacl.sign, secretKey is 64 bytes (seed + publicKey). Store as hex.
  secretKey: string; 
  publicKey: string; // Own public key, store as hex.
  
  challengeTimeout: number;
  credentialTtl: number;
}

/**
 * Credential Verifier
 * 
 * Handles device credentials verification and management using Expo/TweetNaCl crypto.
 */
export class CredentialVerifier {
  // Transport layer
  private transport: IQuicTransport;
  
  // Credential state
  private initialized: boolean = false;
  private pendingChallenges: Map<string, {
    deviceId: string;
    challenge: string;
    timestamp: number;
  }> = new Map();
  
  // Verified credentials cache
  private verifiedCredentials: Map<string, {
    credential: Credential;
    status: CredentialStatus;
    lastVerified: number;
  }> = new Map();
  
  // Events
  public readonly onCredentialVerified = new OEvent<(deviceId: string, credential: Credential) => void>();
  public readonly onCredentialRejected = new OEvent<(deviceId: string, reason: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  
  // Default configuration
  private static DEFAULT_CONFIG: Partial<CredentialVerifierConfig> = {
    challengeTimeout: 30000, // 30 seconds
    credentialTtl: 86400000  // 24 hours
  };
  
  private config: CredentialVerifierConfig;
  
  /**
   * Create a credential verifier instance
   */
  constructor(
    config: CredentialVerifierConfig,
    transport: IQuicTransport
  ) {
    // Apply defaults
    this.config = {
      ...CredentialVerifier.DEFAULT_CONFIG as any,
      ...config
    };
    
    this.transport = transport;
    
    // Validate key lengths using enhanced Buffer (now properly TypedArray compatible)
    try {
      const secretKeyBytes = Buffer.from(this.config.secretKey, 'hex');
      const publicKeyBytes = Buffer.from(this.config.publicKey, 'hex');
      
      if (secretKeyBytes.length !== tweetnacl.sign.secretKeyLength) {
        throw new Error(`Secret key must be ${tweetnacl.sign.secretKeyLength} bytes`);
      }
      
      if (publicKeyBytes.length !== tweetnacl.sign.publicKeyLength) {
        throw new Error(`Public key must be ${tweetnacl.sign.publicKeyLength} bytes`);
      }
      
      console.log('[CredentialVerifier] Key validation successful');
    } catch (error) {
      console.error('[CredentialVerifier] Key validation failed:', error);
      throw error;
    }

    debug('Created CredentialVerifier');
  }
  
  /**
   * Initialize the credential verifier
   */
  public async init(): Promise<boolean> {
    if (this.initialized) {
      debug('Already initialized');
      return true;
    }
    
    debug('Initializing credential verifier');
    
    try {
      // Register credential service handler using NetworkServiceType
      this.transport.addService(NetworkServiceType.CREDENTIAL_SERVICE, this.handleCredentialMessage.bind(this));
      
      // Start credential cleanup timer
      setInterval(() => {
        this.cleanupExpiredCredentials();
      }, 3600000); // Run every hour
      
      this.initialized = true;
      debug('Credential verifier initialized successfully');
      return true;
    } catch (error) {
      debug('Error initializing credential verifier:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }
  
  /**
   * Verify a device's credential
   * 
   * @param deviceId The device ID to verify
   * @param address The device's network address
   * @param port The device's port
   * @returns Promise resolving to the verification result
   */
  public async verifyCredential(deviceId: string, address: string, port: number): Promise<boolean> {
    debug(`Verifying credential for device ${deviceId} at ${address}:${port}`);
    console.log(`[CredentialVerifier] Starting credential verification for device ${deviceId} at ${address}:${port}`);
    
    // Check if we have a recent verified credential
    const existing = this.verifiedCredentials.get(deviceId);
    if (existing && existing.status === CredentialStatus.VERIFIED) {
      const now = Date.now();
      if (now - existing.lastVerified < this.config.credentialTtl) {
        debug(`Using cached credential verification for ${deviceId}`);
        console.log(`[CredentialVerifier] Using cached credential for ${deviceId} (verified ${(now - existing.lastVerified) / 1000} seconds ago)`);
        return true;
      }
    }
    
    try {
      const challengeBytes = new Uint8Array(32);
      
      // Generate secure random challenge
      // In Node.js you'd use crypto.randomBytes, but for React Native we adapt:
      const randomValues = await expoCrypto.getRandomBytesAsync(32);
      for (let i = 0; i < 32; i++) {
        challengeBytes[i] = randomValues[i];
      }
      
      // Convert to hex for transport
      const challengeHex = Buffer.from(challengeBytes).toString('hex');
      
      // Store pending challenge
      this.pendingChallenges.set(challengeHex, {
        deviceId,
        challenge: challengeHex,
        timestamp: Date.now()
      });
      
      console.log(`[CredentialVerifier] Generated challenge for ${deviceId}: ${challengeHex.substring(0, 16)}... (full length: ${challengeHex.length})`);
      
      // Create challenge request
      const request = {
        type: CredentialType.CHALLENGE_REQUEST,
        deviceId: this.config.deviceId,
        challenge: challengeHex,
        timestamp: Date.now()
      };
      
      // Serialize message
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.CREDENTIAL_SERVICE]), // Use NetworkServiceType
        Buffer.from(JSON.stringify(request))    // JSON payload
      ]);
      
      console.log(`[CredentialVerifier] Sending challenge request to ${address}:${port}`);
      
      // Send challenge
      await this.transport.send(packet, address, port);
      
      debug(`Challenge request sent to ${deviceId}`);
      
      // Set up timeout
      const timeoutPromise = new Promise<boolean>((resolve) => {
        setTimeout(() => {
          // Check if challenge was verified
          const current = this.verifiedCredentials.get(deviceId);
          if (current && current.status === CredentialStatus.VERIFIED) {
            resolve(true);
          } else {
            // Clean up pending challenge
            if (this.pendingChallenges.has(challengeHex)) {
              this.pendingChallenges.delete(challengeHex);
              console.log(`[CredentialVerifier] Challenge timeout for ${deviceId}`);
            }
            resolve(false);
          }
        }, this.config.challengeTimeout);
      });
      
      // Wait for verification result or timeout
      return timeoutPromise;
    } catch (error) {
      console.error(`[CredentialVerifier] Error in verifyCredential for ${deviceId}:`, error);
      debug('Error verifying credential:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }
  
  /**
   * Handle incoming credential messages
   */
  private handleCredentialMessage(data: Buffer, rinfo: any): void {
    debug(`Received credential message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    console.log(`[CredentialVerifier] Received credential message from ${rinfo.address}:${rinfo.port} (${data.length} bytes)`);
    
    try {
      // Parse message
      const message = JSON.parse(data.toString());
      
      if (!message.type) {
        console.warn(`[CredentialVerifier] Invalid credential message received: missing type`);
        debug('Invalid credential message:', message);
        return;
      }
      
      // Log message type
      let typeName = "UNKNOWN";
      switch (message.type) {
        case CredentialType.CHALLENGE_REQUEST:
          typeName = "CHALLENGE_REQUEST";
          break;
        case CredentialType.CHALLENGE_RESPONSE:
          typeName = "CHALLENGE_RESPONSE";
          break;
        case CredentialType.VERIFICATION_SUCCESS:
          typeName = "VERIFICATION_SUCCESS";
          break;
        case CredentialType.VERIFICATION_FAILURE:
          typeName = "VERIFICATION_FAILURE";
          break;
      }
      
      console.log(`[CredentialVerifier] Message type: ${typeName} (${message.type}) from deviceId: ${message.deviceId || 'unknown'}`);
      
      // Handle based on message type
      switch (message.type) {
        case CredentialType.CHALLENGE_REQUEST:
          this.handleChallengeRequest(message, rinfo);
          break;
        case CredentialType.CHALLENGE_RESPONSE:
          this.handleChallengeResponse(message, rinfo);
          break;
        default:
          console.warn(`[CredentialVerifier] Unhandled credential message type: ${message.type}`);
          debug(`Unknown credential message type: ${message.type}`);
      }
    } catch (error) {
      console.error(`[CredentialVerifier] Error handling credential message:`, error);
      debug('Error handling credential message:', error);
    }
  }
  
  /**
   * Handle challenge request from another device
   */
  private async handleChallengeRequest(request: any, rinfo: any): Promise<void> {
    debug(`Handling challenge request from ${request.deviceId} (${rinfo.address}:${rinfo.port})`);
    console.log(`[CredentialVerifier] Handling challenge request from ${request.deviceId} (${rinfo.address}:${rinfo.port})`);
    console.log(`[CredentialVerifier] Challenge: ${request.challenge.substring(0, 16)}... (full length: ${request.challenge.length})`);
    
    try {
      // Sign the challenge
      console.log(`[CredentialVerifier] Signing challenge with our secretKey (length: ${this.config.secretKey.length})`);
      const signature = this.signChallenge(request.challenge);
      
      // Create challenge response
      const response = {
        type: CredentialType.CHALLENGE_RESPONSE,
        deviceId: this.config.deviceId,
        challenge: request.challenge,
        signature,
        publicKey: this.config.publicKey,
        timestamp: Date.now()
      };
      
      console.log(`[CredentialVerifier] Created response with signature: ${signature.substring(0, 16)}... (length: ${signature.length})`);
      
      // Serialize message
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.CREDENTIAL_SERVICE]), // Use NetworkServiceType
        Buffer.from(JSON.stringify(response))   // JSON payload
      ]);
      
      // Send response
      await this.transport.send(packet, rinfo.address, rinfo.port);
      console.log(`[CredentialVerifier] Challenge response sent to ${request.deviceId} at ${rinfo.address}:${rinfo.port}`);
      debug(`Challenge response sent to ${request.deviceId}`);
    } catch (error) {
      console.error(`[CredentialVerifier] Error handling challenge request:`, error);
      debug('Error handling challenge request:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }
  
  /**
   * Handle challenge response from another device
   */
  private async handleChallengeResponse(response: any, rinfo: any): Promise<void> {
    debug(`Handling challenge response from ${response.deviceId} (${rinfo.address}:${rinfo.port})`);
    console.log(`[CredentialVerifier] Handling challenge response from ${response.deviceId} (${rinfo.address}:${rinfo.port})`);
    
    try {
      // Find the pending challenge
      const pending = this.pendingChallenges.get(response.challenge);
      
      if (!pending || pending.deviceId !== response.deviceId) {
        console.warn(`[CredentialVerifier] No valid pending challenge found for ${response.deviceId} with challenge ${response.challenge.substring(0, 16)}...`);
        debug(`No valid pending challenge found for ${response.deviceId} with challenge ${response.challenge}`);
        return;
      }
      
      console.log(`[CredentialVerifier] Found matching pending challenge for ${response.deviceId}`);
      console.log(`[CredentialVerifier] Verifying signature: ${response.signature.substring(0, 16)}... (length: ${response.signature.length})`);
      console.log(`[CredentialVerifier] Using publicKey: ${response.publicKey.substring(0, 16)}... (length: ${response.publicKey.length})`);
      
      // Verify the signature
      const isValid = this.verifySignature(
        response.deviceId,
        response.challenge,
        response.signature,
        response.publicKey
      );
      
      console.log(`[CredentialVerifier] Signature verification result: ${isValid ? 'VALID ✓' : 'INVALID ✗'}`);
      
      // Create result message
      const resultMessage = {
        type: isValid ? CredentialType.VERIFICATION_SUCCESS : CredentialType.VERIFICATION_FAILURE,
        deviceId: this.config.deviceId,
        targetDeviceId: response.deviceId,
        timestamp: Date.now()
      };
      
      // Serialize message
      const packet = Buffer.concat([
        Buffer.from([NetworkServiceType.CREDENTIAL_SERVICE]), // Use NetworkServiceType
        Buffer.from(JSON.stringify(resultMessage)) // JSON payload
      ]);
      
      // Send result
      await this.transport.send(packet, rinfo.address, rinfo.port);
      console.log(`[CredentialVerifier] Sent verification ${isValid ? 'SUCCESS' : 'FAILURE'} to ${response.deviceId}`);
      
      // Update credential status
      if (isValid) {
        const credential: Credential = {
          deviceId: response.deviceId,
          publicKey: response.publicKey,
          issuedAt: Date.now(),
          expiresAt: Date.now() + this.config.credentialTtl,
          signature: response.signature
        };
        
        this.setCredentialStatus(response.deviceId, CredentialStatus.VERIFIED, credential);
        console.log(`[CredentialVerifier] Credential VERIFIED for ${response.deviceId}`);
        debug(`Credential verified for ${response.deviceId}`);
      } else {
        this.setCredentialStatus(response.deviceId, CredentialStatus.REJECTED, 'Invalid signature');
        console.log(`[CredentialVerifier] Credential REJECTED for ${response.deviceId}: Invalid signature`);
        debug(`Credential rejected for ${response.deviceId}: Invalid signature`);
      }
      
      // Remove from pending challenges
      this.pendingChallenges.delete(response.challenge);
    } catch (error) {
      console.error(`[CredentialVerifier] Error handling challenge response:`, error);
      debug('Error handling challenge response:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }
  
  /**
   * Sign a challenge with our private key
   */
  private signChallenge(challengeHex: string): string {
    try {
      // Use enhanced Buffer.from() which should now be TypedArray compatible
      const messageBytes = Buffer.from(challengeHex, 'hex');
      const secretKeyBytes = Buffer.from(this.config.secretKey, 'hex');
      
      if (secretKeyBytes.length !== tweetnacl.sign.secretKeyLength) {
          const errorMsg = `Invalid secretKey length. Expected ${tweetnacl.sign.secretKeyLength}, got ${secretKeyBytes.length}`;
          console.error(`[CredentialVerifier] ${errorMsg}`);
          throw new Error(errorMsg);
      }

      const signatureBytes = tweetnacl.sign(messageBytes, secretKeyBytes);
      // Use Buffer.toString('hex') since it should now work properly
      const signatureHex = Buffer.from(signatureBytes).toString('hex');
      console.log(`[CredentialVerifier] Generated signature: ${signatureHex.substring(0, 16)}... (length: ${signatureHex.length})`);
      return signatureHex;
    } catch (e:any) {
        console.error(`[CredentialVerifier] Error during signChallenge:`, e);
        debug('Error during signChallenge:', e);
        throw new Error(`Signing challenge failed: ${e.message}`);
    }
  }
  
  /**
   * Verify a signature from another device
   */
  private verifySignature(deviceId: string, challengeHex: string, signatureHex: string, publicKeyHex: string): boolean {
    try {
      // Use enhanced Buffer.from() which should now be TypedArray compatible
      const messageBytes = Buffer.from(challengeHex, 'hex');
      const signatureBytes = Buffer.from(signatureHex, 'hex');
      const publicKeyBytes = Buffer.from(publicKeyHex, 'hex');

      if (publicKeyBytes.length !== tweetnacl.sign.publicKeyLength) {
        debug(`Invalid public key length for device ${deviceId}: ${publicKeyBytes.length} bytes`);
        return false;
      }
      if (signatureBytes.length !== tweetnacl.sign.signatureLength) {
        debug(`Invalid signature length for device ${deviceId}: ${signatureBytes.length} bytes`);
        return false;
      }
      return tweetnacl.sign.detached.verify(messageBytes, signatureBytes, publicKeyBytes);
    } catch (error) {
      debug(`Error verifying signature for ${deviceId}:`, error);
      return false;
    }
  }
  
  /**
   * Update credential status
   */
  private setCredentialStatus(deviceId: string, status: CredentialStatus, credentialOrReason: Credential | string): void {
    if (typeof credentialOrReason === 'string') {
      // This is a rejection reason
      this.verifiedCredentials.set(deviceId, {
        credential: null as any,
        status,
        lastVerified: Date.now()
      });
      
      this.onCredentialRejected.emit(deviceId, credentialOrReason);
    } else {
      // This is a verified credential
      this.verifiedCredentials.set(deviceId, {
        credential: credentialOrReason,
        status,
        lastVerified: Date.now()
      });
      
      this.onCredentialVerified.emit(deviceId, credentialOrReason);
    }
  }
  
  /**
   * Cleanup expired credentials and challenges
   */
  private cleanupExpiredCredentials(): void {
    const now = Date.now();
    
    // Clean up expired credentials
    for (const [deviceId, entry] of this.verifiedCredentials.entries()) {
      if (entry.status === CredentialStatus.VERIFIED) {
        if (entry.credential.expiresAt < now) {
          debug(`Credential expired for ${deviceId}`);
          this.verifiedCredentials.delete(deviceId);
        }
      } else if (now - entry.lastVerified > this.config.credentialTtl) {
        // Clean up old rejected entries
        this.verifiedCredentials.delete(deviceId);
      }
    }
    
    // Clean up expired challenges
    for (const [challenge, entry] of this.pendingChallenges.entries()) {
      if (now - entry.timestamp > this.config.challengeTimeout) {
        debug(`Challenge expired for ${entry.deviceId}`);
        this.pendingChallenges.delete(challenge);
      }
    }
  }
  
  /**
   * Get credential status for a device
   */
  public getCredentialStatus(deviceId: string): CredentialStatus {
    const entry = this.verifiedCredentials.get(deviceId);
    return entry ? entry.status : CredentialStatus.UNKNOWN;
  }
  
  /**
   * Check if a device has verified credentials
   */
  public isDeviceVerified(deviceId: string): boolean {
    const entry = this.verifiedCredentials.get(deviceId);
    return !!(entry && entry.status === CredentialStatus.VERIFIED);
  }
  
  /**
   * Get verified credential for a device
   */
  public getVerifiedCredential(deviceId: string): Credential | null {
    const entry = this.verifiedCredentials.get(deviceId);
    return (entry && entry.status === CredentialStatus.VERIFIED) ? entry.credential : null;
  }
} 
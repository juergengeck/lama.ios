/**
 * CommServerProtocolHandler - Complete CommServer protocol implementation
 * 
 * PHASE SEPARATION:
 * Phase 1: Registration - Register as listening connection with CommServer
 * Phase 2: Pairing - Handle incoming connection requests from other devices  
 * Phase 3: P2P - Manage peer-to-peer communication after handover
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { hexToUint8ArrayWithCheck, uint8arrayToHexString } from '@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js';
import { createCryptoApiFromDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';
import { getLocalInstanceOfPerson } from '@refinio/one.models/lib/misc/instance';

export interface PairingRequest {
  sourcePublicKey: string;
  targetPublicKey: string;
}

export class CommServerProtocolHandler {
  public readonly onRegistrationComplete = new OEvent<() => void>();
  public readonly onPairingRequest = new OEvent<(request: PairingRequest) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  private state: 'uninitialized' | 'registering' | 'authenticating' | 'registered' = 'uninitialized';
  private myPublicKey?: string;
  private myPersonId?: SHA256IdHash<Person>;
  private rawConnection: any;

  constructor(rawConnection: any) {
    this.rawConnection = rawConnection;
  }
  
  public setIdentity(publicKey: string, personId?: SHA256IdHash<Person>): void {
    this.myPublicKey = publicKey;
    this.myPersonId = personId;
  }

  public initiateProtocol(): void {
    console.log('[CommServerProtocolHandler] 🚀 initiateProtocol() called');
    console.log('[CommServerProtocolHandler] 🔍 Current state:', this.state);
    console.log('[CommServerProtocolHandler] 🔍 Public key available:', !!this.myPublicKey);
    console.log('[CommServerProtocolHandler] 🔍 Raw connection available:', !!this.rawConnection);
    
    if (this.state !== 'uninitialized' || !this.myPublicKey) {
      const error = new Error("Cannot initiate protocol: invalid state or missing public key.");
      console.error('[CommServerProtocolHandler] ❌ Protocol initiation failed:', error.message);
      this.onError.emit(error);
      return;
    }
    
    this.state = 'registering';
    console.log('[CommServerProtocolHandler] 📝 State changed to: registering');
    
    // CRITICAL: Register as listening connection so CommServer knows we can receive connections
    const registrationMessage = { 
      command: 'register', 
      publicKey: this.myPublicKey, 
      listening: true 
    };
    console.log('[CommServerProtocolHandler] 📤 Sending registration message:', registrationMessage);
    this.sendMessage(registrationMessage);
  }

  public handleMessage(message: any): void {
    switch (message.command) {
      case 'authentication_request':
        this.handleAuthRequest(message);
        break;
      case 'authentication_success':
        this.state = 'registered';
        this.onRegistrationComplete.emit();
        break;
      case 'communication_request':
        this.onPairingRequest.emit({
          sourcePublicKey: message.sourcePublicKey,
          targetPublicKey: message.targetPublicKey,
        });
        break;
      default:
        // Ignore other messages like pings for now
        break;
    }
  }

  private async handleAuthRequest(message: any): Promise<void> {
    try {
      if (this.state !== 'registering' || !this.myPersonId || !this.myPublicKey) {
        throw new Error("Cannot handle auth request in current state or with missing identity.");
      }
      this.state = 'authenticating';
      
      console.log('[CommServerProtocolHandler] 🔐 Processing authentication challenge...');
      console.log('[CommServerProtocolHandler] 🔍 Challenge length:', message.challenge?.length);
      console.log('[CommServerProtocolHandler] 🔍 CommServer public key:', message.publicKey?.slice(0, 16) + '...');
      
      // Get the local instance for crypto API
      const instanceId = await getLocalInstanceOfPerson(this.myPersonId);
      if (!instanceId) {
        throw new Error("Cannot find local instance for person");
      }
      
      // Get crypto API for challenge decryption
      const cryptoApi = await createCryptoApiFromDefaultKeys(instanceId);
      console.log('[CommServerProtocolHandler] 🔑 Crypto API created successfully');
      
      // Import hex conversion and crypto functions
      const { hexToUint8Array } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
      const { ensurePublicKey } = await import('@refinio/one.core/lib/crypto/encryption.js');
      
      // Decrypt the challenge using our private key
      const challengeBytes = hexToUint8Array(message.challenge);
      console.log('[CommServerProtocolHandler] 🔍 Challenge bytes length:', challengeBytes.length);
      
      // Get CommServer's public key for decryption
      const commServerPublicKeyBytes = ensurePublicKey(hexToUint8Array(message.publicKey));
      
      const decryptedChallenge = await cryptoApi.decryptWithEmbeddedNonce(challengeBytes, commServerPublicKeyBytes);
      console.log('[CommServerProtocolHandler] 🔓 Challenge decrypted successfully');
      console.log('[CommServerProtocolHandler] 🔍 Decrypted challenge length:', decryptedChallenge.length);
      
      // CRITICAL: Apply bit negation (XOR with 0xFF) - CommServer security requirement
      const processedChallenge = new Uint8Array(decryptedChallenge.length);
      for (let i = 0; i < decryptedChallenge.length; i++) {
        processedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
      }
      console.log('[CommServerProtocolHandler] 🔄 Applied bit negation to challenge (CommServer security requirement)');
      console.log('[CommServerProtocolHandler] 🔍 Processed challenge length:', processedChallenge.length);
      
      // CRITICAL FIX: ENCRYPT the processed challenge with CommServer's public key
      console.log('[CommServerProtocolHandler] 🔐 ENCRYPTING processed challenge with CommServer public key...');
      const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(processedChallenge, commServerPublicKeyBytes);
      console.log('[CommServerProtocolHandler] ✅ Challenge encrypted successfully');
      console.log('[CommServerProtocolHandler] 🔍 Encrypted response length:', encryptedResponse.length);
      
      // Convert encrypted response to hex for transmission
      const responseHex = uint8arrayToHexString(encryptedResponse);
      console.log('[CommServerProtocolHandler] 🔄 Sending encrypted authentication response...');
      
      // CRITICAL FIX: Send as 'response' field, not 'challenge'
      this.sendMessage({ 
        command: 'authentication_response', 
        response: responseHex 
      });
      
      console.log('[CommServerProtocolHandler] ✅ Authentication response sent successfully');
    } catch (error) {
      console.error('[CommServerProtocolHandler] ❌ Authentication failed:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private sendMessage(message: any): void {
    console.log('[CommServerProtocolHandler] 📤 sendMessage() called');
    console.log('[CommServerProtocolHandler] 🔍 Raw connection available:', !!this.rawConnection);
    console.log('[CommServerProtocolHandler] 🔍 Message:', message);
    
    if (!this.rawConnection) {
      const error = new Error("CommServer connection is not available.");
      console.error('[CommServerProtocolHandler] ❌ Cannot send message:', error.message);
      this.onError.emit(error);
      return;
    }
    
    try {
      const messageStr = JSON.stringify(message);
      console.log('[CommServerProtocolHandler] ✅ Sending message via rawConnection:', messageStr);
      this.rawConnection.send(messageStr);
      console.log('[CommServerProtocolHandler] ✅ Message sent successfully');
    } catch (error) {
      console.error('[CommServerProtocolHandler] ❌ Failed to send message:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public shutdown(): void {
    if (this.rawConnection && this.rawConnection.readyState === WebSocket.OPEN) {
      this.rawConnection.close();
    }
  }
} 
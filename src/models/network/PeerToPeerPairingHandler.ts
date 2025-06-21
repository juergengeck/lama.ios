/**
 * Peer-to-Peer Pairing Handler
 * 
 * Implements the one.models pairing protocol which uses binary challenge-response
 * followed by encrypted JSON messages for identity verification.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type { NetworkPlugin } from './NetworkPlugin';
import * as tweetnacl from 'tweetnacl';

// Import one.models Connection and plugins using proper module resolution
import Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import PromisePlugin from '@refinio/one.models/lib/misc/Connection/plugins/PromisePlugin';
import EncryptionPlugin from '@refinio/one.models/lib/misc/Connection/plugins/EncryptionPlugin';

/**
 * Interface for peer-to-peer connection state
 */
export interface TokenValidator {
  validateToken(token: string): Promise<boolean>;
}

// Type definitions for pairing protocol
export interface PairingConnection {
  id: string;
  remotePublicKey: string;
  remotePublicKeyBytes?: Uint8Array;
  cryptoApi?: any;
  state: 'initial' | 'challenge_response_complete' | 'encryption_plugin_ready' | 'pairing_complete';
  networkPlugin?: any; // Reference to NetworkPlugin for sending JSON messages
  connection?: Connection; // one.models Connection with EncryptionPlugin
  
  // EncryptionPlugin-specific state (stored as any for flexibility)
  tempKeyPair?: any; // Temporary keypair for key exchange
  sharedKey?: Uint8Array; // Derived shared key for EncryptionPlugin
  encryptionSetupTimestamp?: Date; // When EncryptionPlugin was set up
  lastEncryptedMessageTimestamp?: Date; // Last encrypted message sent/received
}

export interface AuthenticationTokenMessage {
  command: 'authentication_token';
  token: string;
}

export interface IdentityMessage {
  command: 'identity';
  identity: any;
}

/**
 * Handles peer-to-peer pairing protocol following the one.models reference implementation
 */
export class PeerToPeerPairingHandler {
  private connections = new Map<string, PairingConnection>();
  private leuteModel: LeuteModel;
  private myPersonId?: SHA256IdHash<Person>;
  private myPublicKey?: string;
  private tokenValidator?: TokenValidator;
  private networkPlugin?: any;

  // Events that ProtocolCoordinator expects
  public readonly onPairingComplete = new OEvent<(result: { success: boolean; personId?: string; error?: Error }) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: { id: string; remotePersonId?: string }) => void>();
  public readonly onError = new OEvent<(connection: { id: string }, error: Error) => void>();

  constructor(leuteModel: LeuteModel) {
    console.log('[PeerToPeerPairingHandler] Constructor called');
    this.leuteModel = leuteModel;
    console.log('[PeerToPeerPairingHandler] Initialized');
  }

  /**
   * Set identity for pairing protocol
   */
  public setIdentity(personId: SHA256IdHash<Person>, publicKey: string): void {
    this.myPersonId = personId;
    this.myPublicKey = publicKey;
    console.log(`[PeerToPeerPairingHandler] Identity set: {"personId": "${personId.slice(0, 16)}...", "publicKey": "${publicKey.slice(0, 16)}..."}`);
  }

  /**
   * Set identity using the format expected by ProtocolCoordinator
   */
  public setMyIdentity(identity: { publicKey: string; personId: string }): void {
    this.myPersonId = identity.personId as SHA256IdHash<Person>;
    this.myPublicKey = identity.publicKey;
    console.log(`[PeerToPeerPairingHandler] MyIdentity set: {"personId": "${identity.personId.slice(0, 16)}...", "publicKey": "${identity.publicKey.slice(0, 16)}..."}`);
  }

  /**
   * Set token validator
   */
  public setTokenValidator(validator: TokenValidator): void {
    this.tokenValidator = validator;
  }

  /**
   * Set network plugin reference for sending messages
   */
  public setNetworkPlugin(plugin: any): void {
    this.networkPlugin = plugin;
    console.log('[PeerToPeerPairingHandler] Network plugin set');
  }

  /**
   * Handle connection handover from CommServer protocol
   */
  public handleConnectionHandover(connectionId: string, remotePublicKey: string): void {
    console.log(`[PeerToPeerPairingHandler] 🔄 Handling connection handover: ${connectionId}`);
    
    const connection: PairingConnection = {
      id: connectionId,
      remotePublicKey,
      state: 'initial',
      networkPlugin: this.networkPlugin
    };

    this.connections.set(connectionId, connection);
    console.log(`[PeerToPeerPairingHandler] ✅ Connection handover complete: ${connectionId}`);
  }

  /**
   * Handle binary message (challenge-response only)
   * Note: Other binary messages will be handled by EncryptionPlugin after protocol setup
   */
  public async handleBinaryMessage(connectionId: string, data: ArrayBuffer): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 📦 Handling binary message from ${connectionId}`);
    console.log(`[PeerToPeerPairingHandler] 📦   - Data length: ${data.byteLength} bytes`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      console.error(`[PeerToPeerPairingHandler] ❌ No connection state for ${connectionId}`);
      return;
    }

    if (data.byteLength === 72) {
      // Phase 1: Handle challenge-response (part of CommServer protocol)
      await this.handleChallengeResponse(connectionId, data, connection.remotePublicKey);
    } else if (data.byteLength === 124) {
      // Phase 2: Handle key exchange for EncryptionPlugin setup
      await this.handleKeyExchange(connectionId, data);
    } else {
      // All other binary messages should be handled by EncryptionPlugin after connection setup
      console.warn(`[PeerToPeerPairingHandler] ⚠️ Unexpected binary message (${data.byteLength} bytes) - should be handled by EncryptionPlugin`);
    }
  }

  /**
   * Handle JSON message (after encryption is established)
   */
  /**
   * Handle JSON message - updated to use one.models Connection pattern
   * In the full one.models approach, this would be handled by Connection event listeners
   */
  public async handleJsonMessage(connectionId: string, message: any): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 📝 Handling JSON message from ${connectionId}: ${message.command}`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      console.error(`[PeerToPeerPairingHandler] ❌ No connection state for ${connectionId}`);
      return;
    }

    // In the one.models approach, encrypted JSON messages would be automatically
    // decrypted by EncryptionPlugin and delivered as events
    await this.processDecryptedJsonMessage(connectionId, message);
  }

  /**
   * Process decrypted JSON message (would be called by EncryptionPlugin)
   * This simulates how one.models Connection would deliver decrypted messages
   */
  private async processDecryptedJsonMessage(connectionId: string, message: any): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔓 Processing decrypted JSON message: ${message.command}`);
    
    try {
      if (message.command === 'authentication_token') {
        await this.handleAuthenticationToken(connectionId, message as AuthenticationTokenMessage);
      } else if (message.command === 'identity') {
        await this.handleIdentityMessage(connectionId, message as IdentityMessage);
      } else {
        console.warn(`[PeerToPeerPairingHandler] ⚠️ Unknown JSON message command: ${message.command}`);
      }
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error processing decrypted JSON message:`, error);
      this.onError.emit({ id: connectionId }, error as Error);
    }
  }

  /**
   * Phase 1: Handle 72-byte challenge-response (same as before)
   */
  private async handleChallengeResponse(connectionId: string, data: ArrayBuffer, remotePublicKey: string) {
    console.log(`[PeerToPeerPairingHandler] 🔐 Processing 72-byte challenge-response message`);
    console.log(`[PeerToPeerPairingHandler] 🔐 Processing challenge-response (72 bytes)`);
    console.log(`[PeerToPeerPairingHandler] 🔐 Received initial challenge`);
    console.log(`[PeerToPeerPairingHandler] 🔐 Sending challenge response using real one.models protocol`);
    
    try {
      const { hexToUint8Array } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
      const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
      const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance');
      
             // Get my instance for crypto API
       const myInstance = await getLocalInstanceOfPerson(this.myPersonId!);
       console.log(`[PeerToPeerPairingHandler] 🔐   - Instance ID for crypto API: ${myInstance.slice(0, 16)}...`);
      
      // Create crypto API
      const cryptoApi = await createCryptoApiFromDefaultKeys(myInstance);
      console.log(`[PeerToPeerPairingHandler] 🔐   - CryptoApi created successfully`);
      
             // Store crypto info in connection  
       const { ensurePublicKey } = await import('@refinio/one.core/lib/crypto/encryption.js');
       const remotePublicKeyBytes = ensurePublicKey(hexToUint8Array(remotePublicKey as any));
       const connection = this.connections.get(connectionId)!;
       connection.cryptoApi = cryptoApi;
       connection.remotePublicKeyBytes = remotePublicKeyBytes;
      
      console.log(`[PeerToPeerPairingHandler] 🔐 IMPLEMENTING REAL ONE.MODELS CHALLENGE-RESPONSE...`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Remote challenge length: ${data.byteLength}`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Remote public key: ${remotePublicKey.slice(0, 16)}...`);
      
      // Decrypt the challenge
      const challenge = new Uint8Array(data);
      const decryptedChallenge = await cryptoApi.decryptWithEmbeddedNonce(challenge, remotePublicKeyBytes);
      console.log(`[PeerToPeerPairingHandler] ✅ Challenge decrypted successfully`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Decrypted challenge length: ${decryptedChallenge.length}`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Decrypted challenge first 16 bytes: ${Array.from(decryptedChallenge.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      
      // Negate the challenge bits (XOR with 0xFF)
      const processedChallenge = new Uint8Array(decryptedChallenge.length);
      for (let i = 0; i < decryptedChallenge.length; i++) {
        processedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
      }
      console.log(`[PeerToPeerPairingHandler] ✅ Challenge bits negated successfully`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Processed challenge length: ${processedChallenge.length}`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Processed challenge first 16 bytes: ${Array.from(processedChallenge.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      
      // Encrypt the processed challenge with remote public key
      console.log(`[PeerToPeerPairingHandler] 🔐 ENCRYPTING processed challenge with CommServer public key...`);
      const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(processedChallenge, remotePublicKeyBytes);
      console.log(`[PeerToPeerPairingHandler] ✅ Challenge encrypted successfully`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Encrypted response length: ${encryptedResponse.length}`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Encrypted response first 16 bytes: ${Array.from(encryptedResponse.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      
      // Send the encrypted response
      if (connection.networkPlugin) {
        await connection.networkPlugin.sendBinaryMessage(connectionId, encryptedResponse);
        console.log(`[PeerToPeerPairingHandler] ✅ Real cryptographic challenge response sent`);
      }
      
      // Phase 2: Set up EncryptionPlugin after challenge-response
      await this.setupEncryptionPlugin(connectionId);
      console.log(`[PeerToPeerPairingHandler] 📝 Challenge response complete, EncryptionPlugin setup initiated`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error in challenge-response:`, error);
      this.onError.emit({ id: connectionId }, error as Error);
      throw error;
    }
  }

  /**
   * Handle authentication_token message
   */
  private async handleAuthenticationToken(connectionId: string, message: AuthenticationTokenMessage): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔑 Processing authentication_token`);
    
    if (this.tokenValidator) {
      const isValid = await this.tokenValidator.validateToken(message.token);
      if (isValid) {
        console.log(`[PeerToPeerPairingHandler] ✅ Token validated successfully`);
        // Send identity response
        await this.sendIdentityMessage(connectionId);
      } else {
        console.error(`[PeerToPeerPairingHandler] ❌ Token validation failed`);
      }
    } else {
      console.warn(`[PeerToPeerPairingHandler] ⚠️ No token validator set`);
    }
  }

  /**
   * Handle identity message
   */
  private async handleIdentityMessage(connectionId: string, message: IdentityMessage): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 👤 Processing identity message`);
    
    const connection = this.connections.get(connectionId);
    if (connection) {
      connection.state = 'pairing_complete';
      console.log(`[PeerToPeerPairingHandler] ✅ Pairing completed successfully`);
      
      // Emit pairing complete event
      this.onPairingComplete.emit({ 
        success: true, 
        personId: message.identity?.personId || message.identity?.id 
      });

      // Emit connection established event
      this.onConnectionEstablished.emit({ 
        id: connectionId, 
        remotePersonId: message.identity?.personId || message.identity?.id 
      });
    } else {
      console.error(`[PeerToPeerPairingHandler] ❌ No connection state for identity message: ${connectionId}`);
      this.onError.emit({ id: connectionId }, new Error(`No connection state for identity message: ${connectionId}`));
    }
  }

  /**
   * Send identity message using EncryptionPlugin
   */
  private async sendIdentityMessage(connectionId: string): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 📤 Sending identity message`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    if (connection.state !== 'encryption_plugin_ready') {
      throw new Error(`Connection not ready for encrypted messaging. State: ${connection.state}`);
    }

    const identityMessage: IdentityMessage = {
      command: 'identity',
      identity: {
        personId: this.myPersonId,
        publicKey: this.myPublicKey
      }
    };
    
    try {
      // Create one.models Connection with EncryptionPlugin for JSON messaging
      await this.sendEncryptedJsonMessage(connectionId, identityMessage);
      console.log(`[PeerToPeerPairingHandler] ✅ Identity message sent via EncryptionPlugin`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error sending identity message:`, error);
      throw error;
    }
  }

  /**
   * Set up EncryptionPlugin after challenge-response completion
   * Following the one.models EncryptedConnectionHandshake pattern
   */
  private async setupEncryptionPlugin(connectionId: string): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔧 Setting up EncryptionPlugin for ${connectionId}`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    try {
      // Step 1: Generate temporary keypairs for key exchange
      const tempKeyPair = tweetnacl.box.keyPair();
      console.log(`[PeerToPeerPairingHandler] 🔑 Generated temporary keypair`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Public key: ${Array.from(tempKeyPair.publicKey.slice(0, 8)).map((b: number) => b.toString(16).padStart(2, '0')).join('')}...`);
      
      // Store temporary keypair in connection for key exchange
      connection.tempKeyPair = tempKeyPair;
      
      // Update connection state to indicate challenge-response is complete
      connection.state = 'challenge_response_complete';
      console.log(`[PeerToPeerPairingHandler] ✅ EncryptionPlugin setup initiated, waiting for key exchange`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error setting up EncryptionPlugin:`, error);
      this.onError.emit({ id: connectionId }, error as Error);
      throw error;
    }
  }

  /**
   * Handle key exchange for EncryptionPlugin setup
   * Process the remote peer's temporary public key and complete the shared key derivation
   */
  private async handleKeyExchange(connectionId: string, data: ArrayBuffer): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔑 Handling key exchange for ${connectionId}`);
    console.log(`[PeerToPeerPairingHandler] 🔑   - Key exchange data length: ${data.byteLength} bytes`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    if (connection.state !== 'challenge_response_complete') {
      console.warn(`[PeerToPeerPairingHandler] ⚠️ Key exchange received in wrong state: ${connection.state}`);
      return;
    }

    try {
      // Extract the temporary keypair we generated earlier
      const tempKeyPair = connection.tempKeyPair;
      if (!tempKeyPair) {
        throw new Error('No temporary keypair found for key exchange');
      }

      // The 124-byte message should contain the remote peer's temporary public key
      // Let's assume it's encrypted with our public key and extract it
      const keyExchangeData = new Uint8Array(data);
      console.log(`[PeerToPeerPairingHandler] 🔑 Key exchange data first 16 bytes: ${Array.from(keyExchangeData.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      
      // Decrypt the key exchange data to get the remote peer's temporary public key
      if (!connection.cryptoApi || !connection.remotePublicKeyBytes) {
        throw new Error('CryptoApi or remote public key not available for key exchange');
      }

      const decryptedKeyData = await connection.cryptoApi.decryptWithEmbeddedNonce(keyExchangeData, connection.remotePublicKeyBytes);
      console.log(`[PeerToPeerPairingHandler] ✅ Key exchange data decrypted successfully`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Decrypted key data length: ${decryptedKeyData.length}`);
      
      // The decrypted data should be the remote peer's temporary public key (32 bytes)
      if (decryptedKeyData.length !== 32) {
        throw new Error(`Expected 32-byte temporary public key, got ${decryptedKeyData.length} bytes`);
      }

      const remoteTempPublicKey = decryptedKeyData;
      console.log(`[PeerToPeerPairingHandler] 🔑 Remote temporary public key received (${remoteTempPublicKey.length} bytes)`);

      // Derive shared key using tweetnacl.box.before()
      const sharedKey = tweetnacl.box.before(remoteTempPublicKey, tempKeyPair.secretKey);
      console.log(`[PeerToPeerPairingHandler] ✅ Shared key derived successfully`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Shared key length: ${sharedKey.length} bytes`);

      // Now we need to send our temporary public key back to the remote peer
      // Encrypt our temporary public key with their public key
      const encryptedOurTempKey = await connection.cryptoApi.encryptAndEmbedNonce(tempKeyPair.publicKey, connection.remotePublicKeyBytes);
      console.log(`[PeerToPeerPairingHandler] 🔑 Our temporary public key encrypted for transmission`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Encrypted key length: ${encryptedOurTempKey.length}`);

      // Send our encrypted temporary public key
      if (connection.networkPlugin) {
        await connection.networkPlugin.sendBinaryMessage(connectionId, encryptedOurTempKey);
        console.log(`[PeerToPeerPairingHandler] ✅ Our temporary public key sent for key exchange`);
      }

      // Create Connection with EncryptionPlugin
      await this.createEncryptedConnection(connectionId, sharedKey);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error in key exchange:`, error);
      this.onError.emit({ id: connectionId }, error as Error);
      throw error;
    }
  }

  /**
   * Set up EncryptionPlugin using one.models pattern
   * Following the EncryptedConnectionHandshake.js reference
   */
  private async createEncryptedConnection(connectionId: string, sharedKey: Uint8Array): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔧 Setting up EncryptionPlugin for ${connectionId}`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    try {
      // Store the shared key for future use with one.models Connection
      // The actual Connection will be created by one.models when needed
      connection.sharedKey = sharedKey;
      connection.encryptionSetupTimestamp = new Date();
      
      // Update connection state to indicate EncryptionPlugin is ready
      connection.state = 'encryption_plugin_ready';
      
      console.log(`[PeerToPeerPairingHandler] ✅ Shared key stored for EncryptionPlugin setup`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Shared key length: ${sharedKey.length} bytes`);
      console.log(`[PeerToPeerPairingHandler] 🔑   - Connection ID: ${connectionId}`);
      console.log(`[PeerToPeerPairingHandler] 🔌 Connection state updated to: ${connection.state}`);
      
      // Now ready for JSON messaging via one.models sendPeerMessage/waitForPeerMessage
      console.log(`[PeerToPeerPairingHandler] ✅ Ready for one.models JSON messaging pattern`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error setting up EncryptionPlugin:`, error);
      this.onError.emit({ id: connectionId }, error as Error);
      throw error;
    }
  }

  /**
   * Send encrypted JSON message using one.models Connection with EncryptionPlugin
   * Only works with real one.models Connection objects - no mocks or fallbacks
   */
  private async sendEncryptedJsonMessage(connectionId: string, message: any): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 📤 Sending encrypted JSON message via EncryptionPlugin`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    const sharedKey = connection.sharedKey;
    if (!sharedKey) {
      throw new Error(`No shared key available for ${connectionId}`);
    }

    try {
      // Ensure we have a real one.models Connection with EncryptionPlugin
      if (!connection.connection) {
        await this.createOneModelsConnection(connectionId, sharedKey);
      }

      // Use one.models Connection.send() for encrypted JSON messaging
      if (!connection.connection) {
        throw new Error(`Failed to create one.models Connection for ${connectionId}`);
      }

      // Verify this is a real one.models Connection with EncryptionPlugin support
      if (!connection.networkPlugin || typeof connection.networkPlugin.addEncryptionPlugin !== 'function') {
        throw new Error(`Real NetworkPlugin with EncryptionPlugin support required for ${connectionId}`);
      }

      const jsonString = JSON.stringify(message);
      console.log(`[PeerToPeerPairingHandler] 📤 Sending JSON via one.models Connection: ${jsonString}`);
      
      // Send via real one.models Connection with EncryptionPlugin - automatic encryption
      console.log(`[PeerToPeerPairingHandler] 🔐 Using real EncryptionPlugin for automatic encryption`);
      await connection.connection.send(jsonString);
      connection.lastEncryptedMessageTimestamp = new Date();
      console.log(`[PeerToPeerPairingHandler] ✅ JSON message sent via EncryptionPlugin (automatically encrypted)`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error sending encrypted JSON message:`, error);
      throw error;
    }
  }

  /**
   * Create one.models Connection with EncryptionPlugin
   * Only creates real connections through NetworkPlugin - no mocks or fallbacks
   */
  private async createOneModelsConnection(connectionId: string, sharedKey: Uint8Array): Promise<void> {
    console.log(`[PeerToPeerPairingHandler] 🔌 Creating one.models Connection with EncryptionPlugin for ${connectionId}`);
    
    const connection = this.connections.get(connectionId);
    if (!connection) {
      throw new Error(`No connection state for ${connectionId}`);
    }

    try {
      // Require real NetworkPlugin with EncryptionPlugin support
      if (!connection.networkPlugin || typeof connection.networkPlugin.addEncryptionPlugin !== 'function') {
        throw new Error(`Real NetworkPlugin with EncryptionPlugin support is required for encrypted connections`);
      }
      
      console.log(`[PeerToPeerPairingHandler] 🔌 Using NetworkPlugin for real EncryptionPlugin integration`);
      
      // Use NetworkPlugin's addEncryptionPlugin method to add EncryptionPlugin to the existing Connection
      // The evenLocalNonceCounter parameter determines nonce counter initialization
      // We'll use false for the client side (as per EncryptedConnectionHandshake.js pattern)
      await connection.networkPlugin.addEncryptionPlugin(sharedKey, false);
      
      // Store reference to the NetworkPlugin's connection for future use
      connection.connection = connection.networkPlugin.connection;
      
      if (!connection.connection) {
        throw new Error(`NetworkPlugin failed to provide a valid Connection object for ${connectionId}`);
      }
      
      console.log(`[PeerToPeerPairingHandler] ✅ EncryptionPlugin integrated with NetworkPlugin's one.models Connection`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Connection ID: ${connectionId}`);
      console.log(`[PeerToPeerPairingHandler] 🔐   - Shared key integrated with NetworkPlugin`);
      
    } catch (error) {
      console.error(`[PeerToPeerPairingHandler] ❌ Error creating one.models Connection:`, error);
      throw error;
    }
  }

  /**
   * Get comprehensive connection statistics including EncryptionPlugin status
   */
  public getStats(): any {
    const connections = Array.from(this.connections.values());
    
    return {
      totalConnections: this.connections.size,
      activeConnections: connections.filter(c => c.state !== 'initial').length,
      encryptedConnections: connections.filter(c => c.state === 'encryption_plugin_ready' || c.state === 'pairing_complete').length,
      
      // State breakdown
      stateBreakdown: {
        initial: connections.filter(c => c.state === 'initial').length,
        challengeResponseComplete: connections.filter(c => c.state === 'challenge_response_complete').length,
        encryptionPluginReady: connections.filter(c => c.state === 'encryption_plugin_ready').length,
        pairingComplete: connections.filter(c => c.state === 'pairing_complete').length
      },
      
             // EncryptionPlugin status
       encryptionStatus: {
         connectionsWithSharedKey: connections.filter(c => c.sharedKey).length,
         connectionsWithOneModelsConnection: connections.filter(c => c.connection).length,
         connectionsWithCryptoApi: connections.filter(c => c.cryptoApi).length,
         connectionsWithTempKeyPair: connections.filter(c => c.tempKeyPair).length
       },
      
             // Connection readiness
       readiness: {
         readyForEncryption: connections.filter(c => c.state === 'encryption_plugin_ready' || c.state === 'pairing_complete').length,
         readyForJsonMessaging: connections.filter(c => (c.state === 'encryption_plugin_ready' || c.state === 'pairing_complete') && c.sharedKey).length,
         fullyPaired: connections.filter(c => c.state === 'pairing_complete').length
       }
    };
  }

  /**
   * Check if a connection has EncryptionPlugin ready
   */
  public isEncryptionReady(connectionId: string): boolean {
    const connection = this.connections.get(connectionId);
    if (!connection) {
      return false;
    }
    
    return connection.state === 'encryption_plugin_ready' || connection.state === 'pairing_complete';
  }

  /**
   * Check if a connection has a shared key for encryption
   */
     public hasSharedKey(connectionId: string): boolean {
     const connection = this.connections.get(connectionId);
     if (!connection) {
       return false;
     }
     
     return !!connection.sharedKey;
   }

  /**
   * Get the current state of a connection
   */
  public getConnectionState(connectionId: string): string | null {
    const connection = this.connections.get(connectionId);
    return connection ? connection.state : null;
  }

  /**
   * Get detailed status for a specific connection including EncryptionPlugin info
   */
  public getConnectionStatus(connectionId: string): any {
    const connection = this.connections.get(connectionId);
    if (!connection) {
      return null;
    }
    
    return {
      id: connection.id,
      state: connection.state,
      remotePublicKey: connection.remotePublicKey.slice(0, 16) + '...',
      
             // Encryption status
       encryption: {
         hasCryptoApi: !!connection.cryptoApi,
         hasSharedKey: !!connection.sharedKey,
         hasTempKeyPair: !!connection.tempKeyPair,
         hasOneModelsConnection: !!connection.connection,
         isEncryptionReady: this.isEncryptionReady(connectionId),
         encryptionSetupTimestamp: connection.encryptionSetupTimestamp,
         lastEncryptedMessageTimestamp: connection.lastEncryptedMessageTimestamp
       },
      
      // Network status
      network: {
        hasNetworkPlugin: !!connection.networkPlugin,
        canSendBinary: !!(connection.networkPlugin && connection.networkPlugin.sendBinaryMessage),
        canSendJson: !!(connection.networkPlugin && connection.networkPlugin.sendJsonMessage)
      },
      
      // Readiness flags
      readiness: {
        canReceiveBinary: connection.state !== 'initial',
        canReceiveJson: connection.state === 'encryption_plugin_ready' || connection.state === 'pairing_complete',
        canSendEncryptedJson: this.isEncryptionReady(connectionId) && this.hasSharedKey(connectionId),
        isPairingComplete: connection.state === 'pairing_complete'
      }
    };
  }

  /**
   * Get all connection IDs by state
   */
  public getConnectionsByState(state: string): string[] {
    return Array.from(this.connections.entries())
      .filter(([_, connection]) => connection.state === state)
      .map(([id, _]) => id);
  }

  /**
   * Get all connections ready for encrypted messaging
   */
  public getEncryptionReadyConnections(): string[] {
    return Array.from(this.connections.entries())
      .filter(([_, connection]) => this.isEncryptionReady(connection.id) && this.hasSharedKey(connection.id))
      .map(([id, _]) => id);
  }
} 
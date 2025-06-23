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
  connectionId: string;
}

/**
 * CommServerProtocolHandler - Implements the one.models Connection protocol correctly
 * 
 * CRITICAL: This implements the standard one.models protocol:
 * 1. Client sends: communication_request with sourcePublicKey + targetPublicKey
 * 2. Server responds: communication_ready (NOT communication_response)
 * 3. Connection is established with EncryptionPlugin
 * 4. Pairing protocol begins with authentication_token exchange
 */
export class CommServerProtocolHandler {
  // Events
  public readonly onPairingRequest = new OEvent<(request: PairingRequest) => void>();
  public readonly onConnectionEstablished = new OEvent<(connectionId: string) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, reason?: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // State
  private connections = new Map<string, any>();
  private isShuttingDown = false;

  constructor(
    private instanceId: SHA256IdHash<any>,
    private personId: SHA256IdHash<Person>
  ) {}

  /**
   * Handle incoming message from ConnectionsModel
   * Implements the correct one.models Connection protocol
   */
  async handleMessage(connectionId: string, message: any, rawConnection: any): Promise<void> {
    try {
      console.log('[CommServerProtocolHandler] 📥 Handling message:', {
        connectionId,
        command: message.command,
        type: typeof message
      });

      // Handle CommServer authentication protocol first, then one.models protocol
      if (message.command === 'authentication_request') {
        await this.handleAuthenticationRequest(connectionId, message, rawConnection);
      } else if (message.command === 'communication_request') {
        console.log('[CommServerProtocolHandler] 🚫 PAIRING PROTOCOL DETECTED - Should be handled by ConnectionsModel');
        console.log('[CommServerProtocolHandler] ✅ Letting ConnectionsModel handle pure one.models pairing protocol');
        // Do NOT handle communication_request - let ConnectionsModel handle it
        return;
      } else if (message.command === 'authentication_token') {
        console.log('[CommServerProtocolHandler] 🚫 PAIRING MESSAGE - Should be handled by ConnectionsModel');
        console.log('[CommServerProtocolHandler] ✅ Letting ConnectionsModel handle authentication_token');
        // Do NOT handle authentication_token - let ConnectionsModel handle it
        return;
      } else if (message.command === 'identity') {
        console.log('[CommServerProtocolHandler] 🚫 PAIRING MESSAGE - Should be handled by ConnectionsModel');
        console.log('[CommServerProtocolHandler] ✅ Letting ConnectionsModel handle identity exchange');
        // Do NOT handle identity - let ConnectionsModel handle it
        return;
      } else {
        console.warn('[CommServerProtocolHandler] ⚠️ Unknown message command:', message.command);
      }

    } catch (error) {
      console.error('[CommServerProtocolHandler] ❌ Error handling message:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Handle authentication_request - CommServer challenge/response authentication
   * This happens BEFORE the one.models pairing protocol
   */
  private async handleAuthenticationRequest(connectionId: string, message: any, rawConnection: any): Promise<void> {
    console.log('[CommServerProtocolHandler] 🔐 Handling authentication_request:', {
      connectionId,
      publicKey: message.publicKey?.slice(0, 16) + '...',
      hasChallenge: !!message.challenge
    });

    // Get our crypto API for encrypting the challenge
    const cryptoApi = await createCryptoApiFromDefaultKeys(this.instanceId);
    
    // Convert CommServer's public key from hex to PublicKey type
    const { ensurePublicKey } = await import('@refinio/one.core/lib/crypto/encryption.js');
    const commServerPublicKeyBytes = ensurePublicKey(hexToUint8ArrayWithCheck(message.publicKey));
    
    // Decrypt and process the challenge (CommServer sends encrypted challenge)
    const challengeBytes = hexToUint8ArrayWithCheck(message.challenge);
    const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(challengeBytes, commServerPublicKeyBytes);
    const responseHex = uint8arrayToHexString(encryptedResponse);

    // Send authentication response (with encrypted challenge, not signature)
    const authResponse = {
      command: 'authentication_response',
      response: responseHex
    };

    console.log('[CommServerProtocolHandler] 📤 Sending authentication_response with encrypted challenge');
    rawConnection.send(JSON.stringify(authResponse));

    // Update connection state
    this.connections.set(connectionId, {
      ...this.connections.get(connectionId),
      state: 'authenticated',
      remotePublicKey: message.publicKey
    });

    console.log('[CommServerProtocolHandler] ✅ CommServer authentication completed');
  }

  /**
   * Handle communication_request - the initial protocol message
   * CRITICAL: Must respond with communication_ready, not communication_response
   */
  private async handleCommunicationRequest(connectionId: string, message: any, rawConnection: any): Promise<void> {
    console.log('[CommServerProtocolHandler] 🤝 Handling communication_request:', {
      connectionId,
      sourcePublicKey: message.sourcePublicKey?.slice(0, 16) + '...',
      targetPublicKey: message.targetPublicKey?.slice(0, 16) + '...'
    });

    // Validate the communication_request format
    if (!message.sourcePublicKey || !message.targetPublicKey) {
      throw new Error('Invalid communication_request: missing public keys');
    }

    // Store connection info
    this.connections.set(connectionId, {
      sourcePublicKey: message.sourcePublicKey,
      targetPublicKey: message.targetPublicKey,
      rawConnection,
      state: 'communication_ready_sent'
    });

    // CRITICAL: Send communication_ready (one.models protocol), not communication_response
    const readyMessage = {
      command: 'communication_ready'
    };

    console.log('[CommServerProtocolHandler] 📤 Sending communication_ready to establish connection');
    rawConnection.send(JSON.stringify(readyMessage));

    // Emit pairing request for higher-level handling
    const pairingRequest: PairingRequest = {
          sourcePublicKey: message.sourcePublicKey,
          targetPublicKey: message.targetPublicKey,
      connectionId
    };

    console.log('[CommServerProtocolHandler] 🔗 Emitting pairing request event');
    this.onPairingRequest.emit(pairingRequest);
  }

  /**
   * Handle authentication_token - part of the pairing protocol
   */
  private async handleAuthenticationToken(connectionId: string, message: any, rawConnection: any): Promise<void> {
    console.log('[CommServerProtocolHandler] 🔐 Handling authentication_token:', {
      connectionId,
      hasToken: !!message.token
    });

    const connectionInfo = this.connections.get(connectionId);
    if (!connectionInfo) {
      throw new Error(`No connection info found for ${connectionId}`);
      }
      
    // Store the authentication token
    connectionInfo.authenticationToken = message.token;
    connectionInfo.state = 'authentication_received';

    console.log('[CommServerProtocolHandler] ✅ Authentication token received and stored');
  }

  /**
   * Handle identity exchange - part of the pairing protocol
   */
  private async handleIdentityExchange(connectionId: string, message: any, rawConnection: any): Promise<void> {
    console.log('[CommServerProtocolHandler] 👤 Handling identity exchange:', {
      connectionId,
      hasIdentity: !!message.obj
    });

    const connectionInfo = this.connections.get(connectionId);
    if (!connectionInfo) {
      throw new Error(`No connection info found for ${connectionId}`);
    }

    // Store the remote identity
    connectionInfo.remoteIdentity = message.obj;
    connectionInfo.state = 'identity_received';

    console.log('[CommServerProtocolHandler] ✅ Remote identity received and stored');
      
    // Connection is now fully established
    this.onConnectionEstablished.emit(connectionId);
  }

  /**
   * Close a connection
   */
  async closeConnection(connectionId: string, reason?: string): Promise<void> {
    console.log('[CommServerProtocolHandler] 🔌 Closing connection:', { connectionId, reason });
    
    const connectionInfo = this.connections.get(connectionId);
    if (connectionInfo?.rawConnection) {
      connectionInfo.rawConnection.close(reason);
    }
    
    this.connections.delete(connectionId);
    this.onConnectionClosed.emit(connectionId, reason);
    }
    
  /**
   * Get connection information
   */
  getConnection(connectionId: string): any {
    return this.connections.get(connectionId);
  }

  /**
   * Get all active connections
   */
  getAllConnections(): Map<string, any> {
    return new Map(this.connections);
  }

  /**
   * Shutdown the protocol handler
   */
  async shutdown(): Promise<void> {
    console.log('[CommServerProtocolHandler] 🛑 Shutting down...');
    this.isShuttingDown = true;
    
    // Close all connections
    for (const [connectionId] of this.connections) {
      await this.closeConnection(connectionId, 'Shutdown');
    }
    
    this.connections.clear();
    console.log('[CommServerProtocolHandler] ✅ Shutdown complete');
  }
} 
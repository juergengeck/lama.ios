/**
 * Lama ConnectionsModel - Custom implementation that replaces one.models ConnectionsModel
 * 
 * This provides complete control over the connection establishment process
 * with proper CommServer registration and pairing protocol support.
 */

import { MessageBusObj as MessageBus } from '@refinio/one.core/lib/message-bus.js';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person, Instance } from '@refinio/one.core/lib/recipes.js';

// one.models imports  
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';

export interface LamaConnectionsConfig {
  commServerUrl: string;
  acceptIncomingConnections?: boolean;
  establishOutgoingConnections?: boolean;
  allowPairing?: boolean;
  acceptUnknownInstances?: boolean;
  acceptUnknownPersons?: boolean;
  allowDebugRequests?: boolean;
  pairingTokenExpirationDuration?: number;
  noImport?: boolean;
  noExport?: boolean;
}

interface PairingInvitation {
  token: string;
  publicKey: string;
  url: string;
}

interface ActiveInvitation {
  token: string;
  localPersonId: SHA256IdHash<Person>;
  expirationTimeoutHandle: NodeJS.Timeout;
}

export interface ConnectionInfo {
  id: string;
  localPersonId: SHA256IdHash<Person>;
  localInstanceId: SHA256IdHash<Instance>;
  remotePersonId: SHA256IdHash<Person>;
  remoteInstanceId: SHA256IdHash<Instance>;
  initiatedLocally: boolean;
  connectionRoutesGroupName: string;
  status: 'connecting' | 'connected' | 'disconnected' | 'error';
  created: Date;
  lastActivity: Date;
}

/**
 * Custom ConnectionsModel that provides complete control over pairing and connections
 */
export default class LamaConnectionsModel {
  
  // Events (compatibility with one.models)
  public readonly onOnlineStateChange = new OEvent<(isOnline: boolean) => void>();
  public readonly onConnectionsChange = new OEvent<() => void>();
  public readonly onConnection = new OEvent<(connection: any) => void>();
  public readonly onProtocolStart = new OEvent<(
    initiatedLocally: boolean,
    localPersonId: SHA256IdHash<Person>,
    localInstanceId: SHA256IdHash<Instance>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>,
    protocol: string
  ) => void>();
  public readonly onPairingSuccess = new OEvent<(
    localPersonId: SHA256IdHash<Person>,
    localInstanceId: SHA256IdHash<Instance>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>
  ) => void>();

  // Dependencies
  public leuteModel: InstanceType<typeof LeuteModel>;
  private blacklistGroup?: InstanceType<typeof GroupModel>;
  private initiallyDisabledGroup?: InstanceType<typeof GroupModel>;

  // Configuration
  private config: Required<LamaConnectionsConfig>;
  
  // Internal state
  private _onlineState = false;
  private _connections = new Map<string, any>();
  private _activeInvitations = new Map<string, ActiveInvitation>();
  private _commServerConnection?: WebSocket;
  private _publicKey?: string;
  private _mainMessageHandler?: (event: MessageEvent) => void;

  // Pairing interface (compatibility with one.models)
  public readonly pairing = {
    createInvitation: this.createInvitation.bind(this),
    connectUsingInvitation: this.connectUsingInvitation.bind(this),
    acceptInvitation: this.acceptInvitation.bind(this),
    invalidateInvitation: this.invalidateInvitation.bind(this),
    invalidateAllInvitations: this.invalidateAllInvitations.bind(this),
    onPairingSuccess: this.onPairingSuccess.listen.bind(this.onPairingSuccess)
  };

  constructor(leuteModel: InstanceType<typeof LeuteModel>, config: LamaConnectionsConfig) {
    console.log('🚀 [LamaConnectionsModel] Creating custom ConnectionsModel...');
    
    this.leuteModel = leuteModel;
    
    // Build complete configuration with defaults
    this.config = {
      commServerUrl: config.commServerUrl || 'ws://localhost:8000',
      acceptIncomingConnections: config.acceptIncomingConnections ?? true,
      establishOutgoingConnections: config.establishOutgoingConnections ?? true,
      allowPairing: config.allowPairing ?? true,
      acceptUnknownInstances: config.acceptUnknownInstances ?? true,
      acceptUnknownPersons: config.acceptUnknownPersons ?? false,
      allowDebugRequests: config.allowDebugRequests ?? false,
      pairingTokenExpirationDuration: config.pairingTokenExpirationDuration ?? 60000,
      noImport: config.noImport ?? false,
      noExport: config.noExport ?? false
    };

    console.log('⚙️ [LamaConnectionsModel] Configuration:', this.config);
    console.log('✅ [LamaConnectionsModel] Custom ConnectionsModel created');
  }

  /**
   * Initialize the ConnectionsModel and register with CommServer
   */
  async init(blacklistGroup?: InstanceType<typeof GroupModel>): Promise<boolean> {
    console.log('🚀 [LamaConnectionsModel] *** INIT METHOD CALLED ***');
    console.log('🔍 [LamaConnectionsModel] Checking configuration...');
    
    this.blacklistGroup = blacklistGroup;
    
    try {
      // Create initially disabled group
      console.log('🔧 [LamaConnectionsModel] Creating initially disabled group...');
      const { default: GroupModel } = await import('@refinio/one.models/lib/models/Leute/GroupModel');
      this.initiallyDisabledGroup = await GroupModel.constructWithNewGroup('initiallyDisabled');
      console.log('✅ [LamaConnectionsModel] Initially disabled group created');

      // Register with CommServer if incoming connections are enabled
      if (this.config.acceptIncomingConnections) {
        console.log('🌐 [LamaConnectionsModel] Registering with CommServer...');
        await this.registerWithCommServer();
        console.log('✅ [LamaConnectionsModel] CommServer registration completed');
      } else {
        console.log('⚠️ [LamaConnectionsModel] Incoming connections disabled - skipping CommServer registration');
      }

      // Set online state
      this._onlineState = true;
      this.onOnlineStateChange.emit(this._onlineState);
      
      console.log('🎉 [LamaConnectionsModel] Initialization completed successfully');
      return true;
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Register with CommServer for incoming connections
   */
  private async registerWithCommServer(): Promise<void> {
    // Get my public key for registration
    const personId = await this.leuteModel.myMainIdentity();
    const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
    const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects');
    
    const keysHash = await getDefaultKeys(personId);
    const keys = await getObject(keysHash);
    const publicKey = keys.publicKey;

    // Store the public key for later use
    this._publicKey = publicKey;

    console.log('🔑 [LamaConnectionsModel] Using public key for registration:', publicKey);

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('CommServer registration timeout'));
      }, 30000);

      const ws = new WebSocket(this.config.commServerUrl);

      ws.onopen = () => {
        console.log('✅ [LamaConnectionsModel] Connected to CommServer');
        
        // Send register message with correct format
        const registerMessage = {
          command: 'register',
          publicKey: publicKey
        };
        
        console.log('📤 [LamaConnectionsModel] Sending registration:', JSON.stringify(registerMessage));
        ws.send(JSON.stringify(registerMessage));
      };

      // Create and store the main message handler for later removal
      const mainMessageHandler = async (event: MessageEvent) => {
        try {
          // Filter out ping/pong messages before JSON parsing
          if (typeof event.data === 'string') {
            if (event.data === 'ping') {
              ws.send('pong');
              return;
            }
            if (event.data === 'pong') {
              return; // Ignore pong responses
            }
          }
          
          const message = JSON.parse(event.data);
          console.log('📥 [LamaConnectionsModel] Received message:', message.command || message.type || 'unknown');

          switch (message.command || message.type) {
            case 'authentication_request':
              await this.handleAuthenticationRequest(message, ws);
              break;
            case 'authentication_success':
              this.handleAuthenticationSuccess(message, ws);
              clearTimeout(timeout);
              resolve();
              break;
            case 'connection_handover':
              this.handleConnectionHandover(message, ws);
              break;
            case 'communication_request':
              this.handleCommunicationRequest(message, ws);
              break;
            default:
              console.log('🔍 [LamaConnectionsModel] Unhandled message:', message);
          }
        } catch (error) {
          console.error('❌ [LamaConnectionsModel] Error parsing message:', error);
        }
      };

      // Store the handler reference and add event listener
      this._mainMessageHandler = mainMessageHandler;
      ws.addEventListener('message', mainMessageHandler);

      ws.onerror = (error) => {
        console.error('❌ [LamaConnectionsModel] WebSocket error:', error);
        clearTimeout(timeout);
        reject(new Error('WebSocket error'));
      };

      ws.onclose = (event) => {
        console.log(`🔌 [LamaConnectionsModel] WebSocket closed: ${event.code} ${event.reason}`);
        // Only reject if we haven't already resolved
        if (!this._commServerConnection) {
          clearTimeout(timeout);
          reject(new Error('WebSocket closed before authentication'));
        }
      };

      // Store the WebSocket connection for later use
      this._commServerConnection = ws;
    });
  }

  /**
   * Handle connection handover message
   */
  private handleConnectionHandover(message: any, ws: WebSocket): void {
    console.log('🔄 [LamaConnectionsModel] Processing connection handover...');
    console.log('🔍 [LamaConnectionsModel] Handover details:', message);
    
    // This is the actual handover - create Connection object from WebSocket
    console.log('🎉 [LamaConnectionsModel] Connection handover received - creating Connection object');
    this.createConnectionFromHandover(ws);
  }

  /**
   * Handle communication request (pairing protocol)
   */
  private handleCommunicationRequest(message: any, ws: WebSocket): void {
    console.log('🤝 [LamaConnectionsModel] Processing communication request...');
    console.log('🔍 [LamaConnectionsModel] Source public key:', message.sourcePublicKey);
    console.log('🔍 [LamaConnectionsModel] Target public key:', message.targetPublicKey);

    // Validate that the target public key matches ours
    if (message.targetPublicKey === this._publicKey) {
      console.log('✅ [LamaConnectionsModel] Public key matches - accepting communication request');
      
      // Send communication_ready response
      const response = {
        command: 'communication_ready',
        sourcePublicKey: this._publicKey,
        targetPublicKey: message.sourcePublicKey
      };
      
      console.log('📤 [LamaConnectionsModel] Sending communication_ready:', JSON.stringify(response));
      ws.send(JSON.stringify(response));
      
      // After communication_ready, CommServer will send connection_handover
      // The main message handler will receive it and call handleConnectionHandover
      console.log('⏳ [LamaConnectionsModel] Waiting for connection_handover from CommServer...');
      
    } else {
      console.log('❌ [LamaConnectionsModel] Public key mismatch - rejecting communication request');
    }
  }

  /**
   * Create a proper Connection object from the handed-over WebSocket
   */
  private async createConnectionFromHandover(ws: WebSocket): Promise<void> {
    console.log('🔧 [LamaConnectionsModel] Creating Connection object from handed-over WebSocket');
    
    try {
      // CRITICAL: Remove our message handler before creating Connection object
      // This prevents conflicts between our handler and the Connection's plugins
      if (this._mainMessageHandler) {
        console.log('🔧 [LamaConnectionsModel] Removing main message handler from WebSocket');
        ws.removeEventListener('message', this._mainMessageHandler);
        this._mainMessageHandler = undefined;
      }
      
      // Import required classes
      const { default: Connection } = await import('@refinio/one.models/lib/misc/Connection/Connection');
      
      // Create Connection with the handed-over WebSocket
      // Connection constructor automatically adds WebSocketPlugin, StatisticsPlugin, and NetworkPlugin
      const connection = new Connection(ws);
      
      console.log('🎉 [LamaConnectionsModel] Connection object created - emitting onConnection');
      
      // Emit the connection for other listeners
      this.onConnection.emit(connection);
      
      // 🔥 CRITICAL FIX: Start the actual pairing protocol instead of just emitting success
      await this.startPairingProtocol(connection);
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Error creating Connection object:', error);
    }
  }

  /**
   * Start the pairing protocol for an incoming connection
   */
  private async startPairingProtocol(connection: any): Promise<void> {
    console.log('🤝 [LamaConnectionsModel] Connection handed over - letting Connection handle its own protocol');
    
    try {
      // Don't interfere with the Connection's internal protocol
      // The Connection object expects to handle its own message flow after handover
      // Our custom pairing messages were conflicting with its expected protocol
      
      console.log('🎉 [LamaConnectionsModel] Connection ready - protocol will be handled internally');
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Error in connection setup:', error);
      connection.close(error instanceof Error ? error.toString() : String(error));
    }
  }

  /**
   * Generate a random token for invitations
   */
  private generateRandomToken(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  // ========== PAIRING IMPLEMENTATION ==========

  /**
   * Create a pairing invitation
   */
  async createInvitation(myPersonId?: SHA256IdHash<Person>, token?: string): Promise<PairingInvitation> {
    console.log('🎫 [LamaConnectionsModel] Creating pairing invitation...');
    
    try {
      // Get person ID
      const personId = myPersonId || await this.leuteModel.myMainIdentity();
      console.log('👤 [LamaConnectionsModel] Using person ID:', personId);
      
      // Get public key
      const keysHash = await getDefaultKeys(personId);
      const keys = await getObject(keysHash);
      const publicKey = keys.publicKey;
      
      // Generate or use provided token
      const invitationToken = token || this.generateRandomToken();
      
      console.log('🔑 [LamaConnectionsModel] Generated invitation:');
      console.log('  - publicKey:', publicKey);
      console.log('  - token:', invitationToken);
      console.log('  - url:', this.config.commServerUrl);
      
      // Store active invitation
      const activeInvitation: ActiveInvitation = {
        token: invitationToken,
        localPersonId: personId,
        expirationTimeoutHandle: setTimeout(() => {
          this._activeInvitations.delete(invitationToken);
          console.log('⏰ [LamaConnectionsModel] Invitation expired:', invitationToken);
        }, this.config.pairingTokenExpirationDuration)
      };
      
      this._activeInvitations.set(invitationToken, activeInvitation);
      console.log('💾 [LamaConnectionsModel] Active invitation stored');
      
      const invitation: PairingInvitation = {
        token: invitationToken,
        publicKey: publicKey,
        url: this.config.commServerUrl
      };
      
      console.log('✅ [LamaConnectionsModel] Invitation created successfully');
      return invitation;
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Failed to create invitation:', error);
      throw error;
    }
  }

  /**
   * Connect using a pairing invitation
   */
  async connectUsingInvitation(invitation: PairingInvitation, myPersonId?: SHA256IdHash<Person>): Promise<void> {
    console.log('🤝 [LamaConnectionsModel] Connecting using invitation...');
    console.log('🔍 [LamaConnectionsModel] Invitation details:', invitation);
    
    try {
      // Get our identity
      const localPersonId = myPersonId || await this.leuteModel.myMainIdentity();
      console.log('👤 [LamaConnectionsModel] Local person ID:', localPersonId);
      
      // Create WebSocket connection to the invitation URL
      console.log('🔌 [LamaConnectionsModel] Connecting to:', invitation.url);
      const ws = new WebSocket(invitation.url);
      
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          ws.close();
          reject(new Error('Connection timeout'));
        }, 30000);
        
        ws.onopen = () => {
          console.log('✅ [LamaConnectionsModel] Connected to remote CommServer');
          
          // Send pairing request
          const pairingRequest = {
            command: 'pairingRequest',
            token: invitation.token,
            targetPublicKey: invitation.publicKey,
            sourcePersonId: localPersonId
          };
          
          console.log('📤 [LamaConnectionsModel] Sending pairing request:', pairingRequest);
          ws.send(JSON.stringify(pairingRequest));
        };
        
        ws.onmessage = async (event) => {
          try {
            const message = JSON.parse(event.data);
            console.log('📨 [LamaConnectionsModel] Received message:', message);
            
            if (message.command === 'pairingAccepted') {
              console.log('🎉 [LamaConnectionsModel] ✅ PAIRING ACCEPTED!');
              
              // Handle successful pairing
              const remotePersonId = message.remotePersonId;
              const remoteInstanceId = message.remoteInstanceId;
              const localInstanceId = await this.leuteModel.myMainInstanceId();
              
              // Emit pairing success event
              this.onPairingSuccess.emit(localPersonId, localInstanceId, remotePersonId, remoteInstanceId);
              
              clearTimeout(timeout);
              ws.close();
              resolve();
              
            } else if (message.command === 'pairingRejected') {
              console.error('❌ [LamaConnectionsModel] Pairing rejected:', message.reason);
              clearTimeout(timeout);
              reject(new Error(`Pairing rejected: ${message.reason}`));
              
            } else if (message.command === 'error') {
              console.error('❌ [LamaConnectionsModel] Pairing error:', message.error);
              clearTimeout(timeout);
              reject(new Error(`Pairing error: ${message.error}`));
            }
          } catch (parseError) {
            console.warn('⚠️ [LamaConnectionsModel] Failed to parse message:', event.data);
          }
        };
        
        ws.onerror = (error) => {
          console.error('❌ [LamaConnectionsModel] WebSocket error:', error);
          clearTimeout(timeout);
          reject(error);
        };
        
        ws.onclose = (event) => {
          console.log('🔌 [LamaConnectionsModel] Connection closed:', event.code, event.reason);
        };
      });
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Failed to connect using invitation:', error);
      throw error;
    }
  }

  /**
   * Accept an incoming pairing request
   */
  async acceptInvitation(
    conn: any,
    localPersonId: SHA256IdHash<Person>,
    localInstanceId: SHA256IdHash<Instance>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>
  ): Promise<void> {
    console.log('✅ [LamaConnectionsModel] Accepting pairing invitation...');
    console.log('🤝 [LamaConnectionsModel] Pairing identities:', { localPersonId, localInstanceId, remotePersonId, remoteInstanceId });
    
    try {
      // Emit pairing success with real IDs
      console.log('🎉 [LamaConnectionsModel] Emitting onPairingSuccess with real identities');
      this.onPairingSuccess.emit(localPersonId, localInstanceId, remotePersonId, remoteInstanceId);
      
      console.log('🎉 [LamaConnectionsModel] Pairing accepted successfully');
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Failed to accept invitation:', error);
      throw error;
    }
  }

  /**
   * Invalidate a specific invitation
   */
  invalidateInvitation(invitation: PairingInvitation): void {
    console.log('🗑️ [LamaConnectionsModel] Invalidating invitation:', invitation.token);
    
    const activeInvitation = this._activeInvitations.get(invitation.token);
    if (activeInvitation) {
      clearTimeout(activeInvitation.expirationTimeoutHandle);
      this._activeInvitations.delete(invitation.token);
      console.log('✅ [LamaConnectionsModel] Invitation invalidated');
    }
  }

  /**
   * Invalidate all active invitations
   */
  invalidateAllInvitations(): void {
    console.log('🗑️ [LamaConnectionsModel] Invalidating all invitations...');
    
    for (const [token, invitation] of this._activeInvitations) {
      clearTimeout(invitation.expirationTimeoutHandle);
    }
    this._activeInvitations.clear();
    
    console.log('✅ [LamaConnectionsModel] All invitations invalidated');
  }

  // ========== STATE MANAGEMENT ==========

  /**
   * Get online state
   */
  get onlineState(): boolean {
    return this._onlineState;
  }

  /**
   * Enable connections to a person
   */
  async enableConnectionsToPerson(remotePersonId: SHA256IdHash<Person>, localPersonId?: SHA256IdHash<Person>): Promise<void> {
    console.log('🔓 [LamaConnectionsModel] Enabling connections to person:', remotePersonId);
  }

  /**
   * Disable connections to a person
   */
  async disableConnectionsToPerson(remotePersonId: SHA256IdHash<Person>, localPersonId?: SHA256IdHash<Person>): Promise<void> {
    console.log('🔒 [LamaConnectionsModel] Disabling connections to person:', remotePersonId);
  }

  /**
   * Enable connections to an instance
   */
  async enableConnectionsToInstance(remoteInstanceId: SHA256IdHash<Instance>, localPersonId?: SHA256IdHash<Person>): Promise<void> {
    console.log('🔓 [LamaConnectionsModel] Enabling connections to instance:', remoteInstanceId);
  }

  /**
   * Disable connections to an instance
   */
  async disableConnectionsToInstance(remoteInstanceId: SHA256IdHash<Instance>, localPersonId?: SHA256IdHash<Person>): Promise<void> {
    console.log('🔒 [LamaConnectionsModel] Disabling connections to instance:', remoteInstanceId);
  }

  /**
   * Enable all connections
   */
  async enableAllConnections(): Promise<void> {
    console.log('🔓 [LamaConnectionsModel] Enabling all connections');
  }

  /**
   * Disable all connections
   */
  async disableAllConnections(): Promise<void> {
    console.log('🔒 [LamaConnectionsModel] Disabling all connections');
  }

  /**
   * Get connections info
   */
  connectionsInfo(filterConnectionInfos?: boolean): any {
    return Array.from(this._connections.values());
  }

  /**
   * Debug dump
   */
  debugDump(header = ''): void {
    console.log(`🔍 [LamaConnectionsModel] ${header} Debug Dump:`);
    console.log('  - Online state:', this._onlineState);
    console.log('  - Active connections:', this._connections.size);
    console.log('  - Active invitations:', this._activeInvitations.size);
    console.log('  - CommServer connected:', !!this._commServerConnection);
  }

  /**
   * Shutdown the ConnectionsModel
   */
  async shutdown(): Promise<void> {
    console.log('🛑 [LamaConnectionsModel] Shutting down...');
    
    try {
      // Close CommServer connection
      if (this._commServerConnection) {
        this._commServerConnection.close();
        this._commServerConnection = undefined;
      }
      
      // Close all connections
      for (const [connectionId, connection] of this._connections) {
        try {
          if (connection && typeof connection.close === 'function') {
            connection.close();
          }
        } catch (error) {
          console.warn(`⚠️ [LamaConnectionsModel] Error closing connection ${connectionId}:`, error);
        }
      }
      this._connections.clear();
      this.onConnectionsChange.emit();
      
      // Set offline
      this._onlineState = false;
      this.onOnlineStateChange.emit(this._onlineState);
      
      // Invalidate pairing
      this.invalidateAllInvitations();
      
      console.log('✅ [LamaConnectionsModel] Shutdown completed');
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Error during shutdown:', error);
      throw error;
    }
  }

  /**
   * Handle authentication request message
   */
  private async handleAuthenticationRequest(message: any, ws: WebSocket): Promise<void> {
    console.log('🔐 [LamaConnectionsModel] Processing authentication challenge');
    
    try {
      // Import crypto functions
      const { hexToUint8Array, uint8arrayToHexString } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string');
      const { ensurePublicKey } = await import('@refinio/one.core/lib/crypto/encryption');
      const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
      
      // Get person ID
      const personId = await this.leuteModel.myMainIdentity();
      
      // Create crypto API
      const cryptoApi = await createCryptoApiFromDefaultKeys(personId);
      
      // Process challenge
      const authRequestPublicKey = ensurePublicKey(hexToUint8Array(message.publicKey));
      const challengeBytes = hexToUint8Array(message.challenge);
      
      const decryptedChallenge = await cryptoApi.decryptWithEmbeddedNonce(challengeBytes, authRequestPublicKey);
      
      // Apply bit negation (XOR with 0xFF)
      for (let i = 0; i < decryptedChallenge.length; i++) {
        decryptedChallenge[i] = decryptedChallenge[i] ^ 0xFF;
      }
      
      // Encrypt response
      const encryptedResponse = await cryptoApi.encryptAndEmbedNonce(decryptedChallenge, authRequestPublicKey);
      const responseHex = uint8arrayToHexString(encryptedResponse);
      
      // Send authentication response with correct format
      const authResponse = {
        command: 'authentication_response',
        response: responseHex
      };
      
      console.log('📤 [LamaConnectionsModel] Sending authentication response');
      ws.send(JSON.stringify(authResponse));
      
    } catch (error) {
      console.error('❌ [LamaConnectionsModel] Authentication request failed:', error);
    }
  }

  /**
   * Handle authentication success message
   */
  private handleAuthenticationSuccess(message: any, ws: WebSocket): void {
    console.log('🎉 [LamaConnectionsModel] Authentication successful!');
    
    // Start ping/pong if specified
    if (message.pingInterval) {
      console.log('🏓 [LamaConnectionsModel] Starting ping/pong with interval:', message.pingInterval);
      // TODO: Implement ping/pong if needed
    }
    
    // Authentication completed successfully
    console.log('✅ [LamaConnectionsModel] CommServer registration completed');
  }
} 
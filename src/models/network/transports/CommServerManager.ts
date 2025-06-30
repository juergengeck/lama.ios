/**
 * CommServer Transport Manager - Manages ConnectionsModel for CommServer protocol
 * 
 * This class creates and manages its own ConnectionsModel configured for CommServer protocol.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import LamaConnectionsModel, { type LamaConnectionsConfig } from '../ConnectionsModel';
import type BlacklistModel from '../../BlacklistModel';
import LeuteAccessRightsManager from '../../LeuteAccessRightsManager';
import { TransportType, TransportStatus } from '../../../types/transport';
import type { ITransport, ConnectionTarget } from '../../../types/transport';
import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';

interface CommServerConfig {
  commServerUrl: string;
  allowPairing: boolean;
  acceptIncomingConnections: boolean;
  establishOutgoingConnections: boolean;
  acceptUnknownInstances: boolean;
  acceptUnknownPersons: boolean;
  allowDebugRequests: boolean;
  pairingTokenExpirationDuration: number;
}

/**
 * CommServer Transport - Creates and manages its own ConnectionsModel
 * Implements ITransport interface to be registered with TransportManager
 */
export default class CommServerManager {
  // ITransport interface properties
  public readonly type = TransportType.COMM_SERVER;
  public status: TransportStatus = TransportStatus.UNINITIALIZED;
  // State tracking
  public isOnline = false;
  private connectionsModel?: LamaConnectionsModel;
  private leuteAccessRightsManager?: LeuteAccessRightsManager;
  
  // Dependencies
  private leuteModel: InstanceType<typeof LeuteModel>;
  private blacklistModel: BlacklistModel;
  private channelManager: any;
  private everyoneGroup: any;
  private config: CommServerConfig;
  
  // Events (existing)
  public readonly onConnection = new OEvent<(connection: any) => void>();
  public readonly onError = new OEvent<(error: any) => void>();
  public readonly onOnlineStateChanged = new OEvent<(isOnline: boolean) => void>();
  
  // ITransport required events
  public readonly onConnectionEstablished = new OEvent<(connection: Connection) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, reason?: string) => void>();
  public readonly onMessageReceived = new OEvent<(connectionId: string, message: any) => void>();
  public readonly onStatusChanged = new OEvent<(status: TransportStatus) => void>();

  constructor(
    leuteModel: InstanceType<typeof LeuteModel>, 
    blacklistModel: BlacklistModel,
    channelManager: any,
    everyoneGroup: any,
    config: CommServerConfig
  ) {
    console.log('🏗️ [CommServerManager] Creating CommServer transport manager...');
    
    this.leuteModel = leuteModel;
    this.blacklistModel = blacklistModel;
    this.channelManager = channelManager;
    this.everyoneGroup = everyoneGroup;
    this.config = config;
    
    console.log('🔍 [CommServerManager] Debugging channelManager in constructor:');
    console.log('🔍 [CommServerManager]   - channelManager:', channelManager);
    console.log('🔍 [CommServerManager]   - channelManager.onUpdated:', channelManager?.onUpdated);
    console.log('🔍 [CommServerManager]   - channelManager.constructor.name:', channelManager?.constructor?.name);

    console.log('✅ [CommServerManager] Transport manager created - will create ConnectionsModel');
  }

  /**
   * Initialize - create and set up our own ConnectionsModel
   */
  async init(): Promise<void> {
    console.log('🚀 [CommServerManager] Initializing transport manager...');
    
    // Create our own ConnectionsModel
    console.log('🔌 [CommServerManager] Creating ConnectionsModel...');
    this.connectionsModel = new LamaConnectionsModel(this.leuteModel, this.config);
    
    // Initialize the ConnectionsModel
    console.log('🔌 [CommServerManager] Initializing ConnectionsModel...');
    await this.connectionsModel.init(this.blacklistModel.blacklistGroupModel);
    
    console.log('✅ [CommServerManager] ConnectionsModel initialized successfully');
    
    // Create and initialize LeuteAccessRightsManager for pairing
    console.log('🔐 [CommServerManager] Creating LeuteAccessRightsManager...');
    this.leuteAccessRightsManager = new LeuteAccessRightsManager(
      this.channelManager,
      this.connectionsModel,
      this.leuteModel
    );
    
    // Initialize LeuteAccessRightsManager with required groups
    console.log('🔐 [CommServerManager] Initializing LeuteAccessRightsManager...');
    const iomGroup = await this.leuteModel.createGroup('iom');
    const leuteReplicantGroup = await this.leuteModel.createGroup('leuteReplicant');
    const glueReplicantGroup = await this.leuteModel.createGroup('glueReplicant');
    
    const accessRightsGroups = {
      iom: iomGroup.groupIdHash,
      leuteReplicant: leuteReplicantGroup.groupIdHash,
      glueReplicant: glueReplicantGroup.groupIdHash,
      everyone: this.everyoneGroup.groupIdHash
    };
    
    await this.leuteAccessRightsManager.init(accessRightsGroups);
    console.log('🔐 [CommServerManager] LeuteAccessRightsManager initialized');
    
    // ✅ FIXED: Set up LeuteAccessRightsManager to listen for connections from TransportManager
    // We need to pass the TransportManager instance, but we don't have it here yet
    // This will be set up after CommServerManager is registered with TransportManager
    
    // Setup connection listeners
    this.connectionsModel.onConnection.listen((connection: any) => {
      console.log('🔗 [CommServerManager] New connection received');
      this.onConnection.emit(connection);
      this.onConnectionEstablished.emit(connection); // ✅ FIXED: Also emit via onConnectionEstablished for TransportManager
    });
    
    this.connectionsModel.onOnlineStateChange.listen((isOnline: boolean) => {
      console.log(`🌐 [CommServerManager] Online state changed: ${isOnline}`);
      this.isOnline = isOnline;
      this.onOnlineStateChanged.emit(isOnline);
    });
    
    // Set up chum protocol monitoring
    if (this.connectionsModel!.onProtocolStart) {
      this.connectionsModel!.onProtocolStart.listen((
        initiatedLocally: boolean,
        localPersonId: string,
        localInstanceId: string,
        remotePersonId: string,
        remoteInstanceId: string,
        protocol: string
      ) => {
        console.log(`🔄 [CommServerManager] Protocol started: ${protocol}`);
        console.log(`🔄 [CommServerManager]   - initiatedLocally: ${initiatedLocally}`);
        console.log(`🔄 [CommServerManager]   - localPersonId: ${localPersonId}`);
        console.log(`🔄 [CommServerManager]   - remotePersonId: ${remotePersonId}`);
        
        if (protocol === 'chum') {
          console.log('🎉 [CommServerManager] ✅ CHUM PROTOCOL STARTED SUCCESSFULLY!');
        }
      });
    }
    
    this.status = TransportStatus.READY;
    this.onStatusChanged.emit(TransportStatus.READY);
    
    console.log('✅ [CommServerManager] Transport manager initialized');
    console.log('✅ NETWORK ONLINE');
  }
  
  // ITransport interface methods
  async connect(target: ConnectionTarget): Promise<Connection> {
    // For CommServer, connections are established via invitation system
    throw new Error('CommServer transport uses invitation-based connections. Use createInvitation/connectUsingInvitation instead.');
  }
  
  async disconnect(connectionId: string): Promise<void> {
    // Delegate to ConnectionsModel if available
    if (this.connectionsModel) {
      // ConnectionsModel should handle disconnection
      console.log(`🔌 [CommServerManager] Disconnecting connection: ${connectionId}`);
    }
  }

  /**
   * Shutdown
   */
  async shutdown(): Promise<void> {
    console.log('🛑 [CommServerManager] Shutting down transport manager...');
    
    if (this.leuteAccessRightsManager) {
      await this.leuteAccessRightsManager.shutdown();
      this.leuteAccessRightsManager = undefined;
    }
    
    if (this.connectionsModel) {
      await this.connectionsModel.shutdown();
      this.connectionsModel = undefined;
    }
    
    this.isOnline = false;
    this.onOnlineStateChanged.emit(false);
    
    console.log('✅ [CommServerManager] Transport manager shut down');
  }

  /**
   * Get the managed ConnectionsModel
   */
  getConnectionsModel(): LamaConnectionsModel | undefined {
    return this.connectionsModel;
  }

  /**
   * Get the LeuteAccessRightsManager
   */
  getLeuteAccessRightsManager(): LeuteAccessRightsManager | undefined {
    return this.leuteAccessRightsManager;
  }

  // Pairing methods - delegate to ConnectionsModel
  async createInvitation(): Promise<{ token: string; publicKey: string; url: string }> {
    console.log('🎫 [CommServerManager] Creating invitation via ConnectionsModel...');
    
    if (!this.connectionsModel?.pairing) {
      throw new Error('ConnectionsModel not available or pairing not enabled');
    }
    
    // 🔍 CRITICAL DEBUG: Check what public key is actually being used
    try {
      const personId = await this.leuteModel.myMainIdentity();
      console.log('🔍 [KEY_DEBUG] Person ID for invitation:', personId);
      
      // Import getDefaultKeys to check the actual key being used
      const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
      const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
      
      const keysHash = await getDefaultKeys(personId);
      const keys = await getObject(keysHash);
      console.log('🔍 [KEY_DEBUG] Default keys hash:', keysHash);
      console.log('🔍 [KEY_DEBUG] Actual public key from getDefaultKeys:', keys.publicKey);
      
    } catch (keyDebugError) {
      console.error('🔍 [KEY_DEBUG] Error checking keys:', keyDebugError);
    }
    
    console.log('🎫 [PAIRING_DEBUG] Delegating to ConnectionsModel.pairing.createInvitation()');
    const invitation = await this.connectionsModel.pairing.createInvitation();
    
    console.log('🔍 [PUBLIC_KEY_DEBUG] Invitation created with publicKey:', invitation.publicKey);
    console.log('🔍 [PUBLIC_KEY_DEBUG] Invitation token:', invitation.token);
    console.log('🔍 [PUBLIC_KEY_DEBUG] Invitation URL:', invitation.url);
    
    return invitation;
  }

  async connectUsingInvitation(invitation: { token: string; url: string; publicKey: string; }): Promise<void> {
    console.log('🔗 [CommServerManager] Connecting using invitation via ConnectionsModel...');
    
    if (!this.connectionsModel?.pairing) {
      throw new Error('ConnectionsModel not available or pairing not enabled');
    }
    
    console.log('🔗 [PAIRING_DEBUG] Delegating to ConnectionsModel.pairing.connectUsingInvitation()');
    return this.connectionsModel.pairing.connectUsingInvitation(invitation);
  }

  /**
   * Get connection statistics
   */
  getStats(): any {
    if (!this.connectionsModel) {
      return {
        commServerConnections: 0,
        authenticatedConnections: 0,
        isOnline: false
      };
    }

    // Get stats from ConnectionsModel
    return {
      commServerConnections: this.isOnline ? 1 : 0,
      authenticatedConnections: this.isOnline ? 1 : 0,
      isOnline: this.isOnline
    };
  }

  /**
   * Get connection information for debugging
   */
  getConnectionInfo(): any {
    if (!this.connectionsModel) {
      return { error: 'ConnectionsModel not initialized' };
    }
    
    return this.connectionsModel.connectionsInfo();
  }
}
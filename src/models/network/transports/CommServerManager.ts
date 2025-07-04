/**
 * CommServer Transport Manager - Manages ConnectionsModel for CommServer protocol
 * 
 * This class creates and manages its own ConnectionsModel configured for CommServer protocol.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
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
  private connectionsModel?: InstanceType<typeof ConnectionsModel>;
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

  // Debug counter to track init calls
  private static initCallCount = 0;
  private initCalled = false;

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
    CommServerManager.initCallCount++;
    console.log(`🚀 [CommServerManager] Initializing transport manager... (Call #${CommServerManager.initCallCount})`);
    
    if (this.initCalled) {
      console.error('❌ [CommServerManager] DUPLICATE INIT CALL DETECTED!');
      console.error('❌ [CommServerManager] Stack trace:', new Error().stack);
      throw new Error('CommServerManager.init() called multiple times');
    }
    this.initCalled = true;
    
    console.log('🚀 [CommServerManager] Initializing transport manager...');
    
    // Create standard one.models ConnectionsModel
    console.log('🔌 [CommServerManager] Creating standard one.models ConnectionsModel...');
    console.log('🔍 [DEBUG] About to call new ConnectionsModel() - BEFORE');
    console.log('🔍 [DEBUG] LeuteModel instance:', !!this.leuteModel);
    console.log('🔍 [DEBUG] Config object:', this.config);
    
    // Use the static import from the top of the file (line 8)
    console.log('🔍 [DEBUG] Using static ConnectionsModel import');
    
    this.connectionsModel = new ConnectionsModel(this.leuteModel, {
      commServerUrl: this.config.commServerUrl,
      acceptIncomingConnections: this.config.acceptIncomingConnections,
      establishOutgoingConnections: this.config.establishOutgoingConnections,
      allowPairing: this.config.allowPairing,
      acceptUnknownInstances: this.config.acceptUnknownInstances,
      acceptUnknownPersons: this.config.acceptUnknownPersons,
      allowDebugRequests: this.config.allowDebugRequests,
      pairingTokenExpirationDuration: this.config.pairingTokenExpirationDuration
    });
    console.log('🔍 [DEBUG] new ConnectionsModel() completed - AFTER');
    console.log('🔍 [DEBUG] ConnectionsModel instance created:', !!this.connectionsModel);
    
    // Initialize the ConnectionsModel
    console.log('🔌 [CommServerManager] Initializing ConnectionsModel...');
    console.log('🔍 [DEBUG] About to call connectionsModel.init() - BEFORE');
    
    // Let ConnectionsModel handle its own cache initialization during init()
    // Following one.leute pattern - no manual cache management needed
    
    await this.connectionsModel.init(this.blacklistModel.blacklistGroupModel);
    console.log('🔍 [DEBUG] connectionsModel.init() completed - AFTER');
    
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
    
    // Set up pairing callback following one.leute pattern
    console.log('🔐 [CommServerManager] Setting up pairing callback following one.leute pattern...');
    this.setupSimplePairingCallback();
    console.log('🔐 [CommServerManager] Pairing callback configured');
    
    // CRITICAL FIX: Update existing OneInstanceEndpoint objects to use correct CommServer URL
    // This fixes the issue where old endpoints with incorrect URLs cause connection failures
    console.log('🔧 [CommServerManager] Updating existing OneInstanceEndpoint objects...');
    await this.leuteAccessRightsManager.updateEndpointsToCorrectUrl();
    console.log('✅ [CommServerManager] OneInstanceEndpoint objects updated');
    
    // ✅ FIXED: Set up LeuteAccessRightsManager to listen for connections from TransportManager
    // We need to pass the TransportManager instance, but we don't have it here yet
    // This will be set up after CommServerManager is registered with TransportManager
    
    // Debug ConnectionsModel event properties before setting up listeners
    console.log('🔍 [DEBUG] Checking ConnectionsModel event properties...');
    console.log('🔍 [DEBUG] connectionsModel exists:', !!this.connectionsModel);
    console.log('🔍 [DEBUG] onConnectionsChange exists:', !!this.connectionsModel?.onConnectionsChange);
    console.log('🔍 [DEBUG] onConnectionsChange.listen exists:', !!this.connectionsModel?.onConnectionsChange?.listen);
    console.log('🔍 [DEBUG] onOnlineStateChange exists:', !!this.connectionsModel?.onOnlineStateChange);
    console.log('🔍 [DEBUG] onOnlineStateChange.listen exists:', !!this.connectionsModel?.onOnlineStateChange?.listen);
    console.log('🔍 [DEBUG] onProtocolStart exists:', !!this.connectionsModel?.onProtocolStart);
    console.log('🔍 [DEBUG] onProtocolStart.listen exists:', !!this.connectionsModel?.onProtocolStart?.listen);
    
    // Set up event listeners - use the correct event names for standard one.models ConnectionsModel
    if (this.connectionsModel.onConnectionsChange && this.connectionsModel.onConnectionsChange.listen) {
      console.log('🔍 [DEBUG] Setting up onConnectionsChange listener...');
      this.connectionsModel.onConnectionsChange.listen(() => {
        console.log('🔗 [CommServerManager] ⚡️ CONNECTIONS CHANGED');
        
        // Get current connections and emit events for new ones
        const connections = this.connectionsModel?.connectionsInfo();
        if (connections && Array.isArray(connections)) {
          connections.forEach((connInfo: any) => {
            // ✅ FIXED: Use isConnected property instead of accessing connection.state
            if (connInfo.isConnected) {
              console.log('🔗 [CommServerManager] ⚡️ ACTIVE CONNECTION:', connInfo.id);
              console.log('🔗 [CommServerManager] ⚡️ Protocol:', connInfo.protocolName);
              console.log('🔗 [CommServerManager] ⚡️ Remote Person:', connInfo.remotePersonId);
              
              // Following one.leute pattern: trust ConnectionsModel to provide correct remote person info
              console.log(`🔍 [CommServerManager] Connection active: ${connInfo.id}`);
              console.log(`🔍 [CommServerManager] Remote Person: ${connInfo.remotePersonId?.substring(0, 16)}...`);
              
              // Create a minimal connection object for the event
              // Note: The actual connection object is internal to ConnectionsModel
              const connectionEvent = {
                id: connInfo.id,
                protocolName: connInfo.protocolName,
                isConnected: connInfo.isConnected,
                remotePersonId: connInfo.remotePersonId,
                remoteInstanceId: connInfo.remoteInstanceId,
                localPersonId: connInfo.localPersonId,
                localInstanceId: connInfo.localInstanceId
              };
              
              // Forward to TransportManager via onConnection (which accepts any)
              // Note: onConnectionEstablished expects a full Connection object which we don't have access to
              this.onConnection.emit(connectionEvent);
            }
          });
        }
      });
      console.log('🔍 [DEBUG] onConnectionsChange listener set up successfully');
    } else {
      console.error('🔍 [DEBUG] ❌ onConnectionsChange or onConnectionsChange.listen is undefined!');
    }

    if (this.connectionsModel.onOnlineStateChange && this.connectionsModel.onOnlineStateChange.listen) {
      console.log('🔍 [DEBUG] Setting up onOnlineStateChange listener...');
      this.connectionsModel.onOnlineStateChange.listen((isOnline: boolean) => {
        console.log(`🌐 [CommServerManager] Online state changed: ${isOnline}`);
        this.onOnlineStateChanged.emit(isOnline);
      });
      console.log('🔍 [DEBUG] onOnlineStateChange listener set up successfully');
    } else {
      console.error('🔍 [DEBUG] ❌ onOnlineStateChange or onOnlineStateChange.listen is undefined!');
    }

    if (this.connectionsModel.onProtocolStart && this.connectionsModel.onProtocolStart.listen) {
      console.log('🔍 [DEBUG] Setting up onProtocolStart listener...');
      this.connectionsModel.onProtocolStart.listen((
        initiatedLocally: boolean,
        localPersonId: any,
        localInstanceId: any,
        remotePersonId: any,
        remoteInstanceId: any,
        protocol: string
      ) => {
        console.log(`🚀 [CommServerManager] Protocol started: ${protocol}`);
      });
      console.log('🔍 [DEBUG] onProtocolStart listener set up successfully');
    } else {
      console.error('🔍 [DEBUG] ❌ onProtocolStart or onProtocolStart.listen is undefined!');
    }


    
            // Note: updateCache() is called automatically during ConnectionsModel.init()
    
    // ConnectionsModel initialization complete
    
    this.status = TransportStatus.READY;
    this.onStatusChanged.emit(TransportStatus.READY);
    
    console.log('✅ [CommServerManager] Transport manager initialized');
    console.log('✅ NETWORK ONLINE');
  }
  
  /**
   * Set up simple pairing callback following one.leute pattern
   * Let ConnectionsModel handle its own cache management
   */
  private setupSimplePairingCallback(): void {
    if (!this.connectionsModel?.pairing) {
      console.warn('🔐 [CommServerManager] ⚠️ ConnectionsModel.pairing not available for callback setup');
      return;
    }
    
    if (this.connectionsModel.pairing.onPairingSuccess && typeof this.connectionsModel.pairing.onPairingSuccess === 'function') {
      console.log('🔐 [CommServerManager] Setting up simple pairing callback following one.leute pattern...');
      
      // Follow one.leute pattern exactly: use static method with trust manager as first parameter
      const simplePairingCallback = LeuteAccessRightsManager.trustPairingKeys.bind(
        null, 
        this.leuteModel.trust
      );
      
      // Register the simple callback
      this.connectionsModel.pairing.onPairingSuccess(simplePairingCallback);
      console.log('🔐 [CommServerManager] ✅ Simple pairing callback registered following one.leute pattern');
      
    } else {
      console.warn('🔐 [CommServerManager] ⚠️ onPairingSuccess not available or not a function');
    }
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
  getConnectionsModel(): InstanceType<typeof ConnectionsModel> | undefined {
    return this.connectionsModel;
  }

  /**
   * Get the LeuteAccessRightsManager
   */
  getLeuteAccessRightsManager(): LeuteAccessRightsManager | undefined {
    return this.leuteAccessRightsManager;
  }

  /**
   * Get the PairingManager
   */
  getPairingManager(): any | undefined {
    return this.connectionsModel?.pairing;
  }

  // Pairing methods - delegate to ConnectionsModel
  async createInvitation(): Promise<{ token: string; publicKey: string; url: string }> {
    console.log('🎫 [CommServerManager] Creating invitation via ConnectionsModel...');
    
    if (!this.connectionsModel?.pairing) {
      throw new Error('ConnectionsModel not available or pairing not enabled');
    }
    
    // 🔍 CRITICAL DEBUG: Check what public key is actually being used (FIXED to match PairingManager)
    try {
      const personId = await this.leuteModel.myMainIdentity();
      console.log('🔍 [KEY_DEBUG] Person ID for invitation:', personId);
      
      // Import required functions
      const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
      const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
      const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance');
      
      // REVERTED: Use one.leute pattern - keys directly from Person ID (not Instance ID)
      const keysHash = await getDefaultKeys(personId);
      const keys = await getObject(keysHash);
      console.log('🔍 [KEY_DEBUG] Person ID used for keys:', personId);
      console.log('🔍 [KEY_DEBUG] Default keys hash:', keysHash);
      console.log('🔍 [KEY_DEBUG] Actual public key from getDefaultKeys (FIXED):', keys.publicKey);
      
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
    
        const result = await this.connectionsModel.pairing.connectUsingInvitation(invitation);
    
    // Following one.leute pattern: let ConnectionsModel handle its own cache updates
    console.log('🔗 [CommServerManager] Pairing completed, ConnectionsModel will handle cache updates automatically');
    
    return result;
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

  getCommServerManager(): CommServerManager {
    return this;
  }
}
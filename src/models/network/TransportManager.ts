/**
 * TransportManager - Configures transports, starts them, gets out of the way
 * 
 * This class configures and starts transport implementations (like ConnectionsModelTransport)
 * and provides access to their results without interfering with their autonomous operation.
 * 
 * ARCHITECTURE: Configure → Start → Get out of the way → Provide results
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
// Remove unused imports - LeuteModel and GroupModel types not needed
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';

// Import dependencies for creating transport components
import BlacklistModel from '../BlacklistModel';
import LeuteAccessRightsManager from '../LeuteAccessRightsManager';

import {
  TransportType,
  TransportStatus,
  type ITransport,
  type ITransportManager,
  type ConnectionTarget,
  type TransportPreferences,
  type ConnectionContext,
  type TransportError,
  type ConnectionQuality,
  type ConnectionState,
  type TransportStats,
  type CommServerTransportConfig,
  type TransportConfig
} from '../../types/transport';

// Import the transport implementation
import CommServerManager from './transports/CommServerManager';

// Dependencies interface for TransportManager
interface TransportManagerDependencies {
  leuteModel: any; // LeuteModel
  channelManager: any; // ChannelManager instance
  everyoneGroup: any; // GroupModel
  commServerUrl: string;
}

export class TransportManager implements ITransportManager {
  private static instance: TransportManager | null = null;

  private transports: Map<TransportType, ITransport> = new Map();
  private connections = new Map<string, ConnectionState>();
  private preferences: TransportPreferences;
  private dependencies: TransportManagerDependencies;
  private blacklistModel: BlacklistModel;
  private commServerManager: CommServerManager;
  
  // Transport configuration management
  private transportConfigs = new Map<string, TransportConfig>();
  private transportConfigIdToNameMap = new Map<string, string>();
  private _transportChannelId: string = 'transport';
  private _cachedChannelInfoHash: SHA256IdHash<any> | null = null;
  private _transportConfigsLoaded = false;

  // Events
  public readonly onTransportRegistered = new OEvent<(transport: ITransport) => void>();
  public readonly onTransportUnregistered = new OEvent<(type: TransportType) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: any, transport: TransportType) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, transport: TransportType, reason?: string) => void>();
  public readonly onTransportSelected = new OEvent<(type: TransportType, target: ConnectionTarget) => void>();
  
  // Transport configuration events (following LLMManager pattern)
  public readonly onTransportConfigAdded = new OEvent<(config: TransportConfig, idHash: SHA256IdHash<TransportConfig>) => void>();
  public readonly onTransportConfigUpdated = new OEvent<(config: TransportConfig) => void>();
  public readonly onTransportConfigRemoved = new OEvent<(configId: string) => void>();

  // New event for online state
  private _isOnline = false;
  public readonly onOnlineStateChanged = new OEvent<(isOnline: boolean) => void>();

  // Add missing property
  private isInitialized = false;

  /**
   * Get the singleton TransportManager instance
   */
  public static getInstance(dependencies?: TransportManagerDependencies): TransportManager {
    console.log('🔍 [TransportManager] getInstance() called...');
    console.trace('🔍 [TransportManager] getInstance() call stack:');
    
    if (TransportManager.instance) {
      console.log('✅ [TransportManager] Returning existing singleton instance');
      return TransportManager.instance;
    }

    if (!dependencies) {
      throw new Error('TransportManager: dependencies required for first initialization');
    }

    console.log('🆕 [TransportManager] Creating NEW singleton instance');
    TransportManager.instance = new TransportManager(dependencies);
    console.log('✅ [TransportManager] NEW singleton instance created');
    return TransportManager.instance;
  }

  /**
   * Reset the singleton (for testing purposes only)
   */
  public static resetInstance(): void {
    console.log('[TransportManager] Resetting singleton instance');
    TransportManager.instance = null;
  }

  constructor(dependencies: TransportManagerDependencies) {
    console.log('🏗️ [TransportManager] Configuring transport coordination...');
    
    this.dependencies = dependencies;
    this.blacklistModel = new BlacklistModel();

    // ✅ CORRECT ARCHITECTURE: Let CommServerManager create and own its ConnectionsModel
    this.commServerManager = new CommServerManager(
      dependencies.leuteModel,
      this.blacklistModel,
      dependencies.channelManager,
      dependencies.everyoneGroup,
      {
        commServerUrl: dependencies.commServerUrl,
        allowPairing: true,
        acceptIncomingConnections: true,
        establishOutgoingConnections: true,
        acceptUnknownInstances: true,
        acceptUnknownPersons: true,  // ✅ Required for pairing with unknown persons (like edda.one)
        allowDebugRequests: true,
        pairingTokenExpirationDuration: 60000 * 15 // 15 minutes like one.leute
      }
    );

    console.log('✅ [TransportManager] Transport coordination configured');

    // Default preferences - prefer CommServer
    this.preferences = {
      preferred: [TransportType.COMM_SERVER],
      fallback: [],
      timeout: 30000,
      retryAttempts: 3,
      context: {
        requiresInternet: true,
        reliability: 'high'
      }
    };

    // Set up online state listener
    this.commServerManager.onOnlineStateChanged.listen(isOnline => {
      this._isOnline = isOnline;
      this.onOnlineStateChanged.emit(isOnline);
      if (isOnline) {
        console.log('✅ NETWORK ONLINE');
      } else {
        console.log('❌ NETWORK OFFLINE');
      }
    });

    console.log('[TransportManager] ✅ Configured - ready to start');
  }

  /**
   * Initialize the TransportManager - follows one.leute initialization order exactly
   */
  async init(): Promise<void> {
    // ✅ CRITICAL FIX: Prevent re-initialization if already initialized
    if (this.isInitialized) {
      console.warn('[TransportManager] ⚠️ ALREADY INITIALIZED! Skipping duplicate initialization.');
      return;
    }
    
    console.log('[TransportManager] 🚀 Initializing transport manager for the first time...');
    
    // Validate dependencies before proceeding
    if (!this.dependencies.leuteModel) {
      throw new Error('TransportManager: leuteModel is undefined');
    }
    if (!this.dependencies.everyoneGroup) {
      throw new Error('TransportManager: everyoneGroup is undefined');
    }
    if (!this.dependencies.channelManager) {
      throw new Error('TransportManager: channelManager is undefined');
    }
    
    console.log('[TransportManager] ✅ All dependencies validated');
    
    // 1. Initialize BlacklistModel (required by ConnectionsModel)
    const blacklistGroup = await this.dependencies.leuteModel.createGroup('blacklist');
    this.blacklistModel.init(blacklistGroup, this.dependencies.everyoneGroup);
    console.log('[TransportManager] ✅ BlacklistModel initialized.');

    // 2. ✅ CRITICAL FIX: Initialize CommServerManager (which creates its own LeuteAccessRightsManager)
    // This follows one.leute pattern exactly
    await this.commServerManager.init();
    console.log('[TransportManager] ✅ ConnectionsModel initialized.');

    // 4. Set up connection event bridging
    this.commServerManager.onConnection.listen((connection) => {
      console.log('[TransportManager] 📡 Connection received from CommServerManager');
      this.onConnectionEstablished.emit(connection, TransportType.COMM_SERVER);
    });

    // 5. Set up LeuteAccessRightsManager to listen for connections (for chum protocol)
    const leuteAccessRightsManager = this.commServerManager.getLeuteAccessRightsManager();
    if (leuteAccessRightsManager && leuteAccessRightsManager.setupConnectionListener) {
      console.log('[TransportManager] 🔗 Setting up LeuteAccessRightsManager connection listener...');
      leuteAccessRightsManager.setupConnectionListener(this);
      console.log('[TransportManager] ✅ LeuteAccessRightsManager connection listener configured');
    } else {
      console.warn('[TransportManager] ⚠️ LeuteAccessRightsManager or setupConnectionListener not available');
    }

    // ✅ CRITICAL FIX: Set the flag AFTER successful initialization
    this.isInitialized = true;
    
    console.log('[TransportManager] ✅ TransportManager initialization complete.');
  }

  /**
   * Register a transport implementation with the manager.
   */
  registerTransport(transport: ITransport): void {
    console.log(`[TransportManager] Registering transport: ${transport.type}`);
    
    if (this.transports.has(transport.type)) {
      console.warn(`[TransportManager] Transport ${transport.type} already registered, replacing`);
    }

    this.transports.set(transport.type, transport);
    this.setupTransportBridge(transport);
    this.onTransportRegistered.emit(transport);

    console.log(`[TransportManager] ✅ Transport ${transport.type} registered successfully`);
  }

  /**
   * Unregister a transport implementation
   */
  unregisterTransport(type: TransportType): void {
    console.log(`[TransportManager] Unregistering transport: ${type}`);
    
    const transport = this.transports.get(type);
    if (!transport) {
      console.warn(`[TransportManager] Transport ${type} not found for unregistration`);
      return;
    }

    // Close all connections for this transport
    const connectionsToClose = Array.from(this.connections.entries())
      .filter(([_, state]) => state.transport === type)
      .map(([id, _]) => id);

    for (const connectionId of connectionsToClose) {
      this.closeConnection(connectionId, 'Transport unregistered');
    }

    this.transports.delete(type);
    this.onTransportUnregistered.emit(type);

    console.log(`[TransportManager] ✅ Transport ${type} unregistered successfully`);
  }

  /**
   * Get all registered transports
   */
  getTransports(): Map<TransportType, ITransport> {
    return new Map(this.transports);
  }

  /**
   * Get a specific transport
   */
  getTransport(type: TransportType): ITransport | undefined {
    return this.transports.get(type);
  }

  /**
   * Initialize all registered transports
   */
  async initAllTransports(): Promise<void> {
    console.log('[TransportManager] Initializing all registered transports...');
    
    const initPromises = Array.from(this.transports.values()).map(async (transport) => {
      try {
        console.log(`[TransportManager] Initializing transport: ${transport.type}`);
        await transport.init();
        console.log(`[TransportManager] ✅ Transport ${transport.type} initialized`);
      } catch (error) {
        console.error(`[TransportManager] ❌ Failed to initialize transport ${transport.type}:`, error);
        throw error;
      }
    });

    await Promise.all(initPromises);
    console.log('[TransportManager] ✅ All transports initialized successfully');
  }

  /**
   * Shutdown the TransportManager and all its components
   */
  async shutdown(): Promise<void> {
    console.log('[TransportManager] Shutting down...');
    await this.shutdownAllTransports();
    await this.commServerManager.shutdown();
    console.log('[TransportManager] ✅ Shutdown complete');
  }

  /**
   * Shutdown all registered transports
   */
  async shutdownAllTransports(): Promise<void> {
    console.log('[TransportManager] Shutting down all transports...');
    
    const shutdownPromises = Array.from(this.transports.values()).map(async (transport) => {
      try {
        console.log(`[TransportManager] Shutting down transport: ${transport.type}`);
        await transport.shutdown();
        console.log(`[TransportManager] ✅ Transport ${transport.type} shut down`);
      } catch (error) {
        console.error(`[TransportManager] ❌ Failed to shutdown transport ${transport.type}:`, error);
      }
    });

    await Promise.all(shutdownPromises);
    this.connections.clear();
    console.log('[TransportManager] ✅ All transports shut down');
  }

  /**
   * Connect to a target using optimal transport selection
   */
  async connectToDevice(target: ConnectionTarget, preferences?: TransportPreferences): Promise<any> {
    const effectivePreferences = preferences || this.preferences;
    console.log('[TransportManager] Connecting to device with preferences:', effectivePreferences);

    // Select optimal transport
    const selectedTransport = this.selectOptimalTransport(target, effectivePreferences);
    if (!selectedTransport) {
      throw new Error('No suitable transport available for connection');
    }

    console.log(`[TransportManager] Selected transport: ${selectedTransport} for target:`, target);
    this.onTransportSelected.emit(selectedTransport, target);

    return this.connectViaTransport(selectedTransport, target);
  }

  /**
   * Connect using a specific transport
   */
  async connectViaTransport(type: TransportType, target: ConnectionTarget): Promise<any> {
    console.log(`[TransportManager] Connecting via specific transport: ${type}`);
    
    const transport = this.transports.get(type);
    if (!transport) {
      throw new Error(`Transport ${type} not registered`);
    }

    if (transport.status !== TransportStatus.READY && transport.status !== TransportStatus.CONNECTED) {
      throw new Error(`Transport ${type} not ready (status: ${transport.status})`);
    }

    try {
      console.log(`[TransportManager] Attempting connection via ${type}...`);
      const connection = await transport.connect(target);
      
      // Register the connection
      const connectionId = String(connection.id);
      const connectionState: ConnectionState = {
        id: connectionId,
        transport: type,
        target,
        status: 'connected',
        establishedAt: new Date(),
        lastActivity: new Date()
      };
      
      this.connections.set(connectionId, connectionState);
      this.onConnectionEstablished.emit(connection, type);
      
      console.log(`[TransportManager] ✅ Connection established via ${type}: ${connection.id}`);
      return connection;
      
    } catch (error) {
      console.error(`[TransportManager] ❌ Connection failed via ${type}:`, error);
      throw error;
    }
  }

  /**
   * Set default transport preferences
   */
  setTransportPreferences(preferences: TransportPreferences): void {
    console.log('[TransportManager] Setting transport preferences:', preferences);
    this.preferences = { ...preferences };
  }

  /**
   * Get current transport preferences
   */
  getTransportPreferences(): TransportPreferences {
    return { ...this.preferences };
  }

  /**
   * Get connection quality for all connections
   */
  async getConnectionQualities(): Promise<Map<string, ConnectionQuality>> {
    const qualities = new Map<string, ConnectionQuality>();
    
    for (const [connectionId, state] of Array.from(this.connections.entries())) {
      const transport = this.transports.get(state.transport);
      if (transport?.getConnectionQuality) {
        try {
          const quality = await transport.getConnectionQuality(connectionId);
          qualities.set(connectionId, quality);
        } catch (error) {
          console.warn(`[TransportManager] Failed to get quality for connection ${connectionId}:`, error);
        }
      }
    }
    
    return qualities;
  }

  /**
   * Get transport statistics
   */
  getTransportStats(): Map<TransportType, TransportStats> {
    const stats = new Map<TransportType, TransportStats>();
    
    for (const [type, transport] of Array.from(this.transports.entries())) {
      const connectionCount = Array.from(this.connections.values())
        .filter(state => state.transport === type).length;
      
      // Basic stats - can be enhanced with more detailed metrics
      const transportStats: TransportStats = {
        type,
        activeConnections: connectionCount,
        totalConnections: connectionCount, // TODO: Track historical data
        connectionFailures: 0, // TODO: Track failures
        averageConnectionTime: 0, // TODO: Track timing
        bytesSent: 0, // TODO: Track bytes
        bytesReceived: 0, // TODO: Track bytes
        uptime: 0 // TODO: Track uptime
      };
      
      stats.set(type, transportStats);
    }
    
    return stats;
  }

  /**
   * Close a specific connection
   */
  private async closeConnection(connectionId: string, reason?: string): Promise<void> {
    const state = this.connections.get(connectionId);
    if (!state) {
      console.warn(`[TransportManager] Connection ${connectionId} not found for closure`);
      return;
    }

    const transport = this.transports.get(state.transport);
    if (transport) {
      try {
        await transport.disconnect(connectionId);
      } catch (error) {
        console.error(`[TransportManager] Error closing connection ${connectionId}:`, error);
      }
    }

    this.connections.delete(connectionId);
    this.onConnectionClosed.emit(connectionId, state.transport, reason);
  }

  /**
   * Select optimal transport based on target and preferences
   */
  private selectOptimalTransport(target: ConnectionTarget, preferences: TransportPreferences): TransportType | null {
    // Try preferred transports first
    for (const type of preferences.preferred) {
      const transport = this.transports.get(type);
      if (transport && this.isTransportSuitable(transport, target, preferences.context)) {
        return type;
      }
    }

    // Try fallback transports
    for (const type of preferences.fallback) {
      const transport = this.transports.get(type);
      if (transport && this.isTransportSuitable(transport, target, preferences.context)) {
        return type;
      }
    }

    // No suitable transport found
    console.warn('[TransportManager] No suitable transport found for target:', target);
    return null;
  }

  /**
   * Check if transport is suitable for the given context
   */
  private isTransportSuitable(transport: ITransport, target: ConnectionTarget, context?: ConnectionContext): boolean {
    // Basic availability check
    if (transport.status !== TransportStatus.READY && transport.status !== TransportStatus.CONNECTED) {
      return false;
    }

    // Check if transport can connect to target (if supported)
    if (transport.canConnectTo) {
      // This would be async, but for now we'll do basic checks
      // TODO: Make this async and cache results
    }

    // Context-based checks
    if (context) {
      const capabilities = transport.getCapabilities?.();
      
      if (context.requiresInternet && !capabilities?.reliable) {
        // For now, assume CommServer is reliable for internet
        return transport.type === TransportType.COMM_SERVER;
      }
      
      if (context.isOffline && capabilities?.offline !== true) {
        return false;
      }
    }

    return true;
  }

  /**
   * Set up event bridging between transport and manager
   */
  private setupTransportBridge(transport: ITransport): void {
    console.log(`[TransportManager] Setting up event bridge for transport: ${transport.type}`);

    // Guard against duplicate bridge setup
    if ((transport as any)._bridgeSetup) {
      console.log(`[TransportManager] Event bridge already set up for transport: ${transport.type}, skipping`);
      return;
    }
    (transport as any)._bridgeSetup = true;

    // Bridge connection events
    transport.onConnectionEstablished.listen((connection) => {
      const connectionId = String(connection.id);
      
      if ((connection as any).isInfrastructure) {
        // This is infrastructure readiness, not a peer connection
        console.log(`[TransportManager] 🚀 Transport infrastructure ready: ${transport.type}`);
        console.log(`[TransportManager] ✅ Transport ${transport.type} is now available for pairing and communication`);
        
        // Don't store infrastructure signals as connections
        // Just forward the readiness signal
        this.onConnectionEstablished.emit(connection, transport.type);
      } else {
        // This is an actual peer connection
        console.log(`[TransportManager] 🔗 Peer connection established via ${transport.type}: ${connectionId}`);
        
        const connectionState: ConnectionState = {
          id: connectionId,
          transport: transport.type,
          target: {}, // TODO: Store target from connection attempt
          status: 'connected',
          establishedAt: new Date(),
          lastActivity: new Date()
        };
        
        this.connections.set(connectionId, connectionState);
        
        // Forward peer connection
        try {
          this.onConnectionEstablished.emit(connection, transport.type);
        } catch (error) {
          console.error(`[TransportManager] Error forwarding peer connection:`, error);
        }
      }
    });

    // Bridge close events
    transport.onConnectionClosed.listen((connectionId, reason) => {
      console.log(`[TransportManager] Connection closed via ${transport.type}: ${connectionId}, reason: ${reason}`);
      
      const state = this.connections.get(connectionId);
      if (state) {
        this.connections.delete(connectionId);
        this.onConnectionClosed.emit(connectionId, transport.type, reason);
      }
    });

    // Bridge message events
    transport.onMessageReceived.listen((connectionId, message) => {
      // Update last activity
      const state = this.connections.get(connectionId);
      if (state) {
        state.lastActivity = new Date();
      }

      // Let ConnectionsModel handle pairing messages directly - don't intercept them
      // Pairing protocol is handled internally by ConnectionsModel
    });

    // Bridge error events
    transport.onError.listen((error) => {
      console.error(`[TransportManager] Transport ${transport.type} error:`, error);
      // TODO: Implement error handling strategy
    });

    // Bridge status change events
    transport.onStatusChanged.listen((status) => {
      console.log(`[TransportManager] Transport ${transport.type} status changed to: ${status}`);
      // TODO: Implement status change handling
    });

    console.log(`[TransportManager] ✅ Event bridge set up for transport: ${transport.type}`);
  }

  /**
   * Get the BlacklistModel instance.
   */
  getBlacklistModel(): BlacklistModel {
    return this.blacklistModel;
  }

  /**
   * Get the LeuteAccessRightsManager instance
   */
  getLeuteAccessRightsManager(): LeuteAccessRightsManager | undefined {
    return this.commServerManager.getLeuteAccessRightsManager();
  }

  /**
   * Helper method for pairing callback to add Someone to contacts
   * This bridges the gap between ConnectionsModel (deep in networking) and LeuteModel (app layer)
   */
  public async addPairedPersonToContacts(
    remotePersonId: SHA256IdHash<Person>, 
    profileIdHash: SHA256IdHash<any>
  ): Promise<void> {
    try {
      console.log(`🔗 [TransportManager] Adding paired person to contacts: ${remotePersonId}`);
      
      // Import SomeoneModel
      const SomeoneModelModule = await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js');
      const SomeoneModel = SomeoneModelModule.default;
      
      // Create Someone with the profile hash
      const someone = await SomeoneModel.constructWithNewSomeone(
        remotePersonId, 
        profileIdHash
      );
      
      console.log(`🔗 [TransportManager] Someone object created: ${someone.idHash}`);
      
      // Add Someone to contacts using the LeuteModel we have access to
      await this.dependencies.leuteModel.addSomeoneElse(someone.idHash);
      console.log(`🔗 [TransportManager] ✅ Someone added to contacts: ${someone.idHash}`);
      console.log(`🔗 [TransportManager] 🚀 Chum sync should now start for ${remotePersonId}`);
      
    } catch (error) {
      console.error(`🔗 [TransportManager] ❌ Error adding paired person to contacts:`, error);
      throw error;
    }
  }

  /**
   * Get the ConnectionsModel instance
   */
  getConnectionsModel(): any {
    return this.commServerManager.getConnectionsModel();
  }

  /**
   * Create an invitation for pairing
   */
  async createInvitation(): Promise<{ token: string; publicKey: string; url: string }> {
    console.log('[TransportManager] Creating invitation via ConnectionsModel...');
    if (!this.commServerManager) {
      throw new Error('ConnectionsModel not initialized');
    }
    return this.commServerManager.createInvitation();
  }

  /**
   * Connect using an invitation
   */
  async connectUsingInvitation(invitation: { token: string; url: string; publicKey: string; }): Promise<void> {
    console.log('[TransportManager] Connecting using invitation...');
    
    if (!this.commServerManager) {
      throw new Error('ConnectionsModel not initialized');
    }
    
    // ✅ CORRECTED: Using the correct API path: commServerManager.connectUsingInvitation
    await this.commServerManager.connectUsingInvitation(invitation);
    
    console.log('[TransportManager] ✅ Invitation connection process initiated.');
  }

  // ========== Transport Configuration Management (following LLMManager pattern) ==========

  /**
   * Ensure the transport channel exists in the channel manager
   * Following the LLMManager pattern for channel management
   */
  private async ensureTransportChannelExists(): Promise<SHA256IdHash<any>> {
    if (this._cachedChannelInfoHash) {
      return this._cachedChannelInfoHash;
    }

    try {
      console.log('[TransportManager] Ensuring transport channel exists');
      
      const channelId = 'transport';
      this._transportChannelId = channelId;
      
      // Get owner ID if we have LeuteModel available
      let owner: SHA256IdHash<Person> | null = null;
      if (this.dependencies.leuteModel) {
        try {
          owner = await this.dependencies.leuteModel.myMainIdentity();
          console.log(`[TransportManager] Using owner ID for channel: ${owner}`);
        } catch (e) {
          console.warn('[TransportManager] Could not get owner ID:', e);
        }
      }
      
      // Create the channel - channelManager handles existence checks internally
      console.log(`[TransportManager] Creating/ensuring channel: ${channelId}`);
      const infoIdHash = await this.dependencies.channelManager.createChannel(channelId, owner);
      
      if (!infoIdHash) {
        throw new Error('Transport channel creation returned null');
      }
      
      console.log(`[TransportManager] Transport channel ensured with info hash: ${infoIdHash}`);
      
      // Verify the channel works immediately
      try {
        const objects = await this.dependencies.channelManager.getObjects({ channelId });
        console.log(`[TransportManager] Channel verification successful - ${objects.length} objects accessible`);
      } catch (verifyError) {
        console.error('[TransportManager] Channel verification failed:', verifyError);
        throw new Error(`Transport channel verification failed: ${verifyError}`);
      }
      
      // Cache the channel info hash only after successful verification
      this._cachedChannelInfoHash = infoIdHash;
      
      return infoIdHash;
    } catch (error) {
      console.error('[TransportManager] Failed to ensure transport channel exists:', error);
      this._cachedChannelInfoHash = null;
      throw error;
    }
  }

  /**
   * Load transport configurations from the channel
   * Following the LLMManager pattern for object loading
   */
  private async loadTransportConfigsFromChannel(): Promise<void> {
    try {
      console.log('[TransportManager] Loading transport configurations from channel');
      
      const queryParams = {
        channelId: this._transportChannelId,
        type: 'TransportConfig' as any
      };
      
      const objects = await this.dependencies.channelManager.getObjects(queryParams);
      console.log(`[TransportManager] Found ${objects.length} transport config objects in channel`);
      
      const configs = objects
        .filter(obj => obj?.data?.$type$ === 'TransportConfig' && !obj.data.deleted)
        .map(obj => obj.data as TransportConfig);
      
      console.log(`[TransportManager] Filtered to ${configs.length} valid transport configurations`);
      
      // Store configurations by type for consistent lookups
      for (const config of configs) {
        const idHash = await calculateIdHashOfObj(config) as SHA256IdHash<TransportConfig>;
        
        this.transportConfigs.set(config.type, config);
        this.transportConfigIdToNameMap.set(config.type, idHash);
        this.transportConfigIdToNameMap.set(idHash, config.type);
        
        console.log(`[TransportManager] Registered transport config ${config.type} with ID ${idHash}`);
      }
      
      this._transportConfigsLoaded = true;
      console.log(`[TransportManager] Transport configurations loaded: ${this.transportConfigs.size} configs`);
      
    } catch (error) {
      console.error('[TransportManager] Error loading transport configurations:', error);
      throw error;
    }
  }

  /**
   * Ensure a default transport configuration exists
   * Creates a default CommServer configuration if none exists
   */
  private async ensureDefaultTransportConfig(): Promise<void> {
    try {
      // Check if any transport configs exist
      if (this.transportConfigs.size > 0) {
        console.log('[TransportManager] Transport configurations already exist, skipping default creation');
        return;
      }
      
      console.log('[TransportManager] Creating default transport configuration');
      
      // Create default CommServer configuration using TypeScript interface structure
      const defaultConfig: TransportConfig = {
        type: TransportType.COMM_SERVER,
        options: {
          commServerUrl: this.dependencies.commServerUrl,
          reconnectInterval: 30000,
          maxReconnectAttempts: 5,
          connectionTimeout: 60000
        }
      };
      
      // Temporarily store only in memory to avoid versioned object storage issues
      // TODO: Fix storeTransportConfig to properly convert TypeScript interface to recipe format
      console.log('[TransportManager] Storing config in memory (skipping persistent storage for now)');
      this.transportConfigs.set(defaultConfig.type, defaultConfig);
      console.log('[TransportManager] Default transport configuration created successfully');
      
    } catch (error) {
      console.error('[TransportManager] Error creating default transport configuration:', error);
      throw error;
    }
  }

  /**
   * Store a transport configuration in the channel
   * Following the LLMManager pattern for object storage
   */
  private async storeTransportConfig(config: TransportConfig): Promise<{ idHash: SHA256IdHash<TransportConfig>, fullHash: SHA256Hash<TransportConfig> }> {
    const configKey = config.type;
    try {
      console.log(`[TransportManager] Storing transport config: ${configKey}`);
      
      // Get owner ID for consistent channel operations
      let owner: SHA256IdHash<Person> | null = null;
      if (this.dependencies.leuteModel) {
        try {
          owner = await this.dependencies.leuteModel.myMainIdentity();
        } catch (e) {
          console.warn('[TransportManager] Could not get owner ID:', e);
        }
      }
      
      // Store using one.core's versioned storage (following LLMManager pattern)
      console.log(`[TransportManager] Storing config ${configKey} in versioned storage`);
      const storeResult = await storeVersionedObject(config);
      
      // Validate the result structure
      if (!storeResult || !storeResult.idHash || !storeResult.hash) {
        throw new Error(`[TransportManager] storeVersionedObject did not return expected hashes for config ${configKey}`);
      }
      
      // Use the returned hashes
      const idHash = storeResult.idHash as SHA256IdHash<TransportConfig>;
      const fullHash = storeResult.hash as SHA256Hash<TransportConfig>;
      console.log(`[TransportManager] Got hashes: idHash=${idHash}, fullHash=${fullHash}`);
      
      // Post to channel
      console.log(`[TransportManager] Posting config ${configKey} to channel ${this._transportChannelId}`);
      await this.dependencies.channelManager.postToChannel(this._transportChannelId, config, owner);
      
      // Update internal maps
      this.transportConfigs.set(configKey, config);
      this.transportConfigIdToNameMap.set(configKey, idHash);
      this.transportConfigIdToNameMap.set(idHash, configKey);
      
      console.log(`[TransportManager] ✅ Transport config ${configKey} stored with ID ${idHash}`);
      
      // Emit event
      this.onTransportConfigAdded.emit(config, idHash);
      
      return { idHash, fullHash };
    } catch (error) {
      console.error(`[TransportManager] Error storing transport config ${configKey}:`, error);
      throw error;
    }
  }

  /**
   * Get all transport configurations
   * Public API for accessing stored configurations
   */
  public async listTransportConfigs(): Promise<TransportConfig[]> {
    if (!this._transportConfigsLoaded) {
      await this.loadTransportConfigsFromChannel();
    }
    return Array.from(this.transportConfigs.values());
  }

  /**
   * Get a transport configuration by type
   */
  public async getTransportConfigByType(type: TransportType): Promise<TransportConfig | undefined> {
    if (!this._transportConfigsLoaded) {
      await this.loadTransportConfigsFromChannel();
    }
    return this.transportConfigs.get(type);
  }

  /**
   * Add a new transport configuration
   * Public API for creating new transport configurations
   */
  public async addTransportConfig(config: TransportConfig): Promise<TransportConfig> {
    await this.storeTransportConfig(config);
    return config;
  }

  /**
   * Check if the primary transport is online
   */
  get isOnline(): boolean {
    return this.commServerManager?.isOnline ?? false;
  }
} 
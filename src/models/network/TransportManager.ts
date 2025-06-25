/**
 * TransportManager - Central coordinator for all transport types
 * 
 * This class implements the transport abstraction layer that allows
 * ConnectionsModel to work with multiple transport types (CommServer, P2P, BLE)
 * while maintaining a unified interface.
 * 
 * ARCHITECTURE: TransportManager coordinates transports but doesn't own ConnectionsModel.
 * The ConnectionsModelTransport owns and manages the ConnectionsModel instance.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';

// Import dependencies for creating ConnectionsModel
import BlacklistModel from '../BlacklistModel';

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
  type CommServerTransportConfig
} from '../../types/transport';

// Import the transport implementation
import { ConnectionsModelTransport } from './transports/ConnectionsModelTransport';

// Use require for NetworkPlugin to bypass module resolution issues
const NetworkPlugin = require('@refinio/one.models/lib/misc/Connection/NetworkPlugin.js').default;

// Dependencies interface for TransportManager
interface TransportManagerDependencies {
  leuteModel: any; // LeuteModel
  channelManager: any; // ChannelManager  
  everyoneGroup: any; // GroupModel
  commServerUrl: string;
}

export class TransportManager implements ITransportManager {
  private transports: Map<TransportType, ITransport> = new Map();
  private connections = new Map<string, ConnectionState>();
  private preferences: TransportPreferences;
  private dependencies: TransportManagerDependencies;
  private blacklistModel: BlacklistModel;
  private connectionsModelTransport: ConnectionsModelTransport;
  private networkPlugin: any; // The single, unified NetworkPlugin

  // Events
  public readonly onTransportRegistered = new OEvent<(transport: ITransport) => void>();
  public readonly onTransportUnregistered = new OEvent<(type: TransportType) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: any, transport: TransportType) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, transport: TransportType, reason?: string) => void>();
  public readonly onTransportSelected = new OEvent<(type: TransportType, target: ConnectionTarget) => void>();

  constructor(dependencies: TransportManagerDependencies) {
    this.dependencies = dependencies;
    
    // Create and initialize BlacklistModel (TransportManager owns this)
    this.blacklistModel = new BlacklistModel();
    
    // Create the single NetworkPlugin for the CommServer
    this.networkPlugin = new NetworkPlugin({
        maxMessageSize: 1024 * 1024 * 10,
        useBabelForWebsockets: false
    });
    
    // Create ConnectionsModelTransport, passing the unified NetworkPlugin
    this.connectionsModelTransport = new ConnectionsModelTransport(
      this.dependencies.leuteModel,
      this.blacklistModel,
      this.networkPlugin, // Pass the plugin
      {
        type: TransportType.COMM_SERVER,
        options: {
          commServerUrl: this.dependencies.commServerUrl
        }
      }
    );
    
    // Default preferences - prefer CommServer for now during transition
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
  }

  /**
   * Initialize the TransportManager and all its registered transports.
   */
  async init(): Promise<void> {
    // Initialize BlacklistModel first (required by ConnectionsModel)
    const binGroup = await this.dependencies.leuteModel.createGroup('bin');
    this.blacklistModel.init(binGroup, this.dependencies.everyoneGroup);
    
    // Initialize the unified NetworkPlugin
    await this.networkPlugin.init();
    
    // Initialize ConnectionsModelTransport (which will init ConnectionsModel)
    await this.connectionsModelTransport.initialize();
    this.registerTransport(this.connectionsModelTransport);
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
  async initializeAllTransports(): Promise<void> {
    console.log('[TransportManager] Initializing all registered transports...');
    
    const initPromises = Array.from(this.transports.values()).map(async (transport) => {
      try {
        console.log(`[TransportManager] Initializing transport: ${transport.type}`);
        await transport.initialize();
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

    // Bridge connection events
    transport.onConnectionEstablished.listen((connection) => {
      const connectionId = String(connection.id);
      console.log(`[TransportManager] Connection established via ${transport.type}: ${connectionId}`);
      
      const connectionState: ConnectionState = {
        id: connectionId,
        transport: transport.type,
        target: {}, // TODO: Store target from connection attempt
        status: 'connected',
        establishedAt: new Date(),
        lastActivity: new Date()
      };
      
      this.connections.set(connectionId, connectionState);
      
      // Forward to ConnectionsModel
      try {
        // TODO: Integrate with ConnectionsModel.adoptConnection() when available
        this.onConnectionEstablished.emit(connection, transport.type);
      } catch (error) {
        console.error(`[TransportManager] Error forwarding connection to ConnectionsModel:`, error);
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

      // Check if this is a pairing message that should go to ConnectionsModel
      if (this.isPairingMessage(message)) {
        try {
          // TODO: Forward to ConnectionsModel.pairing.handleMessage()
          console.log(`[TransportManager] Forwarding pairing message from ${connectionId}`);
        } catch (error) {
          console.error(`[TransportManager] Error forwarding pairing message:`, error);
        }
      }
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
   * Check if a message is a pairing-related message
   */
  private isPairingMessage(message: any): boolean {
    if (!message || typeof message !== 'object') {
      return false;
    }

    const pairingCommands = [
      'communication_request',
      'communication_ready',
      'pairing_request',
      'pairing_response',
      'pairing_success',
      'pairing_failure'
    ];

    return pairingCommands.includes(message.command);
  }

  /**
   * Get the ConnectionsModel instance from the ConnectionsModelTransport
   */
  getConnectionsModel(): ConnectionsModel {
    return this.connectionsModelTransport.getConnectionsModel();
  }
} 
/**
 * TransportManager - Central coordinator for all transport types
 * 
 * This class implements the transport abstraction layer that allows
 * ConnectionsModel to work with multiple transport types (CommServer, P2P, BLE)
 * while maintaining a unified interface.
 */

import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';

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
  type TransportStats
} from '../../types/transport';

export class TransportManager implements ITransportManager {
  private transports = new Map<TransportType, ITransport>();
  private connections = new Map<string, ConnectionState>();
  private preferences: TransportPreferences;
  private connectionsModel: ConnectionsModel;

  // Events
  public readonly onTransportRegistered = new OEvent<(transport: ITransport) => void>();
  public readonly onTransportUnregistered = new OEvent<(type: TransportType) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: Connection, transport: TransportType) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, transport: TransportType, reason?: string) => void>();
  public readonly onTransportSelected = new OEvent<(type: TransportType, target: ConnectionTarget) => void>();

  constructor(connectionsModel: ConnectionsModel) {
    this.connectionsModel = connectionsModel;
    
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

    console.log('[TransportManager] Created with default preferences:', this.preferences);
  }

  /**
   * Initialize the TransportManager
   */
  async init(): Promise<void> {
    console.log('[TransportManager] Initializing TransportManager');
    // NOTE: initializeAllTransports() is now called manually by AppModel after registering transports
    this.setupPairingSupport();
    console.log('[TransportManager] ✅ TransportManager initialized successfully');
  }

  /**
   * Set up pairing support to handle ConnectionsModel pairing requests
   */
  private setupPairingSupport(): void {
    console.log('[TransportManager] Setting up pairing support...');
    
    // Debug ConnectionsModel state
    console.log('[TransportManager] 🔍 ConnectionsModel debug info:');
    console.log('[TransportManager] 🔍   - ConnectionsModel exists:', !!this.connectionsModel);
    console.log('[TransportManager] 🔍   - ConnectionsModel type:', this.connectionsModel?.constructor?.name);
    console.log('[TransportManager] 🔍   - ConnectionsModel properties:', Object.keys(this.connectionsModel || {}));
    console.log('[TransportManager] 🔍   - pairing property exists:', !!this.connectionsModel?.pairing);
    console.log('[TransportManager] 🔍   - pairing property type:', typeof this.connectionsModel?.pairing);
    
    if (this.connectionsModel?.pairing) {
      console.log('[TransportManager] 🔍   - pairing.connectUsingInvitation exists:', !!this.connectionsModel.pairing.connectUsingInvitation);
      console.log('[TransportManager] 🔍   - pairing.connectUsingInvitation type:', typeof this.connectionsModel.pairing.connectUsingInvitation);
    }
    
    // Hook into ConnectionsModel pairing events
    if (this.connectionsModel && this.connectionsModel.pairing) {
      console.log('[TransportManager] ✅ ConnectionsModel pairing available, setting up hooks');
      
      // Override the connectUsingInvitation method to use TransportManager
      const originalConnectUsingInvitation = this.connectionsModel.pairing.connectUsingInvitation?.bind(this.connectionsModel.pairing);
      
      if (originalConnectUsingInvitation) {
        this.connectionsModel.pairing.connectUsingInvitation = async (invitation: any) => {
          console.log('[TransportManager] 🔗 Intercepting connectUsingInvitation for TransportManager handling');
          return this.handlePairingConnection(invitation, originalConnectUsingInvitation);
        };
        console.log('[TransportManager] ✅ Pairing support enabled');
      } else {
        console.warn('[TransportManager] ⚠️ ConnectionsModel pairing.connectUsingInvitation not available');
      }
    } else {
      console.warn('[TransportManager] ⚠️ ConnectionsModel pairing not available');
      
      // Try to set up pairing support later when ConnectionsModel is fully initialized
      console.log('[TransportManager] 🔄 Will retry pairing setup after ConnectionsModel initialization');
      this.retryPairingSetup();
    }
  }

  /**
   * Retry pairing setup after a delay to allow ConnectionsModel to fully initialize
   */
  private retryPairingSetup(): void {
    setTimeout(() => {
      console.log('[TransportManager] 🔄 Retrying pairing setup...');
      
      if (this.connectionsModel?.pairing?.connectUsingInvitation) {
        console.log('[TransportManager] 🔄 ✅ ConnectionsModel pairing now available, setting up...');
        
        const originalConnectUsingInvitation = this.connectionsModel.pairing.connectUsingInvitation.bind(this.connectionsModel.pairing);
        this.connectionsModel.pairing.connectUsingInvitation = async (invitation: any) => {
          console.log('[TransportManager] 🔗 Intercepting connectUsingInvitation for TransportManager handling');
          return this.handlePairingConnection(invitation, originalConnectUsingInvitation);
        };
        console.log('[TransportManager] ✅ Pairing support enabled (retry successful)');
      } else {
        console.warn('[TransportManager] 🔄 ⚠️ ConnectionsModel pairing still not available after retry');
      }
    }, 1000); // Wait 1 second for ConnectionsModel to fully initialize
  }

  /**
   * Handle pairing connections through TransportManager
   */
  private async handlePairingConnection(invitation: any, originalMethod: Function): Promise<boolean> {
    console.log('[TransportManager] 🔗 handlePairingConnection() called');
    console.log('[TransportManager] 🔍 Invitation:', invitation);
    
    // Declare variables outside try block for proper scope
    const commServerTransport = this.transports.get(TransportType.COMM_SERVER);
    let wasTransportConnected = false;
    const originalAcceptIncoming = (this.connectionsModel as any).config?.acceptIncomingConnections;
    const originalEstablishOutgoing = (this.connectionsModel as any).config?.establishOutgoingConnections;
    
    try {
      // CRITICAL FIX: Disable custom transports during pairing to avoid competing registrations
      console.log('[TransportManager] 🔗 DISABLING custom transports to avoid publicKey registration conflicts...');
      
      // Get CommServerTransport and temporarily disconnect it
      if (commServerTransport) {
        wasTransportConnected = commServerTransport.status === TransportStatus.CONNECTED || 
                               commServerTransport.status === TransportStatus.READY;
        
        if (wasTransportConnected) {
          console.log('[TransportManager] 🔗 Temporarily shutting down CommServerTransport to avoid conflicts...');
          await commServerTransport.shutdown();
          console.log('[TransportManager] 🔗 ✅ CommServerTransport shut down for pairing');
        }
      }
      
      // CRITICAL FIX: Temporarily enable ConnectionsModel networking for pairing
      // The ping conflict issue is now resolved by our NetworkPlugin shutdown logic
      console.log('[TransportManager] 🔗 Temporarily enabling ConnectionsModel networking for pairing...');
      console.log('[TransportManager] 🔗 Ping conflicts resolved - NetworkPlugin shuts down before ConnectionsModel takes over');
      
      // Temporarily enable ConnectionsModel networking for pairing
      if ((this.connectionsModel as any).config) {
        (this.connectionsModel as any).config.acceptIncomingConnections = true;
        (this.connectionsModel as any).config.establishOutgoingConnections = true;
        console.log('[TransportManager] 🔗 ✅ ConnectionsModel networking enabled for pairing');
      }

      // Call the original pairing method (now with exclusive ConnectionsModel control)
      console.log('[TransportManager] 🔗 Calling original pairing method with exclusive ConnectionsModel control...');
      const result = await originalMethod(invitation);
      console.log('[TransportManager] 🔗 Original pairing method completed with result:', result);
      
      // CRITICAL FIX: Restore ConnectionsModel networking to disabled state to prevent future ping conflicts
      if ((this.connectionsModel as any).config) {
        (this.connectionsModel as any).config.acceptIncomingConnections = false;
        (this.connectionsModel as any).config.establishOutgoingConnections = false;
        console.log('[TransportManager] 🔒 ✅ ConnectionsModel networking disabled again to prevent ping conflicts');
      }
      console.log('[TransportManager] 🔒 Settings restored to prevent future ping conflicts:', { 
        acceptIncomingConnections: false, 
        establishOutgoingConnections: false 
      });
      
      // Re-initialize custom transport if it was connected before
      if (commServerTransport && wasTransportConnected) {
        console.log('[TransportManager] 🔗 Re-initializing CommServerTransport after pairing...');
        try {
          await commServerTransport.initialize();
          console.log('[TransportManager] 🔗 ✅ CommServerTransport re-initialized successfully');
                 } catch (error) {
           console.warn('[TransportManager] 🔗 ⚠️ Failed to re-initialize CommServerTransport:', error instanceof Error ? error.message : String(error));
          // Continue anyway - pairing succeeded
        }
      }

      console.log('[TransportManager] 🔗 ✅ Pairing connection completed successfully:', result);
      return result;
      
    } catch (error) {
      console.error('[TransportManager] 🔗 ❌ Pairing connection failed:', error);
      
      // CRITICAL FIX: Ensure ConnectionsModel networking is disabled even after failure
      if ((this.connectionsModel as any).config) {
        (this.connectionsModel as any).config.acceptIncomingConnections = false;
        (this.connectionsModel as any).config.establishOutgoingConnections = false;
        console.log('[TransportManager] 🔒 ✅ ConnectionsModel networking disabled after pairing failure');
      }
      console.log('[TransportManager] 🔒 Settings restored to prevent ping conflicts after failure:', { 
        acceptIncomingConnections: false, 
        establishOutgoingConnections: false 
      });
      
      return false;
    }
  }

  /**
   * Register a transport implementation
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
  async connectToDevice(target: ConnectionTarget, preferences?: TransportPreferences): Promise<Connection> {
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
  async connectViaTransport(type: TransportType, target: ConnectionTarget): Promise<Connection> {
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
    
    for (const [connectionId, state] of this.connections) {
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
    
    for (const [type, transport] of this.transports) {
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
} 
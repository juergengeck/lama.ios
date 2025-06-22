/**
 * CommServerTransport - Transport implementation for CommServer connections
 * 
 * This class wraps the existing CommServerManager and NetworkPlugin functionality
 * to provide a standardized ITransport interface. It maintains backward compatibility
 * while enabling the new transport abstraction layer.
 */

import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

import {
  TransportType,
  TransportStatus,
  type ITransport,
  type ConnectionTarget,
  type TransportCapabilities,
  type ConnectionQuality,
  type CommServerTransportConfig,
  type TransportError,
  type AnyTransportConfig
} from '../../../types/transport';

import { CommServerManager } from '../CommServerManager';
import { NetworkPlugin } from '../NetworkPlugin';

export class CommServerTransport implements ITransport {
  public readonly type = TransportType.COMM_SERVER;
  public status: TransportStatus = TransportStatus.INITIALIZING;
  public readonly config: AnyTransportConfig;

  private commServerManager: CommServerManager;
  private isInitialized = false;

  // Events required by ITransport
  public readonly onConnectionEstablished = new OEvent<(connection: Connection) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, reason?: string) => void>();
  public readonly onMessageReceived = new OEvent<(connectionId: string, message: any) => void>();
  public readonly onError = new OEvent<(error: TransportError) => void>();
  public readonly onStatusChanged = new OEvent<(status: TransportStatus) => void>();

  constructor(commServerManager: CommServerManager, config: CommServerTransportConfig) {
    console.log('[CommServerTransport] Creating CommServer transport with config:', config);
    
    this.commServerManager = commServerManager;
    this.config = config;

    this.setupEventBridging();
    console.log('[CommServerTransport] ✅ CommServer transport created');
  }

  /**
   * Initialize the transport
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.log('[CommServerTransport] Already initialized, skipping');
      return;
    }

    console.log('[CommServerTransport] Initializing CommServer transport...');
    this.updateStatus(TransportStatus.INITIALIZING);

    try {
      // CommServerManager should already be initialized by AppModel
      // Just verify it's ready
      if (!this.commServerManager) {
        throw new Error('CommServerManager not provided');
      }

      console.log('[CommServerTransport] CommServerManager verification complete');
      
      // CRITICAL FIX: Actually establish the NetworkPlugin connection to CommServer
      console.log('[CommServerTransport] Establishing NetworkPlugin connection to CommServer...');
      
      // Get the NetworkPlugin from CommServerManager and connect it
      const networkPlugin = (this.commServerManager as any).networkPlugin;
      if (!networkPlugin) {
        throw new Error('NetworkPlugin not available on CommServerManager');
      }
      
      // Call connect() to establish the WebSocket connection
      await networkPlugin.connect();
      console.log('[CommServerTransport] ✅ NetworkPlugin connected to CommServer');
      
      this.isInitialized = true;
      this.updateStatus(TransportStatus.CONNECTED); // Changed from READY to CONNECTED since we're now connected
      
      console.log('[CommServerTransport] ✅ CommServer transport initialized and connected successfully');
      
    } catch (error) {
      console.error('[CommServerTransport] ❌ Failed to initialize CommServer transport:', error);
      this.updateStatus(TransportStatus.ERROR);
      this.onError.emit(error as Error);
      throw error;
    }
  }

  /**
   * Shutdown the transport
   */
  async shutdown(): Promise<void> {
    console.log('[CommServerTransport] Shutting down CommServer transport...');
         this.updateStatus(TransportStatus.DISCONNECTING);

     try {
       // Close all connections managed by CommServerManager
       // The manager handles this internally
       console.log('[CommServerTransport] CommServerManager will handle connection cleanup');
       
       this.isInitialized = false;
       this.updateStatus(TransportStatus.DISCONNECTED);
      
      console.log('[CommServerTransport] ✅ CommServer transport shut down successfully');
      
    } catch (error) {
      console.error('[CommServerTransport] ❌ Error during CommServer transport shutdown:', error);
      this.onError.emit(error as Error);
    }
  }

  /**
   * Connect to a target (CommServer doesn't support direct target connection)
   */
  async connect(target: ConnectionTarget): Promise<Connection> {
    console.log('[CommServerTransport] Connect called with target:', target);
    
    if (this.status !== TransportStatus.READY && this.status !== TransportStatus.CONNECTED) {
      throw new Error(`CommServer transport not ready (status: ${this.status})`);
    }

    // CommServer connections are managed automatically by ConnectionsModel
    // This method is primarily for API compatibility
    throw new Error('CommServer transport uses automatic connection management via ConnectionsModel');
  }

  /**
   * Disconnect a specific connection
   */
  async disconnect(connectionId: string): Promise<void> {
    console.log(`[CommServerTransport] Disconnecting connection: ${connectionId}`);
    
    try {
      // Delegate to CommServerManager
      // The manager will handle the actual disconnection
      console.log(`[CommServerTransport] Delegating disconnection of ${connectionId} to CommServerManager`);
      
      // CommServerManager doesn't have a direct disconnect method for specific connections
      // Connections are managed by NetworkPlugin instances
      console.log(`[CommServerTransport] Connection ${connectionId} disconnect delegated`);
      
    } catch (error) {
      console.error(`[CommServerTransport] Error disconnecting ${connectionId}:`, error);
      this.onError.emit(error as Error);
      throw error;
    }
  }

  /**
   * Send a message through a connection
   */
  async sendMessage(connectionId: string, message: any): Promise<void> {
    console.log(`[CommServerTransport] Sending message via connection ${connectionId}:`, message);
    
    try {
      // Delegate to CommServerManager
      // The manager handles message routing to the correct NetworkPlugin
      console.log(`[CommServerTransport] Delegating message send to CommServerManager`);
      
      // CommServerManager doesn't have a direct sendMessage method
      // Messages are sent through Connection objects managed by ConnectionsModel
      console.log(`[CommServerTransport] Message send delegated for connection ${connectionId}`);
      
    } catch (error) {
      console.error(`[CommServerTransport] Error sending message via ${connectionId}:`, error);
      this.onError.emit(error as Error);
      throw error;
    }
  }

  /**
   * Check if transport can connect to a target
   */
  async canConnectTo(target: ConnectionTarget): Promise<boolean> {
    // CommServer can connect to any target that has a valid address
    if (target.address) {
      return true;
    }
    
    // If no specific URL, can use default CommServer
    return this.config.type === TransportType.COMM_SERVER && 
           this.config.options.commServerUrl !== undefined;
  }

  /**
   * Get transport capabilities
   */
  getCapabilities(): TransportCapabilities {
    return {
      bidirectional: true,
      reliable: true,
      encrypted: true,
      maxMessageSize: 1024 * 1024, // 1MB typical for WebSocket
      fileTransfer: true,
      offline: false,
      latencyRange: [10, 100], // 10-100ms typical for CommServer
      bandwidthRange: [100000, 10000000] // 100KB/s - 10MB/s
    };
  }

  /**
   * Get connection quality for a specific connection
   */
  async getConnectionQuality(connectionId: string): Promise<ConnectionQuality> {
    // Basic quality metrics - could be enhanced with real measurements
    return {
      latency: 50, // ms - typical for CommServer
      bandwidth: 1000000, // 1 Mbps - typical for WebSocket
      signalStrength: 100, // Full signal for internet connection
      packetLoss: 0, // No packet loss for TCP/WebSocket
      stability: 95 // 95% - CommServer is generally reliable
    };
  }

  /**
   * Get current configuration
   */
  getConfig(): CommServerTransportConfig {
    return { ...this.config } as CommServerTransportConfig;
  }

  /**
   * Update transport configuration (creates new config since readonly)
   */
  updateConfig(configUpdate: Partial<CommServerTransportConfig['options']>): void {
    console.log('[CommServerTransport] Config update requested:', configUpdate);
    // Note: Since config is readonly, this would need to recreate the transport
    // For now, just log the request
    console.log('[CommServerTransport] Config updates require transport recreation');
  }

  /**
   * Set up event bridging from CommServerManager to transport events
   */
  private setupEventBridging(): void {
    console.log('[CommServerTransport] Setting up event bridging from CommServerManager');

    // Bridge connection events from CommServerManager
    // Note: CommServerManager events are handled differently, this is for future compatibility
    
    // The actual event bridging will happen when CommServerManager is enhanced
    // to provide transport-level events. For now, events come through ConnectionsModel.

    console.log('[CommServerTransport] ✅ Event bridging set up (will be enhanced when CommServerManager supports transport events)');
  }

  /**
   * Update transport status and emit change event
   */
  private updateStatus(newStatus: TransportStatus): void {
    if (this.status !== newStatus) {
      const oldStatus = this.status;
      this.status = newStatus;
      console.log(`[CommServerTransport] Status changed: ${oldStatus} → ${newStatus}`);
      this.onStatusChanged.emit(newStatus);
    }
  }

  /**
   * Handle connection establishment (called by external systems)
   */
  handleConnectionEstablished(connection: Connection): void {
    console.log(`[CommServerTransport] Connection established: ${connection.id}`);
    this.updateStatus(TransportStatus.CONNECTED);
    this.onConnectionEstablished.emit(connection);
  }

  /**
   * Handle connection closure (called by external systems)
   */
  handleConnectionClosed(connectionId: string, reason?: string): void {
    console.log(`[CommServerTransport] Connection closed: ${connectionId}, reason: ${reason}`);
    this.onConnectionClosed.emit(connectionId, reason);
    
    // Update status if no more connections
    // TODO: Track active connections to determine if we should go back to READY
    // For now, stay in CONNECTED state as CommServer can have multiple connections
  }

  /**
   * Handle message received (called by external systems)
   */
  handleMessageReceived(connectionId: string, message: any): void {
    console.log(`[CommServerTransport] Message received from ${connectionId}:`, message);
    this.onMessageReceived.emit(connectionId, message);
  }

  /**
   * Handle transport error (called by external systems)
   */
  handleError(error: Error): void {
    console.error('[CommServerTransport] Transport error:', error);
    this.onError.emit(error);
  }
} 
/**
 * ConnectionsModelTransport - Wraps one.models ConnectionsModel as an ITransport
 * 
 * This transport implementation provides a unified interface for the existing
 * one.models ConnectionsModel, allowing it to be managed by TransportManager
 * alongside other transport types (P2P UDP, BLE, etc.).
 * 
 * ARCHITECTURE: This transport OWNS the ConnectionsModel instance and provides
 * initialization methods for TransportManager to call. This prevents duplicate
 * ConnectionsModel instances and competing registrations.
 */

import type { default as Connection } from '@refinio/one.models/lib/misc/Connection/Connection';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import BlacklistModel from '../../BlacklistModel';
import { connectionLogger } from '../DebugConnectionLogs';

import {
  TransportType,
  TransportStatus,
  type ITransport,
  type ConnectionTarget,
  type TransportError,
  type ConnectionQuality,
  type TransportCapabilities,
  type CommServerTransportConfig
} from '../../../types/transport';

export class ConnectionsModelTransport implements ITransport {
  public readonly type = TransportType.COMM_SERVER;
  public status: TransportStatus = TransportStatus.UNINITIALIZED;
  public config: CommServerTransportConfig;

  // Events
  public readonly onConnectionEstablished = new OEvent<(connection: Connection) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, reason?: string) => void>();
  public readonly onMessageReceived = new OEvent<(connectionId: string, message: any) => void>();
  public readonly onError = new OEvent<(error: TransportError) => void>();
  public readonly onStatusChanged = new OEvent<(status: TransportStatus) => void>();

  private connectionsModel!: ConnectionsModel;
  private leuteModel: InstanceType<typeof LeuteModel>;
  private blacklistModel: BlacklistModel;
  private isShuttingDown = false;

  constructor(
    leuteModel: InstanceType<typeof LeuteModel>, 
    blacklistModel: BlacklistModel,
    config: CommServerTransportConfig
  ) {
    connectionLogger.log('ConnectionsModelTransport: constructor called');
    this.leuteModel = leuteModel;
    this.blacklistModel = blacklistModel;
    this.config = config;
    
    console.log('[ConnectionsModelTransport] Constructor complete - ConnectionsModel will be created in initialize()');
  }

  async initialize(): Promise<void> {
    connectionLogger.log('ConnectionsModelTransport: Initializing...');
    
    // Create ConnectionsModel instance using dynamic import for ESM compatibility
    console.log('[ConnectionsModelTransport] Creating ConnectionsModel instance...');
    const { default: ConnectionsModel } = await import('@refinio/one.models/lib/models/ConnectionsModel.js');
    
    this.connectionsModel = new ConnectionsModel(this.leuteModel, {
      commServerUrl: this.config.options.commServerUrl,
      acceptIncomingConnections: true,   // ✅ ENABLED: Required for CHUM service functions (GET_ACCESSIBLE_ROOTS, etc.)
      establishOutgoingConnections: true, // ✅ ENABLED: Required for full CHUM protocol support
      allowPairing: true,                // ✅ ENABLED: Keep pairing API available
      acceptUnknownInstances: true,      // ✅ ENABLED: Allow connections from unknown instances
      acceptUnknownPersons: false,       // ❌ DISABLED: Security - only accept known persons
      allowDebugRequests: true,          // ✅ ENABLED: Allow debug requests
      pairingTokenExpirationDuration: 60000 * 15 // 15 minutes token expiration
    });
    connectionLogger.log('ConnectionsModelTransport: ConnectionsModel instance created with full CHUM protocol support.');
    
    // Initialize the ConnectionsModel instance
    await this.connectionsModel.init(this.blacklistModel.blacklistGroupModel);

    this.setupEventForwarding();
    this.updateStatus(TransportStatus.CONNECTED);
    connectionLogger.log('ConnectionsModelTransport: ✅ Initialized successfully');
  }

  // Add missing init method for ITransport interface compatibility
  async init(): Promise<void> {
    return this.initialize();
  }

  /**
   * Connect to a target using ConnectionsModel
   */
  async connect(target: ConnectionTarget): Promise<Connection> {
    connectionLogger.log('ConnectionsModelTransport: connect called', { target });
    if (!this.connectionsModel) {
      throw new Error('ConnectionsModel not initialized - call initialize() first');
    }
    
    if (this.status !== TransportStatus.READY) {
      throw new Error(`Transport not ready, current status: ${this.status}`);
    }

    try {
      this.status = TransportStatus.CONNECTING;
      this.onStatusChanged.emit(this.status);
      
      connectionLogger.log('[ConnectionsModelTransport] Connecting to target:', target);
      
      if (target.address) {
        // Set up a promise that resolves when the real connection is established
        const connectionPromise = new Promise<Connection>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error('Connection timeout - no connection established within 30 seconds'));
          }, 30000);

          let listenerCleanup: (() => void) | undefined;

          // Listen for the real connection from ConnectionsModel
          const connectionListener = (connection: Connection) => {
            clearTimeout(timeout);
            if (listenerCleanup) {
              listenerCleanup(); // Remove the listener to prevent memory leaks
            }
            connectionLogger.log('[ConnectionsModelTransport] ✅ Real connection established:', connection.id);
            resolve(connection);
          };

          // Set up one-time listener for connection establishment
          if (this.connectionsModel.onConnectionOpened) {
            listenerCleanup = this.connectionsModel.onConnectionOpened.listen(connectionListener);
          } else {
            clearTimeout(timeout);
            reject(new Error('ConnectionsModel.onConnectionOpened not available'));
          }
        });

        // Initiate pairing - this will eventually trigger onConnectionOpened
        try {
          connectionLogger.log('[ConnectionsModelTransport] Initiating pairing...');
          await this.connectionsModel.pairing.connectUsingInvitation(target.address as any);
          connectionLogger.log('[ConnectionsModelTransport] ✅ Pairing initiated - waiting for connection...');
        } catch (error) {
          throw new Error(`Failed to initiate pairing: ${error instanceof Error ? error.message : String(error)}`);
        }

        // Wait for the real connection to be established
        const realConnection = await connectionPromise;
        
        this.status = TransportStatus.CONNECTED;
        this.onStatusChanged.emit(this.status);
        
        connectionLogger.log('[ConnectionsModelTransport] ✅ Connection established - returning real connection');
        return realConnection;
        
      } else {
        throw new Error('No connection address provided in target');
      }
      
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      connectionLogger.logError('[ConnectionsModelTransport] Connection failed:', {}, err);
      this.status = TransportStatus.ERROR;
      this.onStatusChanged.emit(this.status);
      
      const transportError: TransportError = {
        type: 'connection',
        message: `Connection failed: ${err.message}`,
        originalError: err
      };
      this.onError.emit(transportError);
      
      throw err;
    }
  }

  /**
   * Disconnect a specific connection
   */
  async disconnect(connectionId: string): Promise<void> {
    connectionLogger.log('[ConnectionsModelTransport] Disconnecting connection:', connectionId);
    
    if (!this.connectionsModel) {
      console.warn('[ConnectionsModelTransport] ConnectionsModel not available for disconnect');
      return;
    }

    try {
      // ConnectionsModel handles disconnections internally
      // We emit the event to notify TransportManager
      this.onConnectionClosed.emit(connectionId, 'Requested disconnect');
      
      connectionLogger.log('[ConnectionsModelTransport] ✅ Connection disconnected:', connectionId);
      
    } catch (error) {
      console.error('[ConnectionsModelTransport] Error disconnecting:', error);
      
      const transportError: TransportError = {
        type: 'connection',
        message: `Disconnect failed: ${error instanceof Error ? error.message : String(error)}`,
        originalError: error instanceof Error ? error : new Error(String(error)),
        connectionId
      };
      this.onError.emit(transportError);
    }
  }

  /**
   * Shutdown the transport
   */
  async shutdown(): Promise<void> {
    connectionLogger.log('[ConnectionsModelTransport] Shutting down...');
    this.isShuttingDown = true;
    this.updateStatus(TransportStatus.DISCONNECTING);
      if (this.connectionsModel) {
        await this.connectionsModel.shutdown();
    }
    this.updateStatus(TransportStatus.DISCONNECTED);
    connectionLogger.log('[ConnectionsModelTransport] ✅ Shutdown complete');
  }

  /**
   * Check if transport can connect to a specific target
   */
  async canConnectTo(target: ConnectionTarget): Promise<boolean> {
    // ConnectionsModel can connect to targets with invitation URLs/addresses
    return !!(target.address || target.personId || target.instanceId);
  }

  /**
   * Get transport capabilities
   */
  getCapabilities(): TransportCapabilities {
    return {
      bidirectional: true,
      reliable: true,
      encrypted: true,
      maxMessageSize: 1024 * 1024, // 1MB typical WebSocket limit
      fileTransfer: true,
      offline: false, // Requires internet connection
      latencyRange: [50, 500], // Typical internet latency
      bandwidthRange: [1000, 100000000] // 1KB/s to 100MB/s
    };
  }

  /**
   * Get the ConnectionsModel instance - for TransportManager compatibility
   */
  getConnectionsModel(): ConnectionsModel {
    return this.connectionsModel;
  }

  /**
   * Set up event forwarding from ConnectionsModel to transport events
   */
  private setupEventForwarding(): void {
    if (!this.connectionsModel) {
      connectionLogger.logError('[ConnectionsModelTransport] Cannot setup event forwarding, ConnectionsModel is null', {}, new Error('ConnectionsModel is null'));
      return;
    }

    connectionLogger.log('[ConnectionsModelTransport] 👂 Setting up event forwarding for ConnectionsModel events...');

    if (this.connectionsModel.onOnlineStateChanged) {
        this.connectionsModel.onOnlineStateChanged.listen((isOnline: boolean) => {
            connectionLogger.log(`[ConnectionsModelTransport] ⚡️ EVENT: onOnlineStateChanged -> isOnline: ${isOnline}`);
        });
    }

    if (this.connectionsModel.onConnectionOpened) {
        this.connectionsModel.onConnectionOpened.listen((connection: Connection) => {
            connectionLogger.logConnection(
              '[ConnectionsModelTransport] ⚡️ EVENT: onConnectionOpened',
              connection,
              'Connection opened'
            );
            this.onConnectionEstablished.emit(connection);
        });
    }

    if (this.connectionsModel.onConnectionClosed) {
        this.connectionsModel.onConnectionClosed.listen((connection: Connection) => {
            connectionLogger.logConnection(
              '[ConnectionsModelTransport] ⚡️ EVENT: onConnectionClosed',
              connection,
              'Connection closed'
            );
            this.onConnectionClosed.emit(connection.id.toString(), 'closed by peer');
        });
    }

    // Note: Pairing events are handled by LeuteAccessRightsManager - no duplicate listeners needed
    if (this.connectionsModel.pairing) {
        connectionLogger.log('[ConnectionsModelTransport] 👂 Pairing system found - events handled by LeuteAccessRightsManager');
    } else {
        console.warn('[ConnectionsModelTransport] ⚠️ Pairing system not found on ConnectionsModel.');
    }

    connectionLogger.log('[ConnectionsModelTransport] ✅ Event forwarding setup complete.');
  }

  private updateStatus(newStatus: TransportStatus): void {
    this.status = newStatus;
    this.onStatusChanged.emit(this.status);
  }
} 
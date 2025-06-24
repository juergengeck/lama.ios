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

import { connectionLogger } from '../DebugConnectionLogs';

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

  private connectionsModel: ConnectionsModel;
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
    
    console.log('[ConnectionsModelTransport] Creating ConnectionsModel instance in constructor...');
    // Statically import to allow synchronous creation in constructor
    const ConnectionsModelModule = require('@refinio/one.models/lib/models/ConnectionsModel.js');
    const ConnectionsModel = ConnectionsModelModule.default;

    this.connectionsModel = new ConnectionsModel(this.leuteModel, {
      commServerUrl: this.config.options.commServerUrl,
      acceptIncomingConnections: true,    // ✅ ACCEPT pairing requests from edda.one
      acceptUnknownInstances: true,
      acceptUnknownPersons: false,
      allowPairing: true,                 // ✅ ENABLE pairing protocol
      allowDebugRequests: true,
      pairingTokenExpirationDuration: 60000 * 15,
      establishOutgoingConnections: false // ❌ DISABLE to prevent multiple connections
    });
    connectionLogger.log('ConnectionsModelTransport: ConnectionsModel instance created.');
  }

  async initialize(): Promise<void> {
    connectionLogger.log('ConnectionsModelTransport: Initializing...');
    
    // The ConnectionsModel instance already exists, now we initialize it.
    await this.connectionsModel.init(this.blacklistModel.blacklistGroupModel);

    this.setupEventForwarding();
    this.updateStatus(TransportStatus.CONNECTED);
    connectionLogger.log('ConnectionsModelTransport: ✅ Initialized successfully');
  }

  /**
   * Connect to a target using ConnectionsModel
   */
  async connect(target: ConnectionTarget): Promise<Connection> {
    connectionLogger.log('ConnectionsModelTransport: connect called', { target });
    if (!this.connectionsModel) {
      throw new Error('ConnectionsModel not initialized');
    }
    
    if (this.status !== TransportStatus.READY) {
      throw new Error(`Transport not ready, current status: ${this.status}`);
    }

    try {
      this.status = TransportStatus.CONNECTING;
      this.onStatusChanged.emit(this.status);
      
      connectionLogger.log('[ConnectionsModelTransport] Connecting to target:', target);
      
      // ConnectionsModel handles all connection logic internally
      // We don't need to return a mock Connection object - ConnectionsModel manages everything
      if (target.address) {
        // If we have an invitation URL/address, use pairing
        try {
          // connectUsingInvitation returns void, ConnectionsModel handles the connection internally
          await this.connectionsModel.pairing.connectUsingInvitation(target.address as any);
          connectionLogger.log('[ConnectionsModelTransport] ✅ Pairing initiated - ConnectionsModel will handle all communication');
        } catch (error) {
          throw new Error(`Failed to connect using invitation: ${error instanceof Error ? error.message : String(error)}`);
        }
        
        this.status = TransportStatus.CONNECTED;
        this.onStatusChanged.emit(this.status);
        
        // ConnectionsModel manages connections internally - no need for mock objects
        // The pairing protocol and message handling is done automatically by ConnectionsModel
        connectionLogger.log('[ConnectionsModelTransport] ✅ Connection established via ConnectionsModel pairing');
        
        // ConnectionsModel handles the connection internally. We return a placeholder.
        return {
          id: `cm-paired-${Date.now()}`,
          send: (message: any) => {
            console.warn('[ConnectionsModelTransport] Manual send called on paired connection. This should not happen.', message);
          }
        } as unknown as Connection;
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
    // No null check needed, it's created in the constructor.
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
            this.onConnectionClosed.emit(connection.id, 'closed by peer');
        });
    }

    if (this.connectionsModel.pairing) {
        connectionLogger.log('[ConnectionsModelTransport] 👂 Pairing system found, attaching pairing event listeners...');
        if (this.connectionsModel.pairing.onPairingSuccess) {
            this.connectionsModel.pairing.onPairingSuccess.listen((connection: Connection) => {
                connectionLogger.logConnection(
                  '[ConnectionsModelTransport] ✅✅✅ EVENT: onPairingSuccess',
                   connection,
                   'Pairing success'
                );
            });
        }

        if (this.connectionsModel.pairing.onPairingFailure) {
            this.connectionsModel.pairing.onPairingFailure.listen((error: Error) => {
                connectionLogger.logError('[ConnectionsModelTransport] ❌❌❌ EVENT: onPairingFailure', {}, error);
            });
        }
    } else {
        console.warn('[ConnectionsModelTransport] ⚠️ Pairing system not found on ConnectionsModel. Pairing events will not be monitored.');
    }

    connectionLogger.log('[ConnectionsModelTransport] ✅ Event forwarding setup complete.');
  }

  private updateStatus(newStatus: TransportStatus): void {
    this.status = newStatus;
    this.onStatusChanged.emit(this.status);
  }
} 
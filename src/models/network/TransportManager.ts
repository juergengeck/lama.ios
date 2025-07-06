/**
 * TransportManager - Simple container for multiple transport types
 * CommServerManager, QuicTransport, BLETransport, etc. register themselves here
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { TransportType } from '../../types/transport';
import type { ITransportManager, ITransport, ConnectionTarget, TransportPreferences } from '../../types/transport';
import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import CommServerManager from './transports/CommServerManager';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { getLogger } from '../../utils/logger';

const log = getLogger('TransportManager');

export class TransportManager implements ITransportManager {
  private static instance: TransportManager | null = null;
  private transports: Map<TransportType, ITransport> = new Map();
  private commServerManager!: CommServerManager;

  // Events
  public readonly onTransportRegistered = new OEvent<(transport: ITransport) => void>();
  public readonly onTransportUnregistered = new OEvent<(type: TransportType) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: Connection, transport: TransportType) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, transport: TransportType, reason?: string) => void>();
  public readonly onTransportSelected = new OEvent<(type: TransportType, target: ConnectionTarget) => void>();

  constructor(
    private leuteModel: InstanceType<typeof LeuteModel>,
    private channelManager: InstanceType<typeof ChannelManager>,
    private commServerUrl: string
  ) {
    log.info('🏗️ Creating transport manager...');
    
    // Create CommServerManager with proper config
    this.commServerManager = new CommServerManager(
      this.leuteModel,
      {
        type: TransportType.COMM_SERVER,
        options: {
          commServerUrl: this.commServerUrl,
          reconnectInterval: 5000,
          maxReconnectAttempts: 10,
          connectionTimeout: 30000
        }
      },
      this.channelManager
    );
    
    log.info('✅ Transport manager created');
  }

  async init(): Promise<void> {
    log.info('🚀 Initializing transport manager...');
    
    try {
      // Initialize CommServerManager first
      await this.commServerManager.init();
      
      // Register it as a transport
      this.registerTransport(this.commServerManager);
      
      log.info('✅ Transport manager initialized');
    } catch (error) {
      log.error('❌ Transport manager initialization failed', error);
      throw error;
    }
  }

  registerTransport(transport: ITransport): void {
    if (this.transports.has(transport.type)) {
      log.warn(`📡 Transport type ${transport.type} is already registered. Overwriting.`);
    }
    
    log.info(`📡 Registering transport: ${transport.type}`);
    this.transports.set(transport.type, transport);
    
    // Set up event forwarding
    if (transport.onConnectionEstablished) {
      transport.onConnectionEstablished.listen((connection: any) => {
        this.onConnectionEstablished.emit(connection, transport.type);
      });
    }
    
    if (transport.onConnectionClosed) {
      transport.onConnectionClosed.listen((connectionId: string, reason?: string) => {
        this.onConnectionClosed.emit(connectionId, transport.type, reason);
      });
    }
    
    this.onTransportRegistered.emit(transport);
    log.info(`✅ Transport registered: ${transport.type}`);
  }

  unregisterTransport(type: TransportType): void {
    const transport = this.transports.get(type);
    if (transport) {
      this.transports.delete(type);
      this.onTransportUnregistered.emit(type);
      log.info(`📡 Transport unregistered: ${type}`);
    }
  }

  getTransports(): Map<TransportType, ITransport> {
    return new Map(this.transports);
  }

  getTransport(type: TransportType): ITransport | undefined {
    return this.transports.get(type);
  }

  async initAllTransports(): Promise<void> {
    // Already handled in init()
  }

  async shutdownAllTransports(): Promise<void> {
    log.info('🛑 Shutting down all transports...');
    
    for (const [type, transport] of Array.from(this.transports)) {
      try {
        log.info(`🛑 Shutting down transport: ${type}`);
        await transport.shutdown();
      } catch (error) {
        log.error(`❌ Error shutting down transport ${type}:`, error);
      }
    }
    
    this.transports.clear();
    log.info('✅ All transports shut down');
  }

  async connectToDevice(target: ConnectionTarget, preferences?: TransportPreferences): Promise<Connection> {
    // Use CommServer transport by default
    const transport = this.getTransport(TransportType.COMM_SERVER);
    if (!transport) {
      throw new Error('No CommServer transport available');
    }
    
    this.onTransportSelected.emit(TransportType.COMM_SERVER, target);
    return transport.connect(target);
  }

  async connectViaTransport(type: TransportType, target: ConnectionTarget): Promise<Connection> {
    const transport = this.getTransport(type);
    if (!transport) {
      throw new Error(`Transport ${type} not available`);
    }
    
    this.onTransportSelected.emit(type, target);
    return transport.connect(target);
  }

  setTransportPreferences(preferences: TransportPreferences): void {
    // Store preferences for future use
  }

  getTransportPreferences(): TransportPreferences {
    return {
      preferred: [TransportType.COMM_SERVER],
      fallback: [],
      timeout: 30000,
      retryAttempts: 3
    };
  }

  async getConnectionQualities(): Promise<Map<string, any>> {
    return new Map();
  }

  // Convenience methods
  getCommServerManager(): CommServerManager {
    return this.commServerManager;
  }

  static getInstance(): TransportManager | null {
    return TransportManager.instance;
  }

  static setInstance(instance: TransportManager): void {
    TransportManager.instance = instance;
  }
}

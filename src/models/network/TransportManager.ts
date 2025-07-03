/**
 * TransportManager - Simple container for multiple transport types
 * CommServerManager, QuicTransport, BLETransport, etc. register themselves here
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { TransportType } from '../../types/transport';
import type { ITransport, ConnectionTarget, TransportPreferences } from '../../types/transport';
import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';

interface TransportManagerDependencies {
  leuteModel: any;
  channelManager: any;
  everyoneGroup: any;
  commServerUrl: string;
}

export class TransportManager {
  private static instance: TransportManager | null = null;

  private transports: Map<TransportType, ITransport> = new Map();
  private preferences: TransportPreferences;
  private dependencies: TransportManagerDependencies;

  // Events
  public readonly onTransportRegistered = new OEvent<(transport: ITransport) => void>();
  public readonly onTransportUnregistered = new OEvent<(type: TransportType) => void>();
  public readonly onConnectionEstablished = new OEvent<(connection: Connection, transport: TransportType) => void>();
  public readonly onConnectionClosed = new OEvent<(connectionId: string, transport: TransportType, reason?: string) => void>();

  constructor(dependencies: TransportManagerDependencies) {
    console.log('🏗️ [TransportManager] Creating transport manager...');
    
    this.dependencies = dependencies;
    this.preferences = {
      preferred: [TransportType.COMM_SERVER],
      fallback: [],
      timeout: 30000,
      retryAttempts: 3
    };
    
    console.log('✅ [TransportManager] Transport manager created');
  }

  /**
   * Initialize - just set up the container, transports register themselves
   */
  async init(): Promise<void> {
    console.log('🚀 [TransportManager] Initializing transport manager...');
    console.log('✅ [TransportManager] Transport manager initialized - ready for transport registration');
  }

  /**
   * Register a transport implementation
   */
  registerTransport(transport: any): void {
    console.log(`📡 [TransportManager] Registering transport: ${transport.type}`);
    this.transports.set(transport.type, transport);
    
    // Set up event forwarding if transport has the events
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
    console.log(`✅ [TransportManager] Transport registered: ${transport.type}`);
  }

  /**
   * Get a specific transport
   */
  getTransport(type: TransportType): any {
    return this.transports.get(type);
  }

  /**
   * Shutdown all transports
   */
  async shutdown(): Promise<void> {
    console.log('🛑 [TransportManager] Shutting down all transports...');
    
    for (const [type, transport] of Array.from(this.transports)) {
      try {
        console.log(`🛑 [TransportManager] Shutting down transport: ${type}`);
        if (transport.shutdown) {
        await transport.shutdown();
        }
      } catch (error) {
        console.error(`❌ [TransportManager] Error shutting down transport ${type}:`, error);
      }
    }
    
    this.transports.clear();
    console.log('✅ [TransportManager] All transports shut down');
  }

  /**
   * Get singleton instance
   */
  static getInstance(): TransportManager | null {
    return TransportManager.instance;
  }

  /**
   * Set singleton instance
   */
  static setInstance(instance: TransportManager): void {
    TransportManager.instance = instance;
  }
}

export default TransportManager;

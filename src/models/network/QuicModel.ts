/**
 * QuicModel - Manages QUIC transport
 * 
 * This model centralizes the initialization and management of QUIC transport,
 * now using the new refactored QuicTransport for underlying operations.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { UdpRemoteInfo } from './UdpModel'; // For service handler type
import { Buffer } from 'buffer';
import Debug from 'debug';

// Import the new refactored transport and interfaces
import { QuicTransport } from './transport/QuicTransport';
import type { IQuicTransport, QuicTransportOptions, TransportStats } from './interfaces';

const debug = Debug('one:quic:model');

// Define service types for QUIC messages (can be shared or defined in interfaces.ts too)
export enum QuicServiceType {
  DISCOVERY = 1,
  CREDENTIAL = 2, // Assuming credential service type
  DATA = 3,
  FILE_TRANSFER = 4,
  CONTROL = 5
}

export { QuicTransportOptions, TransportStats }; // Re-export for convenience

/**
 * QuicModel - Manages QUIC transport
 * 
 * Refactored to use the new pure QuicTransport.
 * It acts as a wrapper or manager for this transport if needed,
 * or could be simplified further depending on application structure.
 */
export class QuicModel extends Model {
  private _transport: IQuicTransport;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _ready: boolean = false;
  
  // Events - these will now mostly relay events from the underlying transport
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  // Specific message events can be handled by services registered directly with the transport
  // For example, DeviceDiscoveryModel will register its discovery service.
  // QuicModel itself might not need to emit onDiscoveryMessage etc. unless it's providing an abstraction.
  
  // Singleton instance
  private static _instance: QuicModel | null = null;
  
  private constructor(options?: QuicTransportOptions) {
    super();
    this._transport = new QuicTransport(options); // Instantiate the new transport
    debug('Created QuicModel with new QuicTransport instance');

    // Relay events from the transport
    this._transport.on('ready', () => {
      this._ready = true;
      this.onQuicReady.emit();
      debug('[QuicModel] Underlying transport reported ready.');
    });
    this._transport.on('error', (error: Error) => {
      this.onQuicError.emit(error);
      // Also emit on general onError if this model has one
      if ((this as any).onError && typeof (this as any).onError.emit === 'function') {
        (this as any).onError.emit(error);
      }
      debug('[QuicModel] Underlying transport error:', error);
    });
    this._transport.on('close', () => {
      this._ready = false;
      this._initialized = false; // Transport closed, so model is no longer initialized/ready
      debug('[QuicModel] Underlying transport reported close.');
    });
  }

  public static getInstance(options?: QuicTransportOptions): QuicModel {
    if (!QuicModel._instance) {
      QuicModel._instance = new QuicModel(options);
    }
    // If options are provided and instance exists, consider if/how to apply them.
    // For now, options are only used at first instantiation.
    return QuicModel._instance;
  }
  
  /**
   * Ensures that the QuicModel is initialized
   * @param options Optional transport options
   * @returns Promise resolving to the initialized QuicModel instance
   */
  public static async ensureInitialized(options?: QuicTransportOptions): Promise<QuicModel> {
    const instance = QuicModel.getInstance(options);
    if (!instance.isInitialized() || !instance.isReady()) {
      await instance.init(options);
    }
    return instance;
  }
  
  public async init(options?: QuicTransportOptions): Promise<boolean> {
    if (this._initialized && this._ready) {
      debug('QuicModel already initialized and ready.');
      return true;
    }
    if (this._initializing) {
      console.log('[QuicModel] Initialization already in progress.');
      // Ideally, return the promise of the ongoing initialization
      return false;
    }
    
    this._initializing = true;
    this._ready = false;
    this._initialized = false; 
    console.log('[QuicModel] Initializing...');

    try {
      await this._transport.init(options); // MODIFIED: Now throws on error, no boolean returned
      
      this._initialized = true; // If _transport.init() succeeds, we mark this model as having started init
        // _ready will be set by the 'ready' event from the transport
      console.log('[QuicModel] Underlying transport init() successfully called. Waiting for ready event from transport.');
      // The init method now indicates if the initialization *process* started successfully.
      // Actual readiness is tracked by _ready and onQuicReady event.
      return true; 
    } catch (error) {
      this._initializing = false;
      this._ready = false;
      this._initialized = false;
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[QuicModel] Initialization failed:', err); // MODIFIED: err should now be the original error
      
      // Explicitly ensure transport is closed to clean up any resources
      // This helps ensure sockets are properly closed even if transport.init() failed midway
      try {
        console.log('[QuicModel] Ensuring transport resources are cleaned up after initialization failure');
        await this._transport.close().catch(cleanupErr => {
          console.warn('[QuicModel] Error during transport cleanup:', cleanupErr);
        });
      } catch (cleanupError) {
        console.warn('[QuicModel] Exception during transport cleanup:', cleanupError);
      }
      
      this.onQuicError.emit(err);
      if ((this as any).onError && typeof (this as any).onError.emit === 'function') {
        (this as any).onError.emit(err);
      }
      return false;
    }
  }
  
  /**
   * Exposes the underlying transport instance for direct use (e.g., by services).
   */
  public getTransport(): IQuicTransport {
    // No longer returns null, as an instance is created in constructor.
    // Readiness should be checked by the caller if operations depend on it.
    return this._transport;
  }
  
  /**
   * Provides direct access to the transport's send method.
   * Prefer registering services with the transport for typed message handling.
   */
  public async send(data: Buffer | Uint8Array | string, address: string, port: number): Promise<void> {
    if (!this.isReady()) {
      throw new Error('QuicModel (and its transport) is not ready for sending.');
    }
    return this._transport.send(data, address, port);
  }

  /**
   * Adds a service handler directly to the underlying transport.
   * @param serviceType The service type identifier.
   * @param handler The handler function for incoming messages of this service type.
   */
  public addService(serviceType: number, handler: (data: any, rinfo: UdpRemoteInfo) => void): void {
    this._transport.addService(serviceType, handler);
    debug(`[QuicModel] Service ${serviceType} added to underlying transport.`);
  }

  public removeService(serviceType: number): void {
    this._transport.removeService(serviceType);
    debug(`[QuicModel] Service ${serviceType} removed from underlying transport.`);
  }

  public async shutdown(): Promise<void> {
    debug('[QuicModel] Shutting down...');
    if (this._transport) {
      await this._transport.close();
    }
    this._ready = false;
    this._initialized = false;
    this._initializing = false; 
    debug('[QuicModel] Shutdown complete.');
  }

  public isInitialized(): boolean {
    // Check both our internal flag and the transport's status if possible
    if (this._transport && typeof this._transport.isInitialized === 'function') {
      // If the transport has an isInitialized method, use that as the source of truth
      return this._initialized && this._transport.isInitialized();
    }
    // Fall back to just our internal flag if transport doesn't expose isInitialized
    return this._initialized;
  }

  public isReady(): boolean {
    return this._ready;
  }

  // Removed methods that were managing UDP sockets directly:
  // - createUdpSocket
  // - getDiscoverySocket
  // - createDiscoverySocket
  // - acquireDiscoverySocket
  // - releaseDiscoverySocket
  // - closeDiscoverySocket
  // - _ensureSafeSocket
  // - _handleUdpMessage and related binary data processing (this is now in QuicTransport)
  // - sendLargeBinaryData (can be rebuilt on top of the new transport if needed, or as a service)
  // - sendCredentialPacket (will be handled by CredentialVerifier via a registered service)

  // Removed properties related to direct UDP management:
  // - _udpModel (new QuicTransport handles its own UDP needs via UdpModel)
  // - _discoverySocket
  // - _gettingDiscoverySocket
  // - _socketUsers
  // - _messageCount, _lastMessageTime, _pendingBinaryData (if these were for raw UDP)
  
  // Removed events that are now internal to QuicTransport or handled by services:
  // - onUdpMessage (transport handles messages and routes to services)
  // - onDiscoverySocketRecreated (no longer manages discovery socket)
  // - onLargeBinaryDataReceived (can be a service)
  // - onSocketStateChanged (transport emits 'ready', 'close')
  // - onDiscoveryMessage (DiscoveryProtocol will have its own events)
} 
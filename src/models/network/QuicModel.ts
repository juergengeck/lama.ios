/**
 * QuicModel - Manages QUIC transport
 * 
 * This model centralizes the initialization and management of QUIC transport,
 * now using the new refactored QuicTransport for underlying operations.
 */

import { Model } from '@refinio/one.models/lib/models/Model';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { UdpRemoteInfo, UdpSocketOptions, UdpSocket } from './UdpModel';
import { UdpModel } from './UdpModel';
import type { IQuicTransport, QuicTransportOptions, TransportStats } from './interfaces';
import { QuicTransport } from './transport/QuicTransport';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import Debug from 'debug';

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

// Use React Native's EventEmitter instead of Node.js events
class EventEmitter {
  private listeners: Map<string, Function[]> = new Map();
  
  emit(event: string, ...args: any[]): boolean {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.forEach(listener => listener(...args));
      return true;
    }
    return false;
  }
  
  on(event: string, listener: Function): this {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(listener);
    return this;
  }
  
  addListener = this.on;
  
  once(event: string, listener: Function): this {
    const onceWrapper = (...args: any[]) => {
      this.removeListener(event, onceWrapper);
      listener(...args);
    };
    return this.on(event, onceWrapper);
  }
  
  removeListener(event: string, listener: Function): this {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      const index = eventListeners.indexOf(listener);
      if (index > -1) {
        eventListeners.splice(index, 1);
      }
    }
    return this;
  }
  
  removeAllListeners(event?: string): this {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
    return this;
  }
}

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
  // Add initialization promise tracking
  private _initPromise: Promise<boolean> | null = null;
  private _initAttempts: number = 0;
  
  // Events - these will now mostly relay events from the underlying transport
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  // Add initialization complete event
  public readonly onInitComplete = new OEvent<(success: boolean) => void>();
  // Specific message events can be handled by services registered directly with the transport
  // For example, DeviceDiscoveryModel will register its discovery service.
  // QuicModel itself might not need to emit onDiscoveryMessage etc. unless it's providing an abstraction.
  
  // Singleton instance
  private static _instance: QuicModel | null = null;
  
  private constructor(options?: QuicTransportOptions) {
    super();
    this._transport = new QuicTransport(options); // Use local implementation
    debug('Created QuicModel with new QuicTransport instance');

    // Relay events from the transport
    this._transport.on('ready', () => {
      this._ready = true;
      this.onQuicReady.emit();
      debug('[QuicModel] Underlying transport reported ready.');
    });
    this._transport.on('error', (error: Error) => {
      this.onQuicError.emit(error);
      // Also emit on general onError if this model has one (duck typing)
      const modelWithError = this as unknown as { onError?: { emit: (error: Error) => void } };
      if (modelWithError.onError && typeof modelWithError.onError.emit === 'function') {
        modelWithError.onError.emit(error);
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
    // If already initialized and ready, return success immediately
    if (this._initialized && this._ready) {
      debug('QuicModel already initialized and ready.');
      return true;
    }
    
    // If initialization already in progress, return existing promise
    if (this._initializing && this._initPromise) {
      console.log('[QuicModel] Initialization already in progress. Returning existing promise.');
      return this._initPromise;
    }
    
    // Start initialization
    this._initializing = true;
    this._ready = false;
    this._initialized = false;
    this._initAttempts++;
    console.log(`[QuicModel] Initializing (attempt ${this._initAttempts})...`);

    // Create initialization promise
    this._initPromise = (async () => {
      try {
        // First ensure UdpModel is initialized
        const udpModel = UdpModel.getInstance();
        if (!udpModel.isInitialized()) {
          console.log('[QuicModel] UdpModel not initialized. Initializing...');
          const udpInitialized = await udpModel.init();
          if (!udpInitialized) {
            console.error('[QuicModel] Failed to initialize UdpModel');
            throw new Error('Failed to initialize UdpModel');
          }
          console.log('[QuicModel] UdpModel initialization successful');
        } else {
          console.log('[QuicModel] UdpModel already initialized');
        }
        
        // Initialize the transport (ExpoQuicTransport uses listen instead of init)
        if (options) {
          await this._transport.listen({
            port: options.port || 49497,
            host: options.host || '0.0.0.0'
          });
        } else {
          await this._transport.listen({
            port: 49497,
            host: '0.0.0.0'
          });
        }
        
        this._initialized = true;
        console.log('[QuicModel] Underlying transport init() successfully called. Waiting for ready event from transport.');
        
        // Return true to indicate initialization process was started successfully
        return true;
      } catch (error) {
        this._initializing = false;
        this._ready = false;
        this._initialized = false;
        const err = error instanceof Error ? error : new Error(String(error));
        console.error('[QuicModel] Initialization failed:', err.message);
        
        // Explicitly ensure transport is closed to clean up any resources
        try {
          console.log('[QuicModel] Ensuring transport resources are cleaned up after initialization failure');
          await this._transport.close().catch(cleanupErr => {
            console.warn('[QuicModel] Error during transport cleanup:', cleanupErr);
          });
        } catch (cleanupError) {
          console.warn('[QuicModel] Exception during transport cleanup:', cleanupError);
        }
        
        // Emit error events
        this.onQuicError.emit(err);
        const modelWithError = this as unknown as { onError?: { emit: (error: Error) => void } };
        if (modelWithError.onError && typeof modelWithError.onError.emit === 'function') {
          modelWithError.onError.emit(err);
        }
        
        return false;
      } finally {
        this._initializing = false;
        this.onInitComplete.emit(this._initialized);
        this._initPromise = null;
      }
    })();
    
    return this._initPromise;
  }
  
  /**
   * Retry initialization after a failure
   * Useful for recovery after network changes or errors
   */
  public async retryInit(options?: QuicTransportOptions): Promise<boolean> {
    // If already initialized and ready, no need to retry
    if (this._initialized && this._ready) {
      debug('QuicModel already initialized and ready. No need to retry.');
      return true;
    }
    
    // If currently initializing, wait for that to complete first
    if (this._initializing && this._initPromise) {
      console.log('[QuicModel] Initialization already in progress. Waiting for it to complete before retrying.');
      const result = await this._initPromise;
      if (result) {
        return true; // No need to retry if current initialization succeeds
      }
    }
    
    // Reset initialization state
    this._initialized = false;
    this._ready = false;
    this._initializing = false;
    this._initPromise = null;
    
    // Try to shut down any existing transport resources
    try {
      await this._transport.close();
    } catch (error) {
      // Ignore errors during cleanup
      console.warn('[QuicModel] Error during transport cleanup before retry:', error);
    }
    
    // Create a new transport instance
    this._transport = new QuicTransport(options);
    
    // Re-attach event listeners
    this._transport.on('ready', () => {
      this._ready = true;
      this.onQuicReady.emit();
      debug('[QuicModel] Underlying transport reported ready.');
    });
    
    this._transport.on('error', (error: Error) => {
      this.onQuicError.emit(error);
      const modelWithError = this as unknown as { onError?: { emit: (error: Error) => void } };
      if (modelWithError.onError && typeof modelWithError.onError.emit === 'function') {
        modelWithError.onError.emit(error);
      }
      debug('[QuicModel] Underlying transport error:', error);
    });
    
    this._transport.on('close', () => {
      this._ready = false;
      this._initialized = false;
      debug('[QuicModel] Underlying transport reported close.');
    });
    
    // Retry initialization
    return this.init(options);
  }
  
  /**
   * Exposes the underlying transport instance for direct use (e.g., by services).
   * This is also aliased as getTransport() for backward compatibility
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

  /**
   * Helper method to create a UDP socket directly
   * This method was marked for removal, but apparently is still used by some code
   * Keeping it as a compatibility layer
   */
  public async createUdpSocket(options: UdpSocketOptions): Promise<UdpSocket> {
    debug('[QuicModel] Creating UDP socket via UdpModel');
    
    const udpModel = UdpModel.getInstance();
    if (!udpModel.isInitialized()) {
      const initialized = await udpModel.init();
      if (!initialized) {
        throw new Error('Failed to initialize UdpModel');
      }
    }
    
    try {
      return await udpModel.createSocket(options);
    } catch (error) {
      console.error('[QuicModel] Error creating UDP socket:', error);
      throw error;
    }
  }

  /**
   * Run diagnostics on the underlying transport
   */
  public async runDiagnostics(): Promise<string> {
    if (!this._transport) {
      return '❌ No transport available';
    }
    
    try {
      const transportDiagnostics = await this._transport.runDiagnostics();
      return `QuicModel Status:
- Initialized: ${this._initialized}
- Ready: ${this._ready}
- Initializing: ${this._initializing}

Transport Diagnostics:
${transportDiagnostics}`;
    } catch (error) {
      return `Error running diagnostics: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
} 
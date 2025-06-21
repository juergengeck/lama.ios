/**
 * UdpModel - Provides UDP socket functionality for React Native
 * 
 * This model wraps the native UDPDirectModule to provide a TypeScript interface
 * for working with UDP sockets in a cross-platform way.
 */

import { NativeModules, Platform, NativeEventEmitter, TurboModuleRegistry, DeviceEventEmitter } from 'react-native';
import Debug from 'debug';
import { createError } from '@refinio/one.core/lib/errors.js';

// Import the generated TurboModule spec
import NativeUDPDirectModule from '../../../specs/NativeUDPDirectModule';

// Import proper Buffer implementation from one.core for React Native
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';

// Event types for the new RCTEventEmitter architecture
export type UdpMessageEvent = {
  socketId: string;
  data: string;
  address: string;
  port: number;
  family: string;
  bufferId?: number; // For DirectBuffer support
};

export type UdpErrorEvent = {
  socketId: string;
  message?: string; // For backward compatibility
  error?: string;   // From TurboModule events
  tag?: number;     // For send errors
};

export type UdpCloseEvent = {
  socketId: string;
};

// Enable debug logging
const debug = Debug('one:udp:model');

// Socket options interface
export interface UdpSocketOptions {
  type: 'udp4' | 'udp6';
  reuseAddr?: boolean;
  reusePort?: boolean;
  broadcast?: boolean;
  debug?: boolean;
  debugLabel?: string;
}

// Socket binding options interface
export interface UdpBindOptions {
  address?: string;
  port: number;
}

// Remote socket information
export interface UdpRemoteInfo {
  address: string;
  port: number;
  family: string;
  size?: number;
}

// UDP Socket interface
export interface UdpSocket extends EventEmitter {
  id: number | string;
  
  // Socket operations
  bind(port: number, address?: string): Promise<void>;
  close(): Promise<void>;
  send(data: Uint8Array | string, port: number, address: string): Promise<void>;
  
  // Socket options
  setBroadcast(flag: boolean): Promise<void>;
  setReuseAddr(flag: boolean): Promise<void>;
  setReusePort?(flag: boolean): Promise<void>; // Optional for platforms that don't support it
  
  // Multicast operations - optional because not all platforms implement these
  addMembership?(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  dropMembership?(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  setMulticastTTL?(ttl: number): Promise<void>;
  setMulticastLoopback?(flag: boolean): Promise<void>;
  
  // Socket information
  address(): { address: string; port: number; family: string } | null;
}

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
 * UdpModel - Singleton model for UDP networking
 * 
 * This is a singleton class that wraps the native UDPDirectModule
 */
export class UdpModel {
  private static instance: UdpModel;
  // Change to false initially - will be initialized after login
  private initialized: boolean = false;
  private socketCounter: number = 0;
  private sockets: Map<number | string, UdpSocket> = new Map();
  private nativeModule: any = null; // Initialize to null
  private eventEmitter: NativeEventEmitter | null = null; // Event emitter for RCTEventEmitter
  // Add initialization promise
  private initPromise: Promise<boolean> | null = null;
  
  // CRITICAL: Add destruction safety flags to prevent crashes
  private isShuttingDown: boolean = false;
  private isDestroyed: boolean = false;
  private shutdownPromise: Promise<void> | null = null;
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): UdpModel {
    if (!UdpModel.instance) {
      UdpModel.instance = new UdpModel();
    }
    return UdpModel.instance;
  }
  
  /**
   * Private constructor to enforce singleton pattern
   */
  private constructor() {
    debug('Creating UdpModel instance - will be initialized after login via init()');
  }
  
  /**
   * Check if the model is in a safe state for operations
   */
  private checkSafeState(): boolean {
    if (this.isDestroyed) {
      console.warn('[UdpModel] Operation attempted on destroyed instance');
      return false;
    }
    if (this.isShuttingDown) {
      console.warn('[UdpModel] Operation attempted during shutdown');
      return false;
    }
    return true;
  }
  
  private _logResolvedNativeModuleDetails(moduleInstance: any, source: string): void {
    if (!moduleInstance) {
      debug(`[${source}] Native module instance is null or undefined. Cannot log details.`);
      console.warn(`[UdpModel][${source}] UDPDirectModule native instance is not available for detailed logging.`);
      return;
    }

    debug(`[${source}] Logging details for resolved UDPDirectModule instance:`, moduleInstance);
    console.log(`[UdpModel][${source}] --- Start UDPDirectModule Details ---`);

    const allProps: Record<string, string> = {};
    for (const key in moduleInstance) {
      try {
        allProps[key] = typeof moduleInstance[key];
      } catch (e) {
        allProps[key] = 'Error accessing property type';
      }
    }
    console.log(`[UdpModel][${source}] All enumerable properties (name: type):`, JSON.stringify(allProps, null, 2));

    // Check for specific key methods based on NativeUdpModule.ts spec
    const expectedMethods: string[] = [
      'createSocket', 'bind', 'close', 'closeAllSockets', 'send',
      'getLocalIPAddresses', 'address', 'setBroadcast', 'setTTL',
      'setMulticastTTL', 'setMulticastLoopback', 'addMembership', 'dropMembership',
      'setDataEventHandler', 'addListener', 'removeListeners', 'getConstants'
    ];

    console.log(`[UdpModel][${source}] Checking for key method presence and type:`);
    expectedMethods.forEach(methodName => {
      if (methodName in moduleInstance) {
        console.log(`[UdpModel][${source}]   - ${methodName}: vorhanden (Typ: ${typeof moduleInstance[methodName]})`);
      } else {
        console.log(`[UdpModel][${source}]   - ${methodName}: NICHT vorhanden`);
      }
    });
    console.log(`[UdpModel][${source}] --- End UDPDirectModule Details ---`);
  }
  
  /**
   * Initialize the UDP model
   * This is called during the post-login model initialization flow
   */
  public async init(): Promise<boolean> {
    if (!this.checkSafeState()) {
      throw new Error('UdpModel is not in a safe state for initialization');
    }
    
    if (this.initPromise) {
      debug('UdpModel initialization already in progress, waiting...');
      return this.initPromise;
    }
    
    debug('Initializing UdpModel...');
    
    this.initPromise = (async () => {
      try {
        if (this.initialized && this.nativeModule) {
          debug('UdpModel already initialized and nativeModule is set. Re-logging details.');
          // Re-log details to confirm current state if re-initialized
          this._logResolvedNativeModuleDetails(this.nativeModule, 'Re-InitCheck');
          return true;
        }

        let resolvedModule: any = null;
        let resolvedSource = 'Unknown';

        // Try TurboModuleRegistry ONLY for zero-copy performance
        try {
          debug('Attempting to resolve UDPDirectModule via TurboModuleRegistry...');
          resolvedModule = TurboModuleRegistry.get('UDPDirectModule');
          if (resolvedModule) {
            resolvedSource = 'TurboModuleRegistry';
            debug('UDPDirectModule resolved via TurboModuleRegistry.');
          } else {
            debug('TurboModuleRegistry.get("UDPDirectModule") returned null or undefined. This is a critical failure for UDP setup.');
          }
        } catch (e: any) {
          debug('Error resolving UDPDirectModule via TurboModuleRegistry: %s', e.message);
          // Error during resolution is also a critical failure
          resolvedModule = null;
        }

        if (resolvedModule) {
          this.nativeModule = resolvedModule;
          this._logResolvedNativeModuleDetails(this.nativeModule, resolvedSource);
          
          // Set up event handling for the TurboModule architecture
          // TurboModules with EventEmitter support provide events directly
          if (resolvedModule.onMessage && resolvedModule.onError && resolvedModule.onClose) {
            debug('TurboModule has EventEmitter support built-in');
          } else {
            debug('TurboModule does not have EventEmitter support, will use direct events');
          }
          
          this.initialized = true;
          debug('UdpModel native module reference set via TurboModuleRegistry. Initialized state: %s', this.initialized);
          return true;
        } else {
          console.error('[UdpModel] CRITICAL: UDPDirectModule could not be resolved via TurboModuleRegistry. UDP functionality will be unavailable.');
          this.nativeModule = null; // Ensure nativeModule is null
          this.initialized = false;
          return false;
        }
      } catch (error) {
        debug('Unexpected error during UdpModel init sequence: %o', error);
        console.error('[UdpModel] Overall initialization error:', error);
        this.nativeModule = null; // Ensure nativeModule is null on any error
        this.initialized = false;
        return false;
      }
    })();
    
    const result = await this.initPromise;
    this.initPromise = null; // Clear the promise for future calls
    return result;
  }
  
  /**
   * Check if the UDP model is initialized
   */
  public isInitialized(): boolean {
    return this.initialized && !!this.nativeModule; // Check both flag and module presence
  }
  
  /**
   * Check if the native module is available
   */
  public isNativeModuleAvailable(): boolean {
    if (this.nativeModule) {
        debug('Native module reference is available in UdpModel instance (checked via this.nativeModule).');
        return true;
    }
    // For a quick check outside of full init, try TurboModuleRegistry directly.
    // This does not set this.nativeModule or this.initialized.
    try {
      const module = TurboModuleRegistry.get('UDPDirectModule');
      if (module) {
          debug('Native module resolved on-the-fly by isNativeModuleAvailable() via TurboModuleRegistry.');
          return true;
      }
    } catch (e) {
      debug('Error checking TurboModuleRegistry in isNativeModuleAvailable: %s', (e as Error).message);
    }
    debug('Native module is NOT available (checked by isNativeModuleAvailable).');
    return false;
  }
  
  /**
   * Create a new UDP socket
   */
  public async createSocket(options: UdpSocketOptions): Promise<UdpSocket> {
    if (!this.checkSafeState()) {
      throw new Error('UdpModel is not in a safe state for socket creation');
    }
    
    if (!this.initialized || !this.nativeModule) {
      throw new Error('UdpModel not initialized. Call init() first.');
    }
    
    debug('Attempting to create UDP socket with options: %o', options);
    
    if (typeof this.nativeModule.createSocket !== 'function') {
      console.error('[UdpModel] CRITICAL: nativeModule.createSocket is NOT a function. Current nativeModule:', this.nativeModule);
      this._logResolvedNativeModuleDetails(this.nativeModule, 'createSocket-ErrorCheck'); // Log details again on error
      throw new Error('UDPDirectModule.createSocket is not a function. Check native module setup and TurboModule registration.');
    }
    
    try {
      debug('Calling nativeModule.createSocket...');
      
      // The native createSocket in NativeUdpModule.ts expects UdpSocketOptionsSpec
      // which is slightly different (e.g. type vs ipv6/v6Only).
      // We need to map our UdpSocketOptions to UdpSocketOptionsSpec.
      const nativeOptions = {
        type: options.type, // 'udp4' or 'udp6'
        reuseAddr: !!options.reuseAddr,
        broadcast: !!options.broadcast,
        debug: !!options.debug,
        debugLabel: options.debugLabel || '',
        direct: false // Assuming 'direct' isn't used by this layer directly, or set it based on options if needed
      };

      const result = await this.nativeModule.createSocket(nativeOptions);
      const socketId = result.socketId;
      
      debug(`Native socket created with ID: ${socketId}`);
      
      const socket = this.createSocketWrapper(socketId, options);
      this.sockets.set(socketId, socket);
      return socket;
    } catch (error) {
      debug('Error creating socket via nativeModule: %o', error);
      this._logResolvedNativeModuleDetails(this.nativeModule, 'createSocket-CatchError');
      throw new Error(`Failed to create UDP socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Create a socket wrapper object
   */
  private createSocketWrapper(socketId: number | string, options: UdpSocketOptions): UdpSocket {
    debug(`Creating socket wrapper for socket ID: ${socketId}`);
        
    // Socket state
    let addressInfo: { address: string; port: number; family: string } | null = null;
    
    // Create event emitter for the socket
    const socketEmitter = new EventEmitter();
    
    // Use TurboModule EventEmitter for event handling
    console.log(`[UdpModel] Setting up TurboModule event listeners for socket ${socketId}`);
    if (!this.nativeModule) {
      throw new Error('Native module not available - model not properly initialized');
    }
    
    // For TurboModules with emitDeviceEvent, listen to global device events
    // Listen for message events
    console.log(`[UdpModel] Adding DeviceEventEmitter listeners for socket ${socketId}`);
    
    // CRITICAL FIX: Check if DeviceEventEmitter is available before using it
    if (!DeviceEventEmitter || typeof DeviceEventEmitter.addListener !== 'function') {
      console.error('[UdpModel] ❌ DeviceEventEmitter is not available or addListener is not a function');
      console.error('[UdpModel] DeviceEventEmitter:', DeviceEventEmitter);
      console.error('[UdpModel] DeviceEventEmitter type:', typeof DeviceEventEmitter);
      console.error('[UdpModel] DeviceEventEmitter.addListener type:', typeof DeviceEventEmitter?.addListener);
      console.error('[UdpModel] This will prevent UDP socket events from working properly');
      
      // Additional debugging - check the React Native imports (already imported at top)
      console.error('[UdpModel] React Native debugging:');
      console.error('[UdpModel]   - Platform:', Platform?.OS);
      console.error('[UdpModel]   - NativeModules available:', !!NativeModules);
      console.error('[UdpModel]   - TurboModuleRegistry available:', !!TurboModuleRegistry);
      console.error('[UdpModel]   - NativeEventEmitter available:', !!NativeEventEmitter);
      
      // Check DeviceEventEmitter availability (already imported at top)
      try {
        console.error('[UdpModel] DeviceEventEmitter import check:', !!DeviceEventEmitter);
        console.error('[UdpModel] DeviceEventEmitter.addListener:', typeof DeviceEventEmitter?.addListener);
      } catch (importError) {
        console.error('[UdpModel] Error checking DeviceEventEmitter:', importError);
      }
      
      // Don't throw an error, just log and continue without event listeners
      // The socket will still work for basic operations
    } else {
      console.log('[UdpModel] ✅ DeviceEventEmitter is available, setting up event listeners');
    }
    
    let messageSubscription: any = null;
    let errorSubscription: any = null;
    let closeSubscription: any = null;
    
    // Enhanced protection: Double-check DeviceEventEmitter just before using it
    const safeAddListener = (eventName: string, callback: (data: any) => void): any => {
      try {
        // Runtime check for DeviceEventEmitter availability
        if (!DeviceEventEmitter) {
          console.error(`[UdpModel] DeviceEventEmitter became null when adding ${eventName} listener`);
          return null;
        }
        
        if (typeof DeviceEventEmitter.addListener !== 'function') {
          console.error(`[UdpModel] DeviceEventEmitter.addListener is not a function when adding ${eventName} listener`);
          console.error(`[UdpModel] DeviceEventEmitter.addListener type: ${typeof DeviceEventEmitter.addListener}`);
          return null;
        }
        
        console.log(`[UdpModel] Safely adding ${eventName} listener`);
        return DeviceEventEmitter.addListener(eventName, callback);
      } catch (error) {
        console.error(`[UdpModel] Error in safeAddListener for ${eventName}:`, error);
        return null;
      }
    };
    
    // Only set up event listeners if DeviceEventEmitter is available
    if (DeviceEventEmitter && typeof DeviceEventEmitter.addListener === 'function') {
      // Listen for 'message' device events from the TurboModule
      messageSubscription = safeAddListener('message', async (event: UdpMessageEvent) => {
        console.log(`[UdpModel] *** MESSAGE EVENT RECEIVED for socket ${socketId} ***`, event);
        if (event && event.socketId === String(socketId) && event.data) {
          try {
            // Handle DirectBuffer or regular data
            let data: Uint8Array;
            
            // Check if this is a DirectBuffer event (has bufferId)
            if ('bufferId' in event && typeof event.bufferId === 'number') {
              console.log(`[UdpModel] Processing DirectBuffer with bufferId: ${event.bufferId}`);
              
              try {
                // Use native module to get the actual buffer data
                if (this.nativeModule && typeof this.nativeModule.getSharedBufferObject === 'function') {
                  const bufferObject = await this.nativeModule.getSharedBufferObject(event.bufferId);
                  console.log(`[UdpModel] Got buffer object:`, { 
                    type: typeof bufferObject, 
                    keys: bufferObject ? Object.keys(bufferObject) : 'null'
                  });
                  
                  if (bufferObject && bufferObject.buffer) {
                    // Create Uint8Array from the buffer
                    data = new Uint8Array(bufferObject.buffer, bufferObject.byteOffset || 0, bufferObject.byteLength);
                    console.log(`[UdpModel] Created Uint8Array from DirectBuffer, length: ${data.length}`);
                  } else {
                    console.warn(`[UdpModel] DirectBuffer object invalid, falling back to base64 data`);
                    // Fallback to simple base64 to bytes conversion
                    const base64String = event.data;
                    const binaryString = atob(base64String);
                    data = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                      data[i] = binaryString.charCodeAt(i);
                    }
                  }
                } else {
                  console.warn(`[UdpModel] getSharedBufferObject not available, falling back to base64 data`);
                  // Fallback to simple base64 to bytes conversion
                  const base64String = event.data;
                  const binaryString = atob(base64String);
                  data = new Uint8Array(binaryString.length);
                  for (let i = 0; i < binaryString.length; i++) {
                    data[i] = binaryString.charCodeAt(i);
                  }
                }
              } catch (bufferError) {
                console.error(`[UdpModel] Error getting DirectBuffer data:`, bufferError);
                // Fallback to simple base64 to bytes conversion
                const base64String = event.data;
                const binaryString = atob(base64String);
                data = new Uint8Array(binaryString.length);
                for (let i = 0; i < binaryString.length; i++) {
                  data[i] = binaryString.charCodeAt(i);
                }
              }
            } else if (typeof event.data === 'string') {
              // Regular base64 data processing - use simple conversion to avoid TypedArray issues
              console.log(`[UdpModel] Processing base64 data, length: ${event.data.length}`);
              const base64String = event.data;
              const binaryString = atob(base64String);
              data = new Uint8Array(binaryString.length);
              for (let i = 0; i < binaryString.length; i++) {
                data[i] = binaryString.charCodeAt(i);
              }
            } else {
              data = event.data as Uint8Array;
            }
            
            // Emit message event with data and remote info
            const remoteInfo: UdpRemoteInfo = {
              address: event.address || '0.0.0.0',
              port: event.port || 0,
              family: event.family || 'IPv4',
              size: data.length
            };
            
            console.log(`[UdpModel] Emitting message event for socket ${socketId}:`, { 
              dataLength: data.length, 
              dataPreview: data.slice(0, 32), 
              remoteInfo 
            });
            socketEmitter.emit('message', data, remoteInfo);
          } catch (error) {
            debug(`Error processing message for socket ${socketId}: %o`, error);
            console.error(`[UdpModel] Error processing message for socket ${socketId}:`, error);
          }
        } else {
          console.log(`[UdpModel] Message event ignored for socket ${socketId}:`, { 
            hasEvent: !!event, 
            socketIdMatch: event?.socketId === String(socketId), 
            hasData: !!event?.data,
            eventSocketId: event?.socketId,
            expectedSocketId: socketId
          });
        }
      });
      console.log(`[UdpModel] DeviceEventEmitter message listener added for socket ${socketId}`);
      
      // Listen for 'error' device events
      errorSubscription = safeAddListener('error', (event: UdpErrorEvent) => {
        console.log(`[UdpModel] Error event received for socket ${socketId}:`, event);
        if (event && event.socketId === String(socketId)) {
          socketEmitter.emit('error', new Error(event.error || 'Unknown UDP socket error'));
        }
      });
      
      // Listen for 'close' device events
      closeSubscription = safeAddListener('close', (event: UdpCloseEvent) => {
        console.log(`[UdpModel] Close event received for socket ${socketId}:`, event);
        if (event && event.socketId === String(socketId)) {
          // Clean up event listeners
          if (messageSubscription && messageSubscription.remove) messageSubscription.remove();
          if (errorSubscription && errorSubscription.remove) errorSubscription.remove();
          if (closeSubscription && closeSubscription.remove) closeSubscription.remove();
          
          socketEmitter.emit('close');
          // Clean up socket reference
          this.sockets.delete(socketId);
        }
      });
      
      // CRITICAL FIX: Enable data event handler on the native module
      // This is required for the native module to send 'message' events back to JavaScript
      try {
        console.log(`[UdpModel] Enabling data event handler for socket ${socketId}`);
        const result = this.nativeModule.setDataEventHandler(String(socketId));
        
        // Check if result is a Promise
        if (result && typeof result.then === 'function') {
          result
            .then(() => {
              console.log(`[UdpModel] Data event handler enabled for socket ${socketId}`);
            })
            .catch((error: any) => {
              console.error(`[UdpModel] Failed to enable data event handler for socket ${socketId}:`, error);
            });
        } else {
          // Synchronous call
          console.log(`[UdpModel] Data event handler enabled for socket ${socketId} (sync)`);
        }
      } catch (error) {
        console.error(`[UdpModel] Error calling setDataEventHandler for socket ${socketId}:`, error);
      }
    }
    
    // Create the socket wrapper object
    const socket: UdpSocket = Object.assign(socketEmitter, {
      id: socketId,
      
      // Bind to a port and address
      bind: async (port: number, address?: string): Promise<void> => {
        const attemptBind = async (isRetry: boolean = false): Promise<void> => {
          debug(`Binding socket ${socketId} to ${address || '0.0.0.0'}:${port}${isRetry ? ' (retry)' : ''}`);
          try {
            await this.nativeModule.bind(socketId, port, address || '0.0.0.0');
            
            // Update address info after binding
            addressInfo = {
              address: address || '0.0.0.0',
              port,
              family: options.type === 'udp6' ? 'IPv6' : 'IPv4'
            };
            
            debug(`Socket ${socketId} bound to ${address || '0.0.0.0'}:${port}`);
          } catch (error: any) {
            let detailedMessage = `Failed to bind UDP socket ${socketId}`;
            const errorMessageString = String(error.message || error);

            if (error) {
              detailedMessage += `: ${errorMessageString}`;
              if (error.nativeErrorCode !== undefined) {
                detailedMessage += ` (Native Code: ${error.nativeErrorCode}, Domain: ${error.nativeErrorDomain || 'UnknownDomain'}, NativeMsg: ${error.nativeErrorMessage || 'N/A'})`;
              }
            }

            // VERBOSE LOGGING FOR DIAGNOSIS
            console.log(`[UdpModel][bind][socket:${socketId}] Error message string for check: '${errorMessageString}'`);
            const includesAddressInUse = errorMessageString.includes("Address already in use");
            console.log(`[UdpModel][bind][socket:${socketId}] Result of errorMessageString.includes("Address already in use"): ${includesAddressInUse}`);
            console.log(`[UdpModel][bind][socket:${socketId}] Value of !isRetry: ${!isRetry}`);

            if (includesAddressInUse && !isRetry) {
              console.log(`[UdpModel][bind][socket:${socketId}] ENTERING 'Address already in use' BLOCK.`);
              debug(`Bind error: Address ${address || '0.0.0.0'}:${port} already in use for socket ${socketId}. Attempting to force release port and retry.`);
              try {
                console.log(`[UdpModel][bind][socket:${socketId}] PRE-AWAIT UdpModel.forceReleasePort for port ${port}.`);
                const releaseOutcome = await UdpModel.forceReleasePort(port);
                console.log(`[UdpModel][bind][socket:${socketId}] POST-AWAIT UdpModel.forceReleasePort. Outcome: ${JSON.stringify(releaseOutcome)}`);
                debug(`UdpModel.forceReleasePort(${port}) called, result: ${JSON.stringify(releaseOutcome)}`);
                if (releaseOutcome && releaseOutcome.released && releaseOutcome.closedCount > 0) {
                  debug(`Port ${port} was released (closed ${releaseOutcome.closedCount} socket(s)). Retrying bind...`);
                  // Not calling attemptBind recursively to avoid complex promise chains / deep stacks.
                  // Instead, let this attempt fail, and the caller can decide to retry attemptBind.
                  // For the immediate retry, we directly call the native method again.
                  await this.nativeModule.bind(socketId, port, address || '0.0.0.0');
                  addressInfo = {
                    address: address || '0.0.0.0',
                    port,
                    family: options.type === 'udp6' ? 'IPv6' : 'IPv4'
                  };
                  debug(`Socket ${socketId} bound to ${address || '0.0.0.0'}:${port} on retry after forceReleasePort.`);
                  return; // Successfully bound on retry
                } else {
                   debug(`forceReleasePort for port ${port} did not release any sockets or reported failure. Not retrying bind through this mechanism.`);
                }
              } catch (releaseAndRetryError: any) {
                debug(`Error during forceReleasePort or on the subsequent bind retry for socket ${socketId} on port ${port}: %o`, releaseAndRetryError);
                // Update detailedMessage to reflect the retry failure
                detailedMessage = `Failed to bind UDP socket ${socketId} on retry after forceReleasePort. Original error: ${errorMessageString}. Retry error: ${String(releaseAndRetryError.message || releaseAndRetryError)}`;
                const newError = new Error(detailedMessage);
                if (releaseAndRetryError && typeof releaseAndRetryError === 'object') {
                    Object.assign(newError, releaseAndRetryError);
                }
                throw newError; // Throw the error from the retry attempt
              }
            }
            // Log the original error object with %o for debug library's formatting
            debug(`Error binding socket ${socketId}: %o`, error);
            // Also log a stringified version to ensure all properties are visible in console
            console.error(`[UdpModel] Bind Error details for socket ${socketId}:`, JSON.stringify(error, Object.getOwnPropertyNames(error), 2));
            
            const finalError = new Error(detailedMessage);
            // Attempt to carry over any custom properties from the original error
            if (error && typeof error === 'object') {
              Object.assign(finalError, error);
            }
            throw finalError; // Throw if not retrying, initial error, or forceReleasePort didn't lead to retry
          }
        };
        return attemptBind(false); // Initial attempt
      },
        
      // Close the socket
      close: async (): Promise<void> => {
        debug(`Closing socket ${socketId}`);
        
        try {
          await this.nativeModule.close(socketId);
          this.sockets.delete(socketId);
          debug(`Socket ${socketId} closed`);
        } catch (error) {
          debug(`Error closing socket ${socketId}: %o`, error);
          throw new Error(`Failed to close UDP socket: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Send data to a remote address
      send: async (data: Uint8Array | string, port: number, address: string): Promise<void> => {
        debug(`Sending data to ${address}:${port} from socket ${socketId}`);
        
        try {
          const nativeModule = this.nativeModule;
          if (!nativeModule) {
            throw new Error('UDPDirectModule is not available.');
          }

          // Check if data is already a DirectBuffer-like object with a bufferId
          if (typeof data === 'object' && data !== null && ('bufferId' in data || 'id' in data)) {
            // Ensure sendFromArrayBuffer exists if we are using it for DirectBuffer-like objects
            if (typeof nativeModule.sendFromArrayBuffer !== 'function') {
              throw new Error('UDPDirectModule.sendFromArrayBuffer is not a function, required for DirectBuffer-like objects.');
            }
            const directBufferObject = data as { bufferId?: number; id?: number; length?: number; size?: number };
            const id = directBufferObject.bufferId ?? directBufferObject.id;
            const len = directBufferObject.length ?? directBufferObject.size;

            if (typeof id !== 'number' || typeof len !== 'number') {
              throw new Error('Invalid DirectBuffer-like object: missing bufferId/id or length/size.');
            }

            debug(`Sending from existing DirectBuffer-like object, id: ${id}, length: ${len}`);
            await nativeModule.sendFromArrayBuffer(
              socketId,
              id, // Pass the bufferId or id
              0, // offset
              len, // length
              port,
              address
            );
          } else {
            // Data is raw (string or Uint8Array), use nativeModule.send with base64 data
            // Ensure nativeModule.send exists for this path
            if (typeof nativeModule.send !== 'function') {
              throw new Error('UDPDirectModule.send is not a function, required for raw data.');
            }

            let dataBytes: Uint8Array;
            if (typeof data === 'string') {
              // Use TextEncoder instead of fromText
              dataBytes = new TextEncoder().encode(data);
            } else {
              dataBytes = data; // Assumed to be Uint8Array
            }

            debug(`Using nativeModule.send with base64 encoded data for raw data (size: ${dataBytes.length}).`);
            
            // Use direct base64 encoding to avoid one.core buffer type issues
            // Convert Uint8Array to base64 using btoa
            const binaryString = String.fromCharCode.apply(null, Array.from(dataBytes));
            const base64Data = btoa(binaryString);
            
            await nativeModule.send(socketId, base64Data, port, address, {}); // Passing empty options
          }
          
          debug(`Data sent to ${address}:${port} from socket ${socketId}`);
        } catch (error) {
          debug(`Error sending data from socket ${socketId}: %o`, error);
          throw new Error(`Failed to send UDP data: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Set broadcast flag
      setBroadcast: async (flag: boolean): Promise<void> => {
        debug(`Setting broadcast flag to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setBroadcast(socketId, flag);
          debug(`Broadcast flag set to ${flag} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting broadcast flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set broadcast flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Set address reuse flag
      setReuseAddr: async (flag: boolean): Promise<void> => {
        debug(`Setting address reuse flag to ${flag} for socket ${socketId}`);
        
        try {
          if (typeof this.nativeModule.setReuseAddr === 'function') {
            await this.nativeModule.setReuseAddr(socketId, flag);
            debug(`Address reuse flag set to ${flag} for socket ${socketId}`);
          } else {
            debug(`setReuseAddr not supported on this platform`);
          }
        } catch (error) {
          debug(`Error setting address reuse flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set address reuse flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      },
      
      // Get socket address info
      address: (): { address: string; port: number; family: string } | null => {
        return addressInfo;
      }
    });
      
    // Add port reuse method if supported on the platform
    if (Platform.OS === 'ios' && typeof this.nativeModule.setReusePort === 'function') {
      const extendedSocket = socket as UdpSocket & { setReusePort?: (flag: boolean) => Promise<void> };
      extendedSocket.setReusePort = async (flag: boolean): Promise<void> => {
        debug(`Setting port reuse flag to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setReusePort(socketId, flag);
          debug(`Port reuse flag set to ${flag} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting port reuse flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set port reuse flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    // Add multicast support if available in the native module
    if (typeof this.nativeModule.addMembership === 'function') {
      const extendedSocket = socket as UdpSocket & { addMembership?: (multicastAddress: string, interfaceAddress?: string) => Promise<void> };
      extendedSocket.addMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Adding socket ${socketId} to multicast group ${multicastAddress}`);
        
        try {
          await this.nativeModule.addMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} added to multicast group ${multicastAddress}`);
        } catch (error) {
          debug(`Error adding socket ${socketId} to multicast group: %o`, error);
          throw new Error(`Failed to add to multicast group: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }

    if (typeof this.nativeModule.dropMembership === 'function') {
      const extendedSocket = socket as UdpSocket & { dropMembership?: (multicastAddress: string, interfaceAddress?: string) => Promise<void> };
      extendedSocket.dropMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Removing socket ${socketId} from multicast group ${multicastAddress}`);
        
        try {
          await this.nativeModule.dropMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} removed from multicast group ${multicastAddress}`);
        } catch (error) {
          debug(`Error removing socket ${socketId} from multicast group: %o`, error);
          throw new Error(`Failed to drop from multicast group: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    if (typeof this.nativeModule.setMulticastTTL === 'function') {
      const extendedSocket = socket as UdpSocket & { setMulticastTTL?: (ttl: number) => Promise<void> };
      extendedSocket.setMulticastTTL = async (ttl: number): Promise<void> => {
        debug(`Setting multicast TTL to ${ttl} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setMulticastTTL(socketId, ttl);
          debug(`Multicast TTL set to ${ttl} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting multicast TTL for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set multicast TTL: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    if (typeof this.nativeModule.setMulticastLoopback === 'function') {
      const extendedSocket = socket as UdpSocket & { setMulticastLoopback?: (flag: boolean) => Promise<void> };
      extendedSocket.setMulticastLoopback = async (flag: boolean): Promise<void> => {
        debug(`Setting multicast loopback to ${flag} for socket ${socketId}`);
        
        try {
          await this.nativeModule.setMulticastLoopback(socketId, flag);
          debug(`Multicast loopback set to ${flag} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting multicast loopback for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set multicast loopback: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    return socket;
  }

  /**
   * Get a socket by ID
   */
  public getSocket(socketId: number | string): UdpSocket | undefined {
    return this.sockets.get(socketId);
  }

  /**
   * Shutdown the UDP model
   * Closes all open sockets and releases resources
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down UDP model');
    
    // CRITICAL: Prevent multiple concurrent shutdowns
    if (this.isDestroyed) {
      console.log('[UdpModel] Already destroyed, skipping shutdown');
      return;
    }
    
    if (this.isShuttingDown) {
      console.log('[UdpModel] Shutdown already in progress, waiting for completion');
      if (this.shutdownPromise) {
        return this.shutdownPromise;
      }
      return;
    }
    
    // Mark as shutting down immediately
    this.isShuttingDown = true;
    
    // Create and store shutdown promise to handle concurrent calls
    this.shutdownPromise = (async () => {
      try {
        if (!this.initialized) {
          debug('UdpModel not initialized, marking as destroyed and returning');
          this.isDestroyed = true;
          return;
        }
        
        // CRITICAL: Remove all DeviceEventEmitter listeners FIRST to prevent crashes
        try {
          console.log('[UdpModel] Removing all DeviceEventEmitter listeners during shutdown');
          DeviceEventEmitter.removeAllListeners('message');
          DeviceEventEmitter.removeAllListeners('error');
          DeviceEventEmitter.removeAllListeners('close');
          console.log('[UdpModel] DeviceEventEmitter listeners removed successfully');
        } catch (error) {
          debug('Error removing DeviceEventEmitter listeners: %o', error);
          console.warn('[UdpModel] Error removing DeviceEventEmitter listeners:', error);
        }
        
        // Close all sockets with protection against access during closure
        const socketIds = Array.from(this.sockets.keys());
        
        for (const socketId of socketIds) {
          try {
            const socket = this.sockets.get(socketId);
            if (socket && typeof socket.close === 'function') {
              debug(`Closing socket ${socketId} during shutdown`);
              // Remove from map first to prevent access during closure
              this.sockets.delete(socketId);
              await socket.close();
            }
          } catch (error) {
            debug(`Error closing socket ${socketId} during shutdown: %o`, error);
            console.warn(`[UdpModel] Error closing socket ${socketId} during shutdown:`, error);
          }
        }
        
        // Clear all sockets (in case any were missed)
        this.sockets.clear();
        
        // CRITICAL: Clean up native module references with additional safety
        try {
          if (this.nativeModule && typeof this.nativeModule.closeAllSockets === 'function') {
            console.log('[UdpModel] Calling native closeAllSockets during shutdown');
            // Use a timeout to prevent hanging
            const timeoutPromise = new Promise((_, reject) => 
              setTimeout(() => reject(new Error('Native closeAllSockets timeout')), 5000)
            );
            
            await Promise.race([
              this.nativeModule.closeAllSockets(),
              timeoutPromise
            ]);
            console.log('[UdpModel] Native closeAllSockets completed successfully');
          }
        } catch (error) {
          debug('Error calling native closeAllSockets: %o', error);
          console.warn('[UdpModel] Error calling native closeAllSockets:', error);
          // Continue shutdown even if native cleanup fails
        }
        
        // Clean up event emitter (legacy RCTEventEmitter)
        try {
          if (this.eventEmitter && typeof this.eventEmitter.removeAllListeners === 'function') {
            // Remove listeners for all known events
            const commonEvents = ['message', 'error', 'close'];
            commonEvents.forEach(eventName => {
              try {
                this.eventEmitter!.removeAllListeners(eventName);
              } catch (error) {
                debug(`Error removing listeners for event ${eventName}: %o`, error);
              }
            });
          }
        } catch (error) {
          debug('Error cleaning up event emitter: %o', error);
          console.warn('[UdpModel] Error cleaning up event emitter:', error);
        }
        
        // CRITICAL: Clear references in the correct order to prevent JSI crashes
        this.eventEmitter = null;
        this.initialized = false;
        
        // Clear native module reference LAST and with protection
        try {
          // Use setTimeout to defer the native module cleanup to next tick
          // This helps prevent JSI WeakObject destruction race conditions
          setTimeout(() => {
            try {
              this.nativeModule = null;
              console.log('[UdpModel] Native module reference cleared safely');
            } catch (error) {
              console.warn('[UdpModel] Error clearing native module reference:', error);
            }
          }, 0);
        } catch (error) {
          console.warn('[UdpModel] Error scheduling native module cleanup:', error);
        }
        
        this.isDestroyed = true;
        debug('UdpModel shutdown completed successfully');
      } catch (error) {
        debug('Error during UdpModel shutdown: %o', error);
        console.error('[UdpModel] Error during shutdown:', error);
        // Force set destroyed state even on error to prevent stuck state
        this.isDestroyed = true;
        this.initialized = false;
        throw error;
      } finally {
        // Always clear shutdown state
        this.isShuttingDown = false;
        this.shutdownPromise = null;
      }
    })();
    
    return this.shutdownPromise;
  }

  /**
   * Get the count of active sockets
   */
  public getSocketCount(): number {
    return this.sockets.size;
  }

  /**
   * Get local IP addresses
   */
  public async getLocalIPAddresses(): Promise<string[]> {
    if (!this.initialized || !this.nativeModule) {
      throw new Error('UdpModel not initialized');
    }

    try {
      if (typeof this.nativeModule.getLocalIPAddresses === 'function') {
        const addresses = await this.nativeModule.getLocalIPAddresses();
        debug('Retrieved local IP addresses:', addresses);
        return Array.isArray(addresses) ? addresses : [];
      } else {
        console.warn('[UdpModel] getLocalIPAddresses not available in native module');
        return [];
      }
    } catch (error) {
      debug('Error getting local IP addresses: %o', error);
      console.error('[UdpModel] Error getting local IP addresses:', error);
      return [];
    }
  }

  /**
   * Diagnose socket issues - useful for debugging
   */
  public diagnoseSocket(socketId: number | string): Promise<string> {
    if (!this.nativeModule || typeof this.nativeModule.diagnoseSocket !== 'function') {
      return Promise.resolve('Socket diagnostics not supported');
    }
    
    try {
      return this.nativeModule.diagnoseSocket(socketId);
    } catch (error) {
      return Promise.resolve(`Error diagnosing socket: ${String(error)}`);
    }
  }

  /**
   * Force release a port from registry
   * This is a static method to ensure it can be called even if model initialization fails
   */
  public static async forceReleasePort(port: number): Promise<{ released: boolean; closedCount: number }> {
    // Get the TurboModule instance for this static method
    let nativeModule: any = null;
    try {
      nativeModule = TurboModuleRegistry.get('UDPDirectModule');
    } catch (error) {
      console.warn(`[UdpModel] Could not get TurboModule for forceReleasePort:`, error);
      return { released: false, closedCount: 0 };
    }
    
    if (nativeModule && typeof nativeModule.forciblyReleasePort === 'function') {
      try {
        debug(`Calling native forciblyReleasePort for port ${port}`);
        const result = await nativeModule.forciblyReleasePort(port);
        debug(`Native forciblyReleasePort for port ${port} result: ${JSON.stringify(result)}`);
        
        // Check the actual structure returned by the native module
        if (result && typeof result === 'object') {
          // New native implementation returns { released: boolean, closedCount: number }
          if (typeof result.released === 'boolean' && typeof result.closedCount === 'number') {
            return { released: result.released, closedCount: result.closedCount };
          }
          // Legacy fallback for old success-based format
          else if (typeof result.success === 'number') {
            if (result.success === 1) {
              return { released: true, closedCount: 1 }; 
            } else {
              return { released: false, closedCount: 0 };
            }
          }
        }
        
        console.warn(`[UdpModel] Native forciblyReleasePort for port ${port} returned unexpected result format:`, result);
        return { released: false, closedCount: 0 };
      } catch (error) {
        console.warn(`[UdpModel] Error calling native forciblyReleasePort for port ${port}:`, error);
        return { released: false, closedCount: 0 };
      }
    }
    debug(`Native forciblyReleasePort function not found for port ${port}.`);
    return { released: false, closedCount: 0 };
  }
}

// Export singleton instance accessor
export default UdpModel.getInstance;
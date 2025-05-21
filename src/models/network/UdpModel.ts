/**
 * UdpModel - Provides UDP socket functionality for React Native
 * 
 * This model wraps the native UDPDirectModule to provide a TypeScript interface
 * for working with UDP sockets in a cross-platform way.
 */

import { NativeModules, NativeEventEmitter, Platform, TurboModuleRegistry } from 'react-native';
import { EventEmitter } from 'events';
import Debug from 'debug';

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
  // Add initialization promise
  private initPromise: Promise<boolean> | null = null;
  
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

        // Try TurboModuleRegistry ONLY
        try {
          debug('Attempting to resolve UDPDirectModule via TurboModuleRegistry.get()...');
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
    debug('Attempting to create UDP socket with options: %o', options);
    
    if (!this.isInitialized() || !this.nativeModule) {
      debug('UdpModel not initialized or nativeModule not available. Attempting lazy init...');
      const initialized = await this.init(); // This will also log module details
      if (!initialized || !this.nativeModule) {
        throw new Error('UDPDirectModule is not available after attempting lazy initialization - cannot create socket');
      }
      debug('Lazy initialization successful during createSocket.');
    }
        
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
    
    // Create NativeEventEmitter for listening to events from native module
    const nativeEventEmitter = new NativeEventEmitter(NativeModules.UDPDirectModule);
    
    // Listen for message events from the native module
    const messageSubscription = nativeEventEmitter.addListener('message', (event) => {
      if (event && event.socketId === socketId && event.data) {
        try {
          // Convert data from base64 if needed
          let data: Uint8Array;
          if (typeof event.data === 'string') {
            data = Buffer.from(event.data, 'base64');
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
          
          socketEmitter.emit('message', data, remoteInfo);
        } catch (error) {
          debug(`Error processing message for socket ${socketId}: %o`, error);
        }
      }
    });
    
    // Listen for error events
    const errorSubscription = nativeEventEmitter.addListener('error', (event) => {
      if (event && event.socketId === socketId) {
        socketEmitter.emit('error', new Error(event.message || 'Unknown UDP socket error'));
      }
    });
    
    // Listen for close events
    const closeSubscription = nativeEventEmitter.addListener('close', (event) => {
      if (event && event.socketId === socketId) {
        // Clean up event listeners
        messageSubscription.remove();
        errorSubscription.remove();
        closeSubscription.remove();
        
        socketEmitter.emit('close');
        // Clean up socket reference
        this.sockets.delete(socketId);
      }
    });
    
    // Create the socket wrapper object
    const socket: UdpSocket = Object.assign(socketEmitter, {
      id: socketId,
      
      // Bind to a port and address
      bind: async (port: number, address?: string): Promise<void> => {
        const attemptBind = async (isRetry: boolean = false): Promise<void> => {
          debug(`Binding socket ${socketId} to ${address || '0.0.0.0'}:${port}${isRetry ? ' (retry)' : ''}`);
          try {
            await NativeModules.UDPDirectModule.bind(socketId, port, address || '0.0.0.0');
            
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
                  await NativeModules.UDPDirectModule.bind(socketId, port, address || '0.0.0.0');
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
          await NativeModules.UDPDirectModule.close(socketId);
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
          const nativeModule = NativeModules.UDPDirectModule;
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
              dataBytes = Buffer.from(data); // Assuming UTF-8 encoding for strings
            } else {
              dataBytes = data; // Assumed to be Uint8Array
            }

            debug(`Using nativeModule.send with base64 encoded data for raw data (size: ${dataBytes.length}).`);
            const base64Data = Buffer.from(dataBytes).toString('base64');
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
          await NativeModules.UDPDirectModule.setBroadcast(socketId, flag);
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
          if (typeof NativeModules.UDPDirectModule.setReuseAddr === 'function') {
            await NativeModules.UDPDirectModule.setReuseAddr(socketId, flag);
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
    if (Platform.OS === 'ios' && typeof NativeModules.UDPDirectModule.setReusePort === 'function') {
      (socket as any).setReusePort = async (flag: boolean): Promise<void> => {
        debug(`Setting port reuse flag to ${flag} for socket ${socketId}`);
        
        try {
          await NativeModules.UDPDirectModule.setReusePort(socketId, flag);
          debug(`Port reuse flag set to ${flag} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting port reuse flag for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set port reuse flag: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    // Add multicast support if available in the native module
    if (typeof NativeModules.UDPDirectModule.addMembership === 'function') {
      (socket as any).addMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Adding socket ${socketId} to multicast group ${multicastAddress}`);
        
        try {
          await NativeModules.UDPDirectModule.addMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} added to multicast group ${multicastAddress}`);
        } catch (error) {
          debug(`Error adding socket ${socketId} to multicast group: %o`, error);
          throw new Error(`Failed to add to multicast group: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }

    if (typeof NativeModules.UDPDirectModule.dropMembership === 'function') {
      (socket as any).dropMembership = async (multicastAddress: string, interfaceAddress: string = '0.0.0.0'): Promise<void> => {
        debug(`Removing socket ${socketId} from multicast group ${multicastAddress}`);
        
        try {
          await NativeModules.UDPDirectModule.dropMembership(socketId, multicastAddress, interfaceAddress);
          debug(`Socket ${socketId} removed from multicast group ${multicastAddress}`);
        } catch (error) {
          debug(`Error removing socket ${socketId} from multicast group: %o`, error);
          throw new Error(`Failed to drop from multicast group: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    if (typeof NativeModules.UDPDirectModule.setMulticastTTL === 'function') {
      (socket as any).setMulticastTTL = async (ttl: number): Promise<void> => {
        debug(`Setting multicast TTL to ${ttl} for socket ${socketId}`);
        
        try {
          await NativeModules.UDPDirectModule.setMulticastTTL(socketId, ttl);
          debug(`Multicast TTL set to ${ttl} for socket ${socketId}`);
        } catch (error) {
          debug(`Error setting multicast TTL for socket ${socketId}: %o`, error);
          throw new Error(`Failed to set multicast TTL: ${error instanceof Error ? error.message : String(error)}`);
        }
      };
    }
    
    if (typeof NativeModules.UDPDirectModule.setMulticastLoopback === 'function') {
      (socket as any).setMulticastLoopback = async (flag: boolean): Promise<void> => {
        debug(`Setting multicast loopback to ${flag} for socket ${socketId}`);
        
        try {
          await NativeModules.UDPDirectModule.setMulticastLoopback(socketId, flag);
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
    
    if (!this.initialized) {
      debug('UdpModel not initialized, nothing to shut down');
      return;
    }
    
    try {
      // Close all sockets
      const socketIds = Array.from(this.sockets.keys());
      
      for (const socketId of socketIds) {
        try {
          const socket = this.sockets.get(socketId);
          if (socket) {
            debug(`Closing socket ${socketId} during shutdown`);
            await socket.close();
          }
        } catch (error) {
          debug(`Error closing socket ${socketId} during shutdown: %o`, error);
          console.warn(`[UdpModel] Error closing socket ${socketId} during shutdown:`, error);
        }
      }
      
      // Clear all sockets
      this.sockets.clear();
      
      this.initialized = false;
      debug('UdpModel shutdown completed');
    } catch (error) {
      debug('Error during UdpModel shutdown: %o', error);
      console.error('[UdpModel] Error during shutdown:', error);
      throw error;
    }
  }

  /**
   * Get the count of active sockets
   */
  public getSocketCount(): number {
    return this.sockets.size;
  }

  /**
   * Diagnose socket issues - useful for debugging
   */
  public diagnoseSocket(socketId: number | string): Promise<string> {
    if (typeof NativeModules.UDPDirectModule?.diagnoseSocket !== 'function') {
      return Promise.resolve('Socket diagnostics not supported');
    }
    
    try {
      return NativeModules.UDPDirectModule.diagnoseSocket(socketId);
    } catch (error) {
      return Promise.resolve(`Error diagnosing socket: ${String(error)}`);
    }
  }

  /**
   * Force release a port from registry
   * This is a static method to ensure it can be called even if model initialization fails
   */
  public static async forceReleasePort(port: number): Promise<{ released: boolean; closedCount: number }> {
    if (typeof NativeModules.UDPDirectModule?.forciblyReleasePort === 'function') {
      try {
        debug(`Calling native forciblyReleasePort for port ${port}`);
        const result = await NativeModules.UDPDirectModule.forciblyReleasePort(port);
        debug(`Native forciblyReleasePort for port ${port} result: ${JSON.stringify(result)}`);
        
        // Check the actual structure returned by the native module
        if (result && typeof result.success === 'number') {
          if (result.success === 1) {
            // Assuming success: 1 means at least one socket was closed.
            // The native module doesn't provide an explicit closedCount in this structure.
            return { released: true, closedCount: 1 }; 
          } else {
            // Native module indicated failure (e.g., success: 0 or other)
            return { released: false, closedCount: 0 };
          }
        } else {
          console.warn(`[UdpModel] Native forciblyReleasePort for port ${port} returned unexpected result format:`, result);
          return { released: false, closedCount: 0 };
        }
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
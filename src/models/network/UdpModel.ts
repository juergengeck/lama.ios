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
  private eventListeners: any[] = []; // Array to hold DeviceEventEmitter listeners
  
  // CRITICAL: Add destruction safety flags to prevent crashes
  private isShuttingDown: boolean = false;
  private isDestroyed: boolean = false;
  private shutdownPromise: Promise<void> | null = null;
  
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
        // Platform-specific module loading
        this.nativeModule = NativeUDPDirectModule;
        
        if (!this.nativeModule) {
          console.warn('[UdpModel] Native UDPDirectModule not found. UDP functionality will be disabled.');
          this.initialized = false;
          return false;
        }

        // Remove old event listeners before adding new ones
        this.eventListeners.forEach(sub => sub.remove());
        this.eventListeners = [];

        // Use DeviceEventEmitter for the new architecture
        debug('Setting up global event listeners via DeviceEventEmitter');

        this.eventListeners.push(DeviceEventEmitter.addListener('message', (event: UdpMessageEvent) => {
          const socket = this.sockets.get(event.socketId);
          if (socket) {
            const dataBuffer = Buffer.from(event.data, 'base64');
            socket.emit('message', dataBuffer, { address: event.address, port: event.port, family: event.family, size: dataBuffer.length });
          }
        }));

        this.eventListeners.push(DeviceEventEmitter.addListener('error', (event: UdpErrorEvent) => {
          const socket = this.sockets.get(event.socketId);
          if (socket) {
            socket.emit('error', createError('EUDP', { message: event.error || event.message || 'Unknown native UDP error' }));
          }
        }));

        this.eventListeners.push(DeviceEventEmitter.addListener('close', (event: UdpCloseEvent) => {
          const socket = this.sockets.get(event.socketId);
          if (socket) {
            socket.emit('close');
          }
        }));
          
          this.initialized = true;
        debug('UdpModel initialized successfully with DeviceEventEmitter.');
          return true;

      } catch (error) {
        console.error('[UdpModel] CRITICAL: Initialization failed:', error);
        this.initialized = false;
        this.nativeModule = null;
        return false;
      } finally {
        this.initPromise = null;
      }
    })();
    
    return this.initPromise;
  }
  
  /**
   * Check if the UDP model is initialized
   */
  public isInitialized(): boolean {
    return this.initialized;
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
    if (!this.initialized || !this.nativeModule) {
      throw createError('EUDP', { message: 'UdpModel is not initialized, cannot create socket.' });
    }
    
    const socketIdObj = await this.nativeModule.createSocket(options);
    if (!socketIdObj || typeof socketIdObj.socketId !== 'string') {
        throw createError('EUDP', { message: `Failed to create native socket. Expected { socketId: string }, got ${JSON.stringify(socketIdObj)}` });
    }

    const socketId = socketIdObj.socketId;
    const socketWrapper = this.createSocketWrapper(socketId, options);
    this.sockets.set(socketId, socketWrapper);

    debug(`Socket created with ID: ${socketId}`);
    return socketWrapper;
  }
  
  private createSocketWrapper(socketId: string, options: UdpSocketOptions): UdpSocket {
    const socketWrapperInstance = new EventEmitter() as UdpSocket;
    socketWrapperInstance.id = socketId;
        
    // Socket state
    let addressInfo: { address: string; port: number; family: string } | null = null;
    
    // Bind the socket to a port and address
    socketWrapperInstance.bind = async (port: number, address: string = '0.0.0.0'): Promise<void> => {
    if (!this.nativeModule) {
        throw createError('EUDP', { message: 'Native module not available for bind' });
      }
      await this.nativeModule.bind(socketId, port, address);
      // After binding, update the address info
      const nativeAddressInfo = await this.nativeModule.address(socketId);
      if (nativeAddressInfo) {
          addressInfo = nativeAddressInfo;
      }
    };
    
    // Close the socket
    socketWrapperInstance.close = async (): Promise<void> => {
      if (!this.nativeModule) {
        // Don't throw if closing, just log
        console.warn('[UdpModel] Native module not available for close');
        return;
      }
      await this.nativeModule.close(socketId);
          this.sockets.delete(socketId);
      // No need to call releaseUDPManager here, as the wrapper does it
    };

    socketWrapperInstance.send = async (data: Uint8Array | string, port: number, address: string): Promise<void> => {
      if (!this.nativeModule) {
        throw createError('EUDP', { message: 'Native module not available for send' });
      }
      const base64Data = typeof data === 'string' ? Buffer.from(data).toString('base64') : Buffer.from(data).toString('base64');
      await this.nativeModule.send(socketId, base64Data, port, address);
    };

    socketWrapperInstance.setBroadcast = async (flag: boolean): Promise<void> => {
      if (!this.nativeModule) {
        throw createError('EUDP', { message: 'Native module not available for setBroadcast' });
      }
          await this.nativeModule.setBroadcast(socketId, flag);
    };

    socketWrapperInstance.addMembership = async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
        if (!this.nativeModule || typeof this.nativeModule.addMembership !== 'function') {
            throw createError('EUDP', { message: 'addMembership not supported by native module' });
        }
        await this.nativeModule.addMembership(socketId, multicastAddress, interfaceAddress || '');
    };

    socketWrapperInstance.dropMembership = async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
        if (!this.nativeModule || typeof this.nativeModule.dropMembership !== 'function') {
            throw createError('EUDP', { message: 'dropMembership not supported by native module' });
        }
        await this.nativeModule.dropMembership(socketId, multicastAddress, interfaceAddress || '');
    };
    
    socketWrapperInstance.address = (): { address: string; port: number; family: string } | null => {
        return addressInfo;
    };
    
    // All listeners are now handled globally by DeviceEventEmitter, so no need to add per-socket listeners here.

    return socketWrapperInstance;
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
    if (!this.checkSafeState()) {
      debug('Shutdown called on an unsafe or already destroyed instance');
      return this.shutdownPromise || Promise.resolve();
    }
    
      if (this.shutdownPromise) {
      debug('Shutdown already in progress, waiting for completion');
        return this.shutdownPromise;
    }
    
    this.isShuttingDown = true;
    debug('Shutting down UdpModel...');
    
    this.shutdownPromise = (async () => {
      try {
        if (this.nativeModule && typeof this.nativeModule.closeAllSockets === 'function') {
          debug('Closing all native sockets...');
          await this.nativeModule.closeAllSockets();
          debug('All native sockets closed.');
        }

        // Clear local socket references
        this.sockets.forEach(sock => sock.removeAllListeners());
        this.sockets.clear();
        
        // Clean up event listeners
        if (this.eventListeners.length > 0) {
          this.eventListeners.forEach(sub => sub.remove());
          this.eventListeners = [];
        }
        
        this.initialized = false;
        
      } catch (error) {
        debug('Error during UdpModel shutdown: %o', error);
        console.warn('[UdpModel] Error during shutdown:', error);
      } finally {
        this.isDestroyed = true;
        this.isShuttingDown = false;
        debug('UdpModel shutdown complete.');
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
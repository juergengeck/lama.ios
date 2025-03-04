/**
 * UdpModel - Manages UDP sockets and provides a consistent interface
 * 
 * This model centralizes the initialization and management of UDP functionality,
 * following the one.models pattern for consistency with other models.
 * It is designed to be a standalone module that can be used independently of QuicModel.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { NativeModules, NativeEventEmitter } from 'react-native';
import { EventEmitter } from 'events';
import { Buffer } from 'buffer';
import Debug from 'debug';
import { createTrackingPromise } from '@refinio/one.core/lib/util/promise';
import { createError } from '@refinio/one.core/lib/errors.js';

// Enable debug logging for UDP
Debug.enable('one:udp:*');
const debug = Debug('one:udp:model');

// Debug check for Buffer implementation
try {
  console.log('[UdpModel] Buffer implementation check:', {
    isBufferDefined: typeof Buffer !== 'undefined',
    bufferFromDefined: typeof Buffer.from === 'function',
    bufferIsBufferDefined: typeof Buffer.isBuffer === 'function'
  });
  
  // Test Buffer functionality
  const testBuffer = Buffer.from('test');
  console.log('[UdpModel] Buffer test successful:', {
    length: testBuffer.length,
    isBuffer: Buffer.isBuffer(testBuffer),
    base64: testBuffer.toString('base64')
  });
} catch (bufferError) {
  console.error('[UdpModel] Buffer initialization error:', bufferError);
}

/**
 * UDP Socket options
 */
export interface UdpSocketOptions {
  type?: 'udp4' | 'udp6';
  reuseAddr?: boolean;
  broadcast?: boolean;
  debug?: boolean;
  debugLabel?: string;
}

/**
 * UDP remote info (address info of sender/recipient)
 */
export interface UdpRemoteInfo {
  address: string;
  port: number;
  family: string;
  size: number;
}

/**
 * UDP Socket event types
 */
export type UdpSocketEventType = 
  | 'listening'
  | 'message'
  | 'error'
  | 'close';

/**
 * UDP Socket interface that extends EventEmitter methods
 */
export interface UdpSocket {
  id: number;
  options: UdpSocketOptions;
  _events: Record<string, any>;
  
  bind(port?: number, address?: string): Promise<void>;
  send(msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void>;
  close(): Promise<void>;
  addMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  dropMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  setBroadcast(flag: boolean): Promise<void>;
  address(): string | { address: string; port: number; family: string };
  
  on(event: string, listener: (...args: any[]) => void): this;
  once(event: string, listener: (...args: any[]) => void): this;
  addListener(event: string, listener: (...args: any[]) => void): this;
  removeListener(event: string, listener: (...args: any[]) => void): this;
  emit(event: string, ...args: any[]): boolean;
}

/**
 * UdpModel - Manages UDP sockets
 * 
 * This model centralizes the initialization and management of UDP functionality,
 * following the one.models pattern for consistency with other models.
 */
export class UdpModel extends Model {
  // Private properties
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _sockets: Map<string, UdpSocket> = new Map();
  private _nativeModule: any = null;
  private _eventEmitter: NativeEventEmitter | null = null;
  private _socketEventHandlers: Map<string, Array<[string, (...args: any[]) => void]>> = new Map();
  
  // Events
  public readonly onUdpReady = new OEvent<() => void>();
  public readonly onUdpError = new OEvent<(error: Error) => void>();
  
  // Singleton instance
  private static _instance: UdpModel | null = null;
  
  /**
   * Private constructor to enforce singleton pattern.
   * Use UdpModel.getInstance() instead of new UdpModel()
   */
  private constructor() {
    super();
    debug('Created UdpModel singleton instance');
    console.log('[UdpModel] Created singleton instance');
  }
  
  /**
   * Get the singleton instance of UdpModel
   */
  public static getInstance(): UdpModel {
    if (!UdpModel._instance) {
      UdpModel._instance = new UdpModel();
    }
    return UdpModel._instance;
  }
  
  /**
   * Initialize UDP functionality
   * 
   * This method initializes the UDP native module and sets up event handlers.
   * If already initialized, it returns immediately.
   */
  public async init(): Promise<void> {
    // Check if already initialized
    if (this._initialized) {
      debug('Already initialized');
      return;
    }
    
    // Check if already initializing
    if (this._initializing) {
      debug('Initialization already in progress');
      return;
    }
    
    this._initializing = true;
    debug('Initializing UDP functionality');
    console.log('[UdpModel] Initializing UDP functionality');
    
    try {
      // Detailed check if the native UDP module is available
      try {
        // Direct import to avoid dynamic import issues
        const { NativeModules } = require('react-native');
        
        // CRITICAL FIX: Safely check if UDPModule exists
        if (!NativeModules || !NativeModules.UDPModule) {
          console.error('[UdpModel] Native UDP module not found in NativeModules');
          console.log('[UdpModel] Available native modules:', Object.keys(NativeModules || {}).join(', '));
          throw new Error('Native UDP module not available');
        }
        
        this._nativeModule = NativeModules.UDPModule;
        
        // DIAGNOSTIC: Log the NativeModules structure
        console.log('[UdpModel] DIAGNOSTIC - NativeModules structure:', {
          hasNativeModules: !!NativeModules,
          availableModules: Object.keys(NativeModules),
          hasUdpModule: !!NativeModules.UDPModule
        });
        
        // DIAGNOSTIC: Log the UDPModule structure if available
        if (NativeModules.UDPModule) {
          try {
            console.log('[UdpModel] DIAGNOSTIC - UDPModule structure:', {
              moduleType: typeof NativeModules.UDPModule,
              methods: Object.keys(NativeModules.UDPModule),
              hasCreateSocket: typeof NativeModules.UDPModule.createSocket === 'function',
              createSocketType: typeof NativeModules.UDPModule.createSocket
            });
          } catch (logError) {
            console.error('[UdpModel] Error logging UDPModule structure:', logError);
          }
        }
        
        // Detailed validation of native module
        const validation = {
          hasNativeModules: !!NativeModules,
          hasUdpModule: !!this._nativeModule,
          udpModuleKeys: this._nativeModule ? Object.keys(this._nativeModule) : [],
          createMethodType: this._nativeModule ? typeof this._nativeModule.createSocket : 'undefined'
        };
        
        debug('Native UDP module validation: %o', validation);
        
        if (!this._nativeModule) {
          throw new Error('Native UDP module not available');
        }
        
        if (typeof this._nativeModule.createSocket !== 'function') {
          throw new Error('Native UDP module createSocket method not available');
        }
      } catch (error) {
        debug('Error accessing native UDP module: %o', error);
        console.error('[UdpModel] Error accessing native UDP module:', error);
        throw new Error(`Error accessing native UDP module: ${error instanceof Error ? error.message : String(error)}`);
      }
      
      // Create event emitter for native events
      this._eventEmitter = new NativeEventEmitter(this._nativeModule);
      
      // Set up event handlers
      this.setupEventHandlers();
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      
      // Emit the UDP ready event
      this.onUdpReady.emit();
      
      debug('UDP functionality initialized successfully');
      console.log('[UdpModel] UDP functionality initialized successfully');
    } catch (error) {
      this._initializing = false;
      debug('Initialization failed: %o', error);
      console.error('[UdpModel] Initialization failed:', error);
      
      // Emit error event
      this.onUdpError.emit(error instanceof Error ? error : new Error(String(error)));
      
      throw error;
    }
  }
  
  /**
   * Check if UDP functionality is initialized
   */
  public isInitialized(): boolean {
    return this._initialized;
  }
  
  /**
   * Set up event handlers for native events
   */
  private setupEventHandlers(): void {
    if (!this._eventEmitter) {
      debug('Event emitter not available, cannot set up event handlers');
      return;
    }
    
    debug('Setting up event handlers');
    
    // Handle data events from all sockets
    this._eventEmitter.addListener('udp-data', (event) => {
      const socketId = String(event.socketId);
      debug('Received udp-data event for socket %s', socketId);
      
      // Create a Buffer from the base64 data
      const data = Buffer.from(event.data, 'base64');
      
      // Create remote info
      const rinfo: UdpRemoteInfo = {
        address: event.address,
        port: event.port,
        family: event.family || 'IPv4',
        size: data.length
      };
      
      // Route the event to the appropriate socket
      this.routeEventToSocket(socketId, 'message', data, rinfo);
    });
    
    // Handle error events from all sockets
    this._eventEmitter.addListener('udp-error', (event) => {
      const socketId = String(event.socketId);
      debug('Received udp-error event for socket %s: %s', socketId, event.error);
      
      // Create an error object
      const error = createError('UDP error', { cause: event.error });
      
      // Route the event to the appropriate socket
      this.routeEventToSocket(socketId, 'error', error);
    });
    
    // Handle close events from all sockets
    this._eventEmitter.addListener('udp-close', (event) => {
      const socketId = String(event.socketId);
      debug('Received udp-close event for socket %s', socketId);
      
      // Route the event to the appropriate socket
      this.routeEventToSocket(socketId, 'close');
      
      // Remove the socket from our maps
      this._sockets.delete(socketId);
      this._socketEventHandlers.delete(socketId);
    });
    
    // Handle listening events from all sockets
    this._eventEmitter.addListener('udp-listening', (event) => {
      const socketId = String(event.socketId);
      debug('Received udp-listening event for socket %s', socketId);
      
      // Route the event to the appropriate socket
      this.routeEventToSocket(socketId, 'listening');
    });
    
    debug('Event handlers set up');
  }
  
  /**
   * Route an event to the appropriate socket
   */
  private routeEventToSocket(socketId: string, eventName: string, ...args: any[]): void {
    const socket = this._sockets.get(socketId);
    if (socket) {
      debug('Routing %s event to socket %s', eventName, socketId);
      socket.emit(eventName, ...args);
    } else {
      debug('Socket %s not found for %s event', socketId, eventName);
    }
  }
  
  /**
   * Create a UDP socket
   * 
   * This method creates a UDP socket with the specified options.
   * It returns a Socket object that can be used to send and receive data.
   * 
   * @param options - Socket options
   * @returns A Socket object
   * @throws Error if UDP is not initialized
   */
  public async createSocket(options: UdpSocketOptions = {}): Promise<UdpSocket> {
    // 1. First perform all validation checks before proceeding
    if (!this._initialized) {
      console.error('[UdpModel] Attempted to create socket before initialization');
      throw new Error('UDP functionality not initialized');
    }
    
    if (!this._nativeModule) {
      console.error('[UdpModel] Native module not available when creating socket');
      throw new Error('Native UDP module not available');
    }
    
    if (typeof this._nativeModule.createSocket !== 'function') {
      console.error('[UdpModel] Native module does not have createSocket method');
      throw new Error('Native UDP module createSocket method not available');
    }
    
    debug('Creating UDP socket with options %o', options);
    console.log('[UdpModel] Creating UDP socket with options:', options);
    
    // 2. Normalize options with defaults (outside of try-catch)
    const normalizedOptions: UdpSocketOptions = {
      type: 'udp4',
      reuseAddr: false,
      broadcast: false,
      debug: false,
      ...options
    };
    console.log('[UdpModel] Normalized options:', normalizedOptions);
    
    // 3. Create a simplified options object that's guaranteed to be serializable
    const simplifiedOptions = {
      type: normalizedOptions.type || 'udp4',
      reuseAddr: !!normalizedOptions.reuseAddr,
      broadcast: !!normalizedOptions.broadcast,
      debug: !!normalizedOptions.debug,
      debugLabel: normalizedOptions.debugLabel || 'udp'
    };
    console.log('[UdpModel] Simplified options for native module:', simplifiedOptions);
    
    // 4. Single try-catch for the socket creation process
    try {
      // Create the socket in the native module
      console.log('[UdpModel] Calling native module createSocket');
      const { promise, resolve, reject } = createTrackingPromise<string>();
      
      // Add timeout to prevent hanging if native module doesn't respond
      const SOCKET_CREATION_TIMEOUT = 10000; // 10 seconds timeout
      const timeoutId = setTimeout(() => {
        reject(new Error(`Socket creation timed out after ${SOCKET_CREATION_TIMEOUT}ms`));
      }, SOCKET_CREATION_TIMEOUT);
      
      // Determine if the native module uses callback or promise style
      if (this._nativeModule.createSocket.length >= 3) {
        // Callback style API
        this._nativeModule.createSocket(
          simplifiedOptions,
          (socketId: string) => {
            clearTimeout(timeoutId); // Clear the timeout
            console.log('[UdpModel] Socket created successfully, id:', socketId);
            resolve(socketId);
          },
          (error: string) => {
            clearTimeout(timeoutId); // Clear the timeout
            console.error('[UdpModel] Native createSocket error:', error);
            reject(new Error(error));
          }
        );
      } else {
        // Promise-based API
        this._nativeModule.createSocket(simplifiedOptions)
          .then((socketId: string) => {
            clearTimeout(timeoutId); // Clear the timeout
            console.log('[UdpModel] Socket created successfully, id:', socketId);
            resolve(socketId);
          })
          .catch((error: any) => {
            clearTimeout(timeoutId); // Clear the timeout
            console.error('[UdpModel] Native createSocket error:', error);
            reject(new Error(String(error)));
          });
      }
      
      console.log('[UdpModel] Awaiting socket creation promise');
      const socketId = await promise;
      debug('Socket created with ID %s', socketId);
      console.log('[UdpModel] Socket created with ID:', socketId);
      
      // Ensure socketId is a string for consistent handling
      const socketIdStr = String(socketId);
      console.log('[UdpModel] Using socket ID as string:', socketIdStr);
      
      // 5. Create the JavaScript socket wrapper
      console.log('[UdpModel] Creating JavaScript socket wrapper');
      const emitter = new EventEmitter();
      
      // 6. Create and store the socket in a single place
      const socket: UdpSocket = {
        id: parseInt(socketIdStr, 10),
        options: normalizedOptions,
        _events: {},
        
        // Socket methods (keeping just the method signatures for clarity)
        bind: async (port?: number, address?: string) => {
          return this.bind(socketIdStr, port || 0, address);
        },
        
        send: async (msg: Buffer | string | Uint8Array, port: number, address: string) => {
          // Validate message before sending
          if (msg === undefined) {
            const error = new Error('Cannot send undefined data');
            console.error('[UdpModel] CRITICAL ERROR: Attempt to send undefined data', {
              socketId: socketIdStr,
              port,
              address,
              stack: new Error().stack
            });
            throw error;
          }
          
          // Validate port
          if (typeof port !== 'number' || isNaN(port) || port <= 0 || port > 65535) {
            const error = new Error(`Invalid port for send: ${port}`);
            console.error('[UdpModel] CRITICAL ERROR: Invalid port for send', {
              socketId: socketIdStr,
              port,
              address,
              stack: new Error().stack
            });
            throw error;
          }
          
          // Validate address
          if (typeof address !== 'string' || address.trim() === '') {
            const error = new Error(`Invalid address for send: ${address}`);
            console.error('[UdpModel] CRITICAL ERROR: Invalid address for send', {
              socketId: socketIdStr,
              port,
              address,
              addressType: typeof address,
              stack: new Error().stack
            });
            throw error;
          }
          
          // Convert string to Buffer if needed
          let data: Buffer | string;
          if (typeof msg === 'string') {
            console.log('[UdpModel] Converting string to Buffer for send, length:', msg.length);
            data = Buffer.from(msg);
          } else if (msg instanceof Uint8Array && !(msg instanceof Buffer)) {
            // Convert Uint8Array to Buffer if needed
            data = Buffer.from(msg);
          } else {
            data = msg;
          }
          
          return this.send(socketIdStr, data, port, address);
        },
        
        close: async () => {
          return this.close(socketIdStr);
        },
        
        addMembership: async (multicastAddress: string, interfaceAddress?: string) => {
          // Not implemented yet - forward to appropriate method if it exists
          throw new Error('addMembership is not implemented');
        },
        
        dropMembership: async (multicastAddress: string, interfaceAddress?: string) => {
          // Not implemented yet - forward to appropriate method if it exists
          throw new Error('dropMembership is not implemented');
        },
        
        setBroadcast: async (flag: boolean) => {
          return this.setBroadcast(socketIdStr, flag);
        },
        
        address: () => {
          // Get address information from socket
          const { address, port, family } = this._sockets.get(socketIdStr)?._events.rinfo || {};
          if (address && port && family) {
            return { address, port, family };
          }
          return address || '0.0.0.0';
        },
        
        // Event methods
        on: (event: string, listener: (...args: any[]) => void) => {
          return this.addSocketListener(socketIdStr, event, listener, false) as any;
        },
        
        once: (event: string, listener: (...args: any[]) => void) => {
          return this.addSocketListener(socketIdStr, event, listener, true) as any;
        },
        
        addListener: (event: string, listener: (...args: any[]) => void) => {
          return this.addSocketListener(socketIdStr, event, listener, false) as any;
        },
        
        removeListener: (event: string, listener: (...args: any[]) => void) => {
          return this.removeSocketListener(socketIdStr, event, listener) as any;
        },
        
        emit: (event: string, ...args: any[]) => {
          if (this._socketEventHandlers.has(socketIdStr)) {
            const handlers = this._socketEventHandlers.get(socketIdStr) || [];
            const matchingHandlers = handlers.filter(([e]) => e === event);
            matchingHandlers.forEach(([, handler]) => handler(...args));
            return matchingHandlers.length > 0;
          }
          return false;
        }
      };
      
      // Store the socket for future reference
      this._sockets.set(socketIdStr, socket);
      
      return socket;
    } catch (error) {
      // Single catch for all errors during socket creation
      debug('Error creating UDP socket: %o', error);
      console.error('[UdpModel] Error creating UDP socket:', error);
      throw new Error(`Failed to create UDP socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Bind a socket to a port and address
   */
  private async bind(socketId: string, port: number = 0, address?: string): Promise<void> {
    debug('bind called with params: socketId=%s, port=%d, address=%s', socketId, port, address);
    console.log('[UdpModel] Binding socket:', { 
      socketId, 
      port, 
      address,
      addressType: typeof address,
      addressDefined: address !== undefined,
      addressEmpty: address === ''
    });
    
    // Validate parameters - ensure consistent type handling for socketId
    // Convert socketId to string if it's a number
    const socketIdStr = String(socketId);
    
    // Check if the socket exists in the map
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string:', numericIdStr);
        socketId = numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID for bind: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID for bind:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    if (port === undefined || port === null || typeof port !== 'number' || isNaN(port) || port < 0) {
      const error = new Error(`Invalid port for bind: ${port}`);
      console.error('[UdpModel] ERROR: Invalid port for bind:', { socketId, port });
      throw error;
    }
    
    // Validate address - if provided, it must be a non-empty string
    if (address !== undefined && (typeof address !== 'string' || address.trim() === '')) {
      const error = new Error(`Invalid address for bind: ${address}`);
      console.error('[UdpModel] ERROR: Invalid address for bind:', { 
        socketId, 
        port, 
        address,
        addressType: typeof address
      });
      throw error;
    }
    
    if (!this._nativeModule || typeof this._nativeModule.bind !== 'function') {
      const error = new Error('Native UDP module or bind method not available');
      console.error('[UdpModel] ERROR: Native module not available for bind operation');
      throw error;
    }
    
    try {
      // Add timeout to prevent hanging if native module doesn't respond
      const BIND_TIMEOUT = 5000; // 5 seconds timeout
      
      // Create a promise that will be rejected after the timeout
      const timeoutPromise = new Promise<void>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Bind operation timed out after ${BIND_TIMEOUT}ms`));
        }, BIND_TIMEOUT);
      });
      
      // Race the bind operation against the timeout
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          try {
            // Use default address only if address is undefined (not if it's an empty string)
            const bindAddress = address === undefined ? '0.0.0.0' : address;
            console.log('[UdpModel] Using bind address:', bindAddress);
            
            // Log the exact parameters we're passing to the native module
            const socketIdNum = parseInt(socketIdStr, 10);
            
            console.log('[UdpModel] Calling native bind with params:', {
              socketIdStr,
              socketIdNum,
              port,
              bindAddress,
              socketIdStrType: typeof socketIdStr,
              socketIdNumType: typeof socketIdNum,
              portType: typeof port,
              bindAddressType: typeof bindAddress
            });
            
            // Ensure all parameters are valid
            if (isNaN(socketIdNum)) {
              throw new Error(`Invalid socketId for native bind: ${socketIdStr} (cannot be parsed to a number)`);
            }
            
            if (typeof port !== 'number' || isNaN(port) || port < 0) {
              throw new Error(`Invalid port for native bind: ${port}`);
            }
            
            if (typeof bindAddress !== 'string' || bindAddress.trim() === '') {
              throw new Error(`Invalid address for native bind: ${bindAddress}`);
            }
            
            // Call the native module's bind method with the validated parameters
            // The native module returns a promise, so we can directly use it
            this._nativeModule.bind(socketIdNum, port, bindAddress)
              .then(() => resolve())
              .catch((error: any) => reject(error instanceof Error ? error : new Error(String(error))));
          } catch (e) {
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        }),
        timeoutPromise
      ]);
      
      debug('Bind operation completed successfully');
      console.log('[UdpModel] Socket bound successfully:', { socketId: socketIdStr, port, address });
    } catch (error) {
      debug('Error in bind operation: %o', error);
      console.error('[UdpModel] Error binding socket:', { socketId, port, address, error });
      throw error;
    }
  }
  
  /**
   * Send data from a socket
   */
  private async send(socketId: string, msg: Buffer | string, port: number, address: string): Promise<void> {
    debug('send called with params: socketId=%s, msgType=%s, msgDefined=%s, port=%d, address=%s', 
          socketId, 
          typeof msg, 
          msg !== undefined ? 'yes' : 'no',
          port, 
          address);
    
    // DIAGNOSTIC: Log detailed information about the message parameter
    console.log('[UdpModel] DIAGNOSTIC - Send parameters:', {
      socketId,
      msgType: typeof msg,
      msgDefined: msg !== undefined,
      msgIsBuffer: Buffer.isBuffer(msg),
      msgLength: msg !== undefined ? (typeof msg === 'string' ? msg.length : (Buffer.isBuffer(msg) ? msg.length : 'unknown')) : 'undefined',
      port,
      portType: typeof port,
      address,
      addressType: typeof address
    });
    
    // If msg is undefined, log an error and reject early with a more helpful message
    if (msg === undefined) {
      const error = new Error('UdpModel.send received undefined data to send');
      console.error('[UdpModel] ERROR: Attempt to send undefined data:', {
        socketId,
        port,
        address,
        stackTrace: new Error().stack
      });
      throw error;
    }
    
    // Check port is a valid number in the valid range for UDP ports
    if (port === undefined || port === null || typeof port !== 'number' || isNaN(port) || port <= 0 || port > 65535) {
      const error = new Error(`UdpModel.send received invalid port: ${port}`);
      console.error('[UdpModel] ERROR: Invalid port:', {
        socketId,
        port,
        portType: typeof port,
        address
      });
      throw error;
    }
    
    // Check address is a valid string
    if (address === undefined || address === null || typeof address !== 'string' || address.trim() === '') {
      const error = new Error(`UdpModel.send received invalid address: ${address}`);
      console.error('[UdpModel] ERROR: Invalid address:', {
        socketId,
        port,
        address,
        addressType: typeof address
      });
      throw error;
    }
    
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    let validSocketId = socketIdStr;
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string for send:', numericIdStr);
        validSocketId = numericIdStr;
      } else {
        const error = new Error(`UdpModel.send called with invalid socket ID: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    // Ensure the native module is available
    if (!this._nativeModule || typeof this._nativeModule.send !== 'function') {
      const error = new Error('Native UDP module or send method not available');
      console.error('[UdpModel] ERROR: Native module not available for send operation');
      throw error;
    }
    
    try {
      // Convert message to base64 string if it's a Buffer or string
      let base64Data: string;
      
      if (Buffer.isBuffer(msg)) {
        base64Data = msg.toString('base64');
        debug('Converted buffer to base64 string, length: %d', base64Data.length);
        console.log('[UdpModel] Converted buffer to base64 string, length:', base64Data.length);
      } else if (typeof msg === 'string') {
        // For strings, we need to convert to Buffer first, then to base64
        const buffer = Buffer.from(msg);
        base64Data = buffer.toString('base64');
        debug('Converted string to base64 string, length: %d', base64Data.length);
        console.log('[UdpModel] Converted string to base64 string, original length:', msg.length, 'base64 length:', base64Data.length);
      } else {
        const error = new Error(`Unsupported message type: ${typeof msg}`);
        console.error('[UdpModel] ERROR: Unsupported message type:', typeof msg);
        throw error;
      }
      
      // Convert socketId to number as required by the native module
      const socketIdNum = parseInt(validSocketId, 10);
      
      if (isNaN(socketIdNum)) {
        throw new Error(`Invalid socketId for native send: ${validSocketId} (cannot be parsed to a number)`);
      }
      
      console.log('[UdpModel] Calling native send with params:', {
        socketIdStr: validSocketId,
        socketIdNum,
        dataLength: base64Data.length,
        port,
        address
      });
      
      // Add timeout to prevent hanging if native module doesn't respond
      const SEND_TIMEOUT = 5000; // 5 seconds timeout
      
      // Create a promise that will be rejected after the timeout
      const timeoutPromise = new Promise<void>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Send operation timed out after ${SEND_TIMEOUT}ms`));
        }, SEND_TIMEOUT);
      });
      
      // Race the send operation against the timeout
      await Promise.race([
        this._nativeModule.send(socketIdNum, base64Data, port, address),
        timeoutPromise
      ]);
      
      debug('Send operation completed successfully');
      console.log('[UdpModel] Send operation completed successfully');
    } catch (error) {
      debug('Error in send operation: %o', error);
      console.error('[UdpModel] Error in send operation:', error);
      throw error;
    }
  }
  
  /**
   * Close a socket
   */
  private async close(socketId: string): Promise<void> {
    debug('Closing socket %s', socketId);
    console.log('[UdpModel] Closing socket:', socketId);
    
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    let validSocketId = socketIdStr;
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string for close:', numericIdStr);
        validSocketId = numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID for close: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID for close:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    if (!this._nativeModule || typeof this._nativeModule.close !== 'function') {
      const error = new Error('Native UDP module or close method not available');
      console.error('[UdpModel] ERROR: Native module not available for close operation');
      throw error;
    }
    
    const { promise, resolve, reject } = createTrackingPromise<void>();
    
    try {
      // Convert socketId to number as required by the native module
      const socketIdNum = parseInt(validSocketId, 10);
      
      if (isNaN(socketIdNum)) {
        throw new Error(`Invalid socketId for native close: ${validSocketId} (cannot be parsed to a number)`);
      }
      
      console.log('[UdpModel] Calling native close with params:', {
        socketIdStr: validSocketId,
        socketIdNum
      });
      
      // Call the native module's close method with the numeric socketId
      await this._nativeModule.close(socketIdNum);
      
      // Remove the socket from our map
      this._sockets.delete(validSocketId);
      console.log('[UdpModel] Socket closed successfully:', validSocketId);
      resolve();
    } catch (error) {
      console.error('[UdpModel] Error closing socket:', { socketId: validSocketId, error });
      reject(error instanceof Error ? error : new Error(String(error)));
    }
    
    return promise;
  }
  
  /**
   * Set the broadcast flag for a socket
   */
  private async setBroadcast(socketId: string, flag: boolean): Promise<void> {
    debug('Setting broadcast for socket %s to %s', socketId, flag);
    console.log('[UdpModel] Setting broadcast for socket:', { socketId, flag });
    
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    let validSocketId = socketIdStr;
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string for setBroadcast:', numericIdStr);
        validSocketId = numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID for setBroadcast: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID for setBroadcast:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    if (!this._nativeModule || typeof this._nativeModule.setBroadcast !== 'function') {
      const error = new Error('Native UDP module or setBroadcast method not available');
      console.error('[UdpModel] ERROR: Native module not available for setBroadcast operation');
      throw error;
    }
    
    const { promise, resolve, reject } = createTrackingPromise<void>();
    
    try {
      // Convert socketId to number as required by the native module
      const socketIdNum = parseInt(validSocketId, 10);
      
      if (isNaN(socketIdNum)) {
        throw new Error(`Invalid socketId for native setBroadcast: ${validSocketId} (cannot be parsed to a number)`);
      }
      
      console.log('[UdpModel] Calling native setBroadcast with params:', {
        socketIdStr: validSocketId,
        socketIdNum,
        flag
      });
      
      // Call the native module's setBroadcast method with the numeric socketId
      await this._nativeModule.setBroadcast(socketIdNum, flag);
      
      console.log('[UdpModel] Broadcast set successfully:', { socketId: validSocketId, flag });
      resolve();
    } catch (error) {
      console.error('[UdpModel] Error setting broadcast:', { socketId: validSocketId, flag, error });
      reject(error instanceof Error ? error : new Error(String(error)));
    }
    
    return promise;
  }
  
  /**
   * Add a listener for a socket event
   */
  private addSocketListener(socketId: string, event: string, listener: (...args: any[]) => void, once: boolean): UdpSocket {
    debug('Adding %s listener for event %s on socket %s', once ? 'once' : 'on', event, socketId);
    
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    let validSocketId = socketIdStr;
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string for addSocketListener:', numericIdStr);
        validSocketId = numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID for addSocketListener: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID for addSocketListener:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    // Get the socket
    const socket = this._sockets.get(validSocketId);
    
    if (!socket) {
      throw new Error(`Socket not found for ID: ${validSocketId}`);
    }
    
    // Initialize the handlers array if it doesn't exist
    if (!this._socketEventHandlers.has(validSocketId)) {
      this._socketEventHandlers.set(validSocketId, []);
    }
    
    // Create a wrapper function that will be called when the event is emitted
    const handler = (...args: any[]) => {
      listener(...args);
      
      // If this is a once listener, remove it after it's called
      if (once) {
        this.removeSocketListener(validSocketId, event, listener);
      }
    };
    
    // Store the listener and handler
    this._socketEventHandlers.get(validSocketId)?.push([event, handler]);
    
    return socket;
  }
  
  /**
   * Remove a listener for a socket event
   */
  private removeSocketListener(socketId: string, event: string, listener: (...args: any[]) => void): UdpSocket {
    debug('Removing listener for event %s on socket %s', event, socketId);
    
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    let validSocketId = socketIdStr;
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string for removeSocketListener:', numericIdStr);
        validSocketId = numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID for removeSocketListener: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID for removeSocketListener:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    // Get the socket
    const socket = this._sockets.get(validSocketId);
    
    if (!socket) {
      throw new Error(`Socket not found for ID: ${validSocketId}`);
    }
    
    // Remove the listener
    if (this._socketEventHandlers.has(validSocketId)) {
      const handlers = this._socketEventHandlers.get(validSocketId) || [];
      const index = handlers.findIndex(([e, h]) => e === event && h === listener);
      
      if (index !== -1) {
        handlers.splice(index, 1);
      }
    }
    
    return socket;
  }
  
  /**
   * Shut down UDP functionality
   * 
   * This method closes all sockets and cleans up resources.
   */
  public async shutdown(): Promise<void> {
    if (!this._initialized) {
      debug('Not initialized, nothing to shut down');
      return;
    }
    
    debug('Shutting down UDP functionality');
    console.log('[UdpModel] Shutting down UDP functionality');
    
    try {
      // Close all sockets
      const closePromises: Promise<void>[] = [];
      for (const [socketId, socket] of this._sockets.entries()) {
        debug('Closing socket %s during shutdown', socketId);
        closePromises.push(socket.close());
      }
      
      // Wait for all sockets to close
      await Promise.all(closePromises);
      
      // Clear all maps
      this._sockets.clear();
      this._socketEventHandlers.clear();
      
      // Clear module references
      this._nativeModule = null;
      this._eventEmitter = null;
      
      // Mark as not initialized
      this._initialized = false;
      
      debug('UDP functionality shut down successfully');
      console.log('[UdpModel] UDP functionality shut down successfully');
    } catch (error) {
      debug('Error during shutdown: %o', error);
      console.error('[UdpModel] Error during shutdown:', error);
      throw error;
    }
  }
  
  /**
   * Ensure the singleton instance is initialized
   * This can be called from anywhere to make sure the UDP manager exists
   */
  public static async ensureInitialized(): Promise<UdpModel> {
    const instance = UdpModel.getInstance();
    
    // Check if already initialized
    if (instance._initialized) {
      debug('Already initialized, returning instance');
      return instance;
    }
    
    // If already initializing, wait for it to complete
    if (instance._initializing) {
      debug('Initialization in progress, waiting...');
      
      // Wait for initialization to complete or timeout after 10 seconds
      await new Promise<void>((resolve) => {
        // Set a timeout in case initialization takes too long
        const timeout = setTimeout(() => {
          console.warn('[UdpModel] ensureInitialized: Waited too long for initialization to complete');
          resolve();
        }, 10000);
        
        // Create listeners using the proper OEvent.listen() method
        const readyUnlisten = instance.onUdpReady.listen(() => {
          clearTimeout(timeout);
          resolve();
        });
        
        const errorUnlisten = instance.onUdpError.listen(() => {
          clearTimeout(timeout);
          resolve();
        });
        
        // Clean up listeners when done
        setTimeout(() => {
          readyUnlisten();
          errorUnlisten();
        }, 10100);
      });
      
      return instance;
    }
    
    // Not initialized or initializing, so initialize
    try {
      await instance.init();
    } catch (error) {
      console.error('[UdpModel] ensureInitialized: Initialization failed:', error);
      // Continue and return the instance even if initialization failed
      // This prevents repeated initialization attempts
    }
    
    return instance;
  }
} 
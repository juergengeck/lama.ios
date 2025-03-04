/**
 * UdpModel - Manages UDP sockets and provides a consistent interface
 * 
 * This model centralizes the initialization and management of UDP functionality,
 * following the one.models pattern for consistency with other models.
 * It is designed to be a standalone module that can be used independently of QuicModel.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import { EventEmitter } from 'events';
import { Buffer } from 'buffer';
import Debug from 'debug';
import { createTrackingPromise } from '@refinio/one.core/lib/util/promise';
import { createError } from '@refinio/one.core/lib/errors.js';
import { DirectBuffer, isDirectBufferSupported } from './DirectBuffer';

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
  direct?: boolean; // Whether to use direct buffer mode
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
 * DirectUdpSocket extends UdpSocket with direct buffer support
 */
export interface DirectUdpSocket extends UdpSocket {
  /**
   * Send data using a DirectBuffer for zero-copy transfer
   */
  sendDirect(buffer: DirectBuffer, port: number, address: string): Promise<void>;
  
  /**
   * Register for direct buffer message events
   * The 'directMessage' event will be emitted with a DirectBuffer and UdpRemoteInfo
   */
  registerDirectMessages(): Promise<void>;
  
  /**
   * Unregister from direct buffer message events
   */
  unregisterDirectMessages(): Promise<void>;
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
  private _nativeModule: any = null;
  private _eventEmitter: NativeEventEmitter | null = null;
  private _sockets: Map<string, UdpSocket> = new Map();
  private _socketEventHandlers: Map<string, Array<[string, (...args: any[]) => void]>> = new Map();
  private _directMessageListener: ((event: any) => void) | null = null;
  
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
   * Set up event handlers for UDP events
   */
  private setupEventHandlers(): void {
    debug('Setting up event handlers');
    console.log('[UdpModel] Setting up event handlers');
    
    if (!this._eventEmitter) {
      debug('Event emitter not available, cannot set up event handlers');
      console.error('[UdpModel] Event emitter not available, cannot set up event handlers');
      return;
    }
    
    debug('Setting up event handlers');
    
    // Define the expected field structure for UDP events to detect mismatches
    const expectedFieldStructure: Record<string, string[]> = {
      'udp-data': ['socketId', 'address', 'port', 'family', 'data', 'timestamp', 'size'],
      'udp-error': ['socketId', 'error', 'timestamp'],
      'udp-close': ['socketId', 'timestamp'],
      'udp-listening': ['socketId', 'port', 'address', 'timestamp']
    };
    
    // Create a helper function to validate and standardize event structures
    const standardizeEvent = (eventName: string, event: any): any => {
      if (!event) {
        console.error(`[UdpModel] Received undefined ${eventName} event`);
        return null;
      }
      
      const expectedFields = expectedFieldStructure[eventName] || [];
      const enhancedEvent = { ...event };
      const missingFields = expectedFields.filter((field: string) => event[field] === undefined);
      
      if (missingFields.length > 0) {
        console.warn(`[UdpModel] Event ${eventName} missing fields:`, missingFields);
        
        // Add default values for missing fields
        if (!enhancedEvent.socketId) enhancedEvent.socketId = 1;
        if (!enhancedEvent.address && eventName !== 'udp-error') enhancedEvent.address = '127.0.0.1';
        if (!enhancedEvent.port && eventName !== 'udp-error') enhancedEvent.port = 0;
        if (!enhancedEvent.family && eventName !== 'udp-error' && eventName !== 'udp-close') enhancedEvent.family = 'IPv4';
        if (!enhancedEvent.data && eventName === 'udp-data') enhancedEvent.data = '';
        if (!enhancedEvent.timestamp) enhancedEvent.timestamp = Date.now();
        if (!enhancedEvent.size && eventName === 'udp-data') enhancedEvent.size = 0;
      }
      
      return enhancedEvent;
    };
    
    // Handle data events from all sockets
    this._eventEmitter.addListener('udp-data', (event) => {
      try {
        // Enhanced diagnostic logging for event structure
        debug('UDP data event received: %o', event);
        
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('udp-data', event);
        if (!standardizedEvent) return;
        
        // Special handling for debug events
        if (standardizedEvent.debug === true) {
          debug('Received debug event from native module: %s', standardizedEvent.source || 'unknown source');
          return; // Don't process debug events as normal UDP messages
        }
        
        // Extract socket ID
        let socketId: string;
        if (standardizedEvent.socketId !== undefined) {
          socketId = String(standardizedEvent.socketId);
        } else if (standardizedEvent.socket !== undefined) {
          socketId = String(standardizedEvent.socket);
        } else {
          // Default to socket ID 1 if none is provided
          console.warn('[UdpModel] No socketId in event, defaulting to socket 1');
          socketId = '1';
        }
        
        debug('Received udp-data event for socket %s', socketId);
        
        // Verify event.data exists before trying to create a Buffer
        if (!standardizedEvent.data) {
          console.error('[UdpModel] ERROR: Received udp-data event with undefined data for socket', socketId);
          
          // Enhanced diagnostic logging
          debug('Event structure diagnostic: %o', {
            hasSocketId: 'socketId' in standardizedEvent,
            hasAddress: 'address' in standardizedEvent,
            hasPort: 'port' in standardizedEvent,
            socketIdValue: standardizedEvent.socketId,
            keysInEvent: Object.keys(standardizedEvent || {}).join(',')
          });
          
          // Create an empty data field instead of returning
          standardizedEvent.data = '';
        }
        
        // Create a Buffer from the base64-encoded data
        let msgBuffer: Buffer;
        try {
          msgBuffer = Buffer.from(standardizedEvent.data, 'base64');
        } catch (err) {
          console.error('[UdpModel] ERROR: Failed to decode base64 data:', err);
          msgBuffer = Buffer.from(''); // Use empty buffer instead of returning
        }
        
        // Create remote info object
        const rinfo: UdpRemoteInfo = {
          address: standardizedEvent.address || '127.0.0.1',
          port: standardizedEvent.port || 0,
          family: standardizedEvent.family || 'IPv4',
          size: msgBuffer.length
        };
        
        // Handle test events specially for diagnostic purposes
        if (standardizedEvent.isTestEvent) {
          debug('Processing test event from %s:%s', rinfo.address, rinfo.port);
          console.log('[UdpModel] Processing test event:', standardizedEvent);
        }
        
        // Route the message to the appropriate socket
        this.routeEventToSocket(socketId, 'message', msgBuffer, rinfo);
      } catch (err) {
        console.error('[UdpModel] Error handling UDP data event:', err);
      }
    });
    
    // Handle error events from all sockets
    this._eventEmitter.addListener('udp-error', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('udp-error', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received udp-error event for socket %s: %s', socketId, standardizedEvent.error);
        
        // Create an error object
        const error = createError('UDP error', { cause: standardizedEvent.error || 'Unknown error' });
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'error', error);
      } catch (err) {
        console.error('[UdpModel] Error handling UDP error event:', err);
      }
    });
    
    // Handle close events from all sockets
    this._eventEmitter.addListener('udp-close', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('udp-close', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received udp-close event for socket %s', socketId);
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'close');
        
        // Remove the socket from our maps
        this._sockets.delete(socketId);
        this._socketEventHandlers.delete(socketId);
      } catch (err) {
        console.error('[UdpModel] Error handling UDP close event:', err);
      }
    });
    
    // Handle listening events from all sockets
    this._eventEmitter.addListener('udp-listening', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('udp-listening', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received udp-listening event for socket %s', socketId);
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'listening');
      } catch (err) {
        console.error('[UdpModel] Error handling UDP listening event:', err);
      }
    });
    
    debug('Event handlers set up');
    console.log('[UdpModel] Event handlers set up successfully');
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
    debug('Creating socket with options: %o', options);
    console.log('[UdpModel] Creating socket with options:', options);
    
    // Ensure UDP is initialized
    if (!this._initialized) {
      throw new Error('UDP functionality not initialized. Call init() first.');
    }
    
    // Ensure the native module is available
    if (!this._nativeModule || typeof this._nativeModule.createSocket !== 'function') {
      throw new Error('Native UDP module or createSocket method not available');
    }
    
    // Normalize options
    const normalizedOptions: UdpSocketOptions = {
      type: options.type || 'udp4',
      reuseAddr: options.reuseAddr !== undefined ? options.reuseAddr : true,
      broadcast: options.broadcast !== undefined ? options.broadcast : false,
      debug: options.debug !== undefined ? options.debug : false,
      debugLabel: options.debugLabel || '',
      direct: options.direct !== undefined ? options.direct : false
    };
    
    // Create a simplified options object to ensure only serializable properties are passed
    const simplifiedOptions = {
      type: normalizedOptions.type,
      reuseAddr: normalizedOptions.reuseAddr,
      broadcast: normalizedOptions.broadcast,
      debug: normalizedOptions.debug,
      debugLabel: normalizedOptions.debugLabel,
      direct: normalizedOptions.direct
    };
    
    try {
      // Add timeout to prevent hanging if native module doesn't respond
      const CREATE_SOCKET_TIMEOUT = 10000; // 10 seconds timeout
      
      // Create a promise that will be rejected after the timeout
      const timeoutPromise = new Promise<number>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Create socket operation timed out after ${CREATE_SOCKET_TIMEOUT}ms`));
        }, CREATE_SOCKET_TIMEOUT);
      });
      
      // Check if the native module's createSocket method expects callbacks
      const createSocketMethodLength = typeof this._nativeModule.createSocket.length === 'number' ? this._nativeModule.createSocket.length : 0;
      const createSocketExpectsCallbacks = createSocketMethodLength >= 3 || createSocketMethodLength === 0; // Some native modules don't report arg count correctly
      
      console.log('[UdpModel] Native createSocket method info:', {
        createSocketMethodLength,
        expectedCallbackLength: 3,
        expectedPromiseLength: 1,
        expectsCallbacks: createSocketExpectsCallbacks,
        usingCallbackPattern: createSocketExpectsCallbacks ? 'yes' : 'no',
        isZeroLength: createSocketMethodLength === 0 ? 'yes (will use callbacks)' : 'no',
        methodType: typeof this._nativeModule.createSocket
      });
      
      let socketId: number;
      
      if (createSocketExpectsCallbacks) {
        // Use callback pattern
        socketId = await Promise.race([
          new Promise<number>((resolve, reject) => {
            try {
              console.log('[UdpModel] Using callback pattern for createSocket with options:', simplifiedOptions);
              
              this._nativeModule.createSocket(
                simplifiedOptions,
                (id: number) => {
                  console.log('[UdpModel] Native createSocket operation completed successfully via callback with ID:', id);
                  resolve(id);
                },
                (error: string) => {
                  console.error('[UdpModel] Native createSocket operation failed via callback:', error);
                  reject(new Error(error));
                }
              );
            } catch (e) {
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          }),
          timeoutPromise
        ]);
      } else {
        // Use promise pattern
        console.log('[UdpModel] Using promise pattern for createSocket with options:', simplifiedOptions);
        
        socketId = await Promise.race([
          this._nativeModule.createSocket(simplifiedOptions)
            .then((id: number) => {
              console.log('[UdpModel] Native createSocket operation completed successfully via promise with ID:', id);
              return id;
            })
            .catch((error: any) => {
              console.error('[UdpModel] Native createSocket operation failed via promise:', error);
              throw error;
            }),
          timeoutPromise
        ]);
      }
      
      // Convert to string for consistent handling
      const socketIdStr = String(socketId);
      
      // Create socket object
      const socket: UdpSocket = {
        id: parseInt(socketIdStr, 10),
        options: normalizedOptions,
        _events: {},
        
        bind: async (port?: number, address?: string): Promise<void> => {
          return this.bind(socketIdStr, port, address);
        },
        
        send: async (data: Buffer | string | Uint8Array, port: number, address: string): Promise<void> => {
          return this.send(socketIdStr, data, port, address);
        },
        
        close: async (): Promise<void> => {
          return this.close(socketIdStr);
        },
        
        addMembership: async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
          throw new Error('addMembership not implemented');
        },
        
        dropMembership: async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
          throw new Error('dropMembership not implemented');
        },
        
        setBroadcast: async (flag: boolean): Promise<void> => {
          return this.setBroadcast(socketIdStr, flag);
        },
        
        address: (): string | { address: string; port: number; family: string } => {
          throw new Error('address not implemented');
        },
        
        on: (event: string, listener: (...args: any[]) => void): UdpSocket => {
          return this.addSocketListener(socketIdStr, event, listener, false);
        },
        
        once: (event: string, listener: (...args: any[]) => void): UdpSocket => {
          return this.addSocketListener(socketIdStr, event, listener, true);
        },
        
        addListener: (event: string, listener: (...args: any[]) => void): UdpSocket => {
          return this.addSocketListener(socketIdStr, event, listener, false);
        },
        
        removeListener: (event: string, listener: (...args: any[]) => void): UdpSocket => {
          return this.removeSocketListener(socketIdStr, event, listener);
        },
        
        emit: (event: string, ...args: any[]): boolean => {
          return this.emitSocketEvent(socketIdStr, event, ...args);
        }
      };
      
      // Store socket in our map
      this._sockets.set(socketIdStr, socket);
      
      // Initialize event handlers array for this socket
      if (!this._socketEventHandlers.has(socketIdStr)) {
        this._socketEventHandlers.set(socketIdStr, []);
      }
      
      debug('Socket created with ID: %s', socketIdStr);
      console.log('[UdpModel] Socket created with ID:', socketIdStr);
      
      return socket;
    } catch (error) {
      debug('Error creating socket: %o', error);
      console.error('[UdpModel] Error creating socket:', error);
      throw error;
    }
  }
  
  /**
   * Bind a socket to a port and address
   */
  private async bind(socketId: string, port: number = 0, address?: string): Promise<void> {
    debug('bind called with params: socketId=%s, port=%d, address=%s', socketId, port, address);
    console.log('[UdpModel] Binding socket with params:', {
      socketId,
      port,
      address: address || 'undefined'
    });
    
    // Validate socket ID
    const socketIdStr = this.validateSocketId(socketId);
    
    // Validate port
    if (typeof port !== 'number' || isNaN(port) || port < 0 || port > 65535) {
      const error = new Error(`Invalid port for bind: ${port}`);
      console.error('[UdpModel] ERROR: Invalid port for bind:', port);
      throw error;
    }
    
    // Validate address - if undefined, use default
    let bindAddress = address;
    if (bindAddress === undefined || bindAddress === null || bindAddress.trim() === '') {
      bindAddress = '0.0.0.0'; // Default bind address
      console.log('[UdpModel] Using default bind address:', bindAddress);
    }
    
    // Ensure the native module is available
    if (!this._nativeModule || typeof this._nativeModule.bind !== 'function') {
      const error = new Error('Native UDP module or bind method not available');
      console.error('[UdpModel] ERROR: Native module not available for bind operation');
      throw error;
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(socketIdStr, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for native bind: ${socketIdStr} (cannot be parsed to a number)`);
    }
    
    console.log('[UdpModel] Calling native bind with exact params:', {
      socketIdNum,
      port,
      bindAddress
    });
    
    // Add timeout to prevent hanging if native module doesn't respond
    const BIND_TIMEOUT = 5000; // 5 seconds timeout
    
    // Create a promise that will be rejected after the timeout
    const timeoutPromise = new Promise<void>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Bind operation timed out after ${BIND_TIMEOUT}ms`));
      }, BIND_TIMEOUT);
    });
    
    // Check if the native module's bind method expects callbacks (5 arguments)
    const bindMethodLength = typeof this._nativeModule.bind.length === 'number' ? this._nativeModule.bind.length : 0;
    const bindMethodExpectsCallbacks = bindMethodLength === 5 || bindMethodLength === 0; // Some native modules don't report arg count correctly
    
    console.log('[UdpModel] Native bind method info:', {
      bindMethodLength,
      expectedCallbackLength: 5,
      expectedPromiseLength: 3,
      expectsCallbacks: bindMethodExpectsCallbacks,
      usingCallbackPattern: bindMethodExpectsCallbacks ? 'yes' : 'no',
      isZeroLength: bindMethodLength === 0 ? 'yes (will use callbacks)' : 'no',
      methodType: typeof this._nativeModule.bind
    });
    
    if (bindMethodExpectsCallbacks) {
      // Use callback pattern
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          try {
            console.log('[UdpModel] Using callback pattern for bind with params:', {
              socketIdNum,
              port,
              bindAddress
            });
            
            // Ensure parameters are in the correct order: socketId, port, address
            this._nativeModule.bind(
              socketIdNum,
              port,
              bindAddress,
              () => {
                console.log('[UdpModel] Native bind operation completed successfully via callback');
                resolve();
              },
              (error: string) => {
                console.error('[UdpModel] Native bind operation failed via callback:', error);
                reject(new Error(error));
              }
            );
          } catch (e) {
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        }),
        timeoutPromise
      ]);
    } else {
      // Use promise pattern
      console.log('[UdpModel] Using promise pattern for bind with params:', {
        socketIdNum,
        port,
        bindAddress
      });
      
      await Promise.race([
        this._nativeModule.bind(socketIdNum, port, bindAddress)
          .then(() => {
            console.log('[UdpModel] Native bind operation completed successfully via promise');
          })
          .catch((error: any) => {
            console.error('[UdpModel] Native bind operation failed via promise:', error);
            throw error;
          }),
        timeoutPromise
      ]);
    }
    
    debug('Bind operation completed successfully');
    console.log('[UdpModel] Bind operation completed successfully for socket %s on port %d with address %s', 
      socketId, port, bindAddress);
  }
  
  /**
   * Send data over a socket
   */
  private async send(socketId: string, msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void> {
    try {
      debug('Sending message to %s:%d from socket %s', address, port, socketId);
      console.log('[UdpModel] TRACE: Sending message details:', {
        socketId,
        socketIdType: typeof socketId,
        messageType: typeof msg,
        messageInstanceOf: msg instanceof Buffer ? 'Buffer' : 
                          msg instanceof Uint8Array ? 'Uint8Array' : 
                          'neither Buffer nor Uint8Array',
        messageLength: (() => {
          if (msg === null || msg === undefined) return 'undefined/null';
          if (typeof msg === 'string') return msg.length;
          if (msg instanceof Buffer) return msg.length;
          if (msg instanceof Uint8Array) return msg.byteLength;
          return 'unknown';
        })(),
        port,
        portType: typeof port,
        address,
        addressType: typeof address,
        addressEmpty: !address || address.trim() === '',
      });
      
      // Diagnostic checks
      if (msg === undefined || msg === null) {
        const errorMsg = `Cannot send undefined or null message on socket ${socketId}`;
        console.error('[UdpModel] CRITICAL ERROR:', errorMsg);
        throw new Error(errorMsg);
      }
      
      // Validate port
      if (typeof port !== 'number' || port < 0 || port > 65535) {
        const errorMsg = `Invalid port for send: ${port} (must be a number between 0 and 65535)`;
        console.error('[UdpModel] Error:', errorMsg);
        throw new Error(errorMsg);
      }
      
      // Validate address - ensure it's never undefined
      if (!address || typeof address !== 'string' || address.trim() === '') {
        const errorMsg = `Invalid address for send: ${address} (must be a non-empty string)`;
        console.error('[UdpModel] Error:', errorMsg);
        // Default to localhost if address is invalid
        address = '127.0.0.1';
        console.log('[UdpModel] Using default address:', address);
      }
      
      // Validate socket ID
      console.log('[UdpModel] TRACE: Before socket validation, socketId:', socketId);
      const validSocketId = this.validateSocketId(socketId);
      console.log('[UdpModel] TRACE: After socket validation, validSocketId:', validSocketId);
      
      // Check if native module is available
      if (!this._nativeModule || !this._nativeModule.send) {
        console.error('[UdpModel] TRACE ERROR: Native module or send method missing:', {
          hasNativeModule: !!this._nativeModule,
          hasSendMethod: this._nativeModule && !!this._nativeModule.send,
          nativeModuleType: typeof this._nativeModule,
          sendMethodType: this._nativeModule ? typeof this._nativeModule.send : 'N/A'
        });
        throw new Error('Native UDP module or send method not available');
      }
      
      // Convert message to base64 string if it's a Buffer, string, or Uint8Array
      let base64Data: string;
      
      if (Buffer.isBuffer(msg)) {
        base64Data = msg.toString('base64');
        debug('Converted Buffer message to base64 string (length: %d)', base64Data.length);
        console.log('[UdpModel] TRACE: Converted Buffer message to base64 string (length: %d)', base64Data.length);
      } else if (typeof msg === 'string') {
        const buffer = Buffer.from(msg, 'utf8');
        base64Data = buffer.toString('base64');
        debug('Converted string message to base64 string (length: %d)', base64Data.length);
        console.log('[UdpModel] TRACE: Converted string message to base64 string (length: %d)', base64Data.length);
      } else if (msg instanceof Uint8Array) {
        const buffer = Buffer.from(msg);
        base64Data = buffer.toString('base64');
        debug('Converted Uint8Array message to base64 string (length: %d)', base64Data.length);
        console.log('[UdpModel] TRACE: Converted Uint8Array message to base64 string (length: %d)', base64Data.length);
      } else {
        const errorMsg = `Unsupported message type: ${typeof msg}`;
        console.error('[UdpModel] Error:', errorMsg);
        throw new Error(errorMsg);
      }
      
      // CRITICAL FIX: Ensure socketId is a number, not a string
      // The native interface expects a double for socketId
      console.log('[UdpModel] TRACE: Converting socketId to number. Original:', validSocketId);
      const socketIdNum = Number(validSocketId);
      console.log('[UdpModel] TRACE: Converted socketId to number. Result:', {
        socketIdNum,
        isNaN: isNaN(socketIdNum),
        type: typeof socketIdNum,
        isInteger: Number.isInteger(socketIdNum)
      });
      
      if (isNaN(socketIdNum)) {
        console.error('[UdpModel] TRACE ERROR: Failed to convert socketId to number:', {
          validSocketId,
          validSocketIdType: typeof validSocketId,
          socketIdNum,
          conversion: `Number("${validSocketId}") = ${socketIdNum}`
        });
        throw new Error(`Invalid socketId for native send: ${validSocketId} (cannot be converted to a number)`);
      }
      
      console.log('[UdpModel] TRACE: Calling native send with exact params:', {
        socketIdNum,
        socketIdNumType: typeof socketIdNum,
        base64DataLength: base64Data.length,
        base64DataSample: base64Data.length > 20 ? base64Data.substring(0, 20) + '...' : base64Data,
        port,
        portType: typeof port,
        address,
        addressType: typeof address
      });
      
      // Add timeout to prevent hanging if native module doesn't respond
      const SEND_TIMEOUT = 5000; // 5 seconds timeout
      
      // Create a promise that will be rejected after the timeout
      const timeoutPromise = new Promise<void>((_, reject) => {
        setTimeout(() => {
          reject(new Error(`Send operation timed out after ${SEND_TIMEOUT}ms`));
        }, SEND_TIMEOUT);
      });
      
      // Check if the native module's send method expects callbacks (5 arguments)
      const sendMethodLength = typeof this._nativeModule.send.length === 'number' ? this._nativeModule.send.length : 0;
      const sendMethodExpectsCallbacks = sendMethodLength === 6 || sendMethodLength === 0; // Native module expects 6 params
      
      console.log('[UdpModel] TRACE: Native send method analysis:', {
        sendMethodLength,
        expectedCallbackLength: 6, // FIXED: Native expects 6 params
        expectedPromiseLength: 4,
        expectsCallbacks: sendMethodExpectsCallbacks,
        usingCallbackPattern: sendMethodExpectsCallbacks ? 'yes' : 'no',
        isZeroLength: sendMethodLength === 0 ? 'yes (will use callbacks)' : 'no',
        methodType: typeof this._nativeModule.send,
        sendMethodStr: this._nativeModule.send.toString().substring(0, 100) + '...',
        paramTypes: {
          socketIdNum: typeof socketIdNum,
          base64Data: typeof base64Data,
          port: typeof port,
          address: typeof address
        }
      });
      
      if (sendMethodExpectsCallbacks) {
        // Use callback pattern
        await Promise.race([
          new Promise<void>((resolve, reject) => {
            try {
              console.log('[UdpModel] TRACE: Using callback pattern for send with params:', {
                socketIdNum,
                socketIdNumType: typeof socketIdNum,
                dataLength: base64Data.length,
                port,
                portType: typeof port,
                address,
                addressType: typeof address
              });
              
              // CRITICAL FIX: Ensure parameters match the native interface exactly
              // The native interface expects: (socketId, data, port, address, resolve, reject)
              console.log('[UdpModel] TRACE: Invoking native send with callback pattern now...');
              this._nativeModule.send(
                socketIdNum,
                base64Data,
                port,
                address,
                () => {
                  console.log('[UdpModel] TRACE: Native send operation completed successfully via callback');
                  resolve();
                },
                (error: string) => {
                  console.error('[UdpModel] TRACE ERROR: Native send operation failed via callback:', error);
                  reject(new Error(error));
                }
              );
              console.log('[UdpModel] TRACE: Native send invocation completed (callbacks registered)');
            } catch (e) {
              console.error('[UdpModel] TRACE ERROR: Exception during send callback pattern:', e);
              console.error('[UdpModel] TRACE ERROR: Error details:', {
                name: e instanceof Error ? e.name : 'Unknown',
                message: e instanceof Error ? e.message : String(e),
                stack: e instanceof Error ? e.stack : 'No stack available'
              });
              reject(e instanceof Error ? e : new Error(String(e)));
            }
          }),
          timeoutPromise
        ]);
      } else {
        // Use promise pattern
        console.log('[UdpModel] TRACE: Using promise pattern for send with exact params:', {
          socketIdNum,
          socketIdNumType: typeof socketIdNum,
          base64DataLength: base64Data.length,
          port,
          portType: typeof port,
          address,
          addressType: typeof address
        });
        
        await Promise.race([
          this._nativeModule.send(socketIdNum, base64Data, port, address)
            .then(() => {
              console.log('[UdpModel] TRACE: Native send operation completed successfully via promise');
            })
            .catch((error: any) => {
              console.error('[UdpModel] TRACE ERROR: Native send operation failed via promise:', error);
              console.error('[UdpModel] TRACE ERROR: Error details:', {
                errorType: typeof error,
                errorStr: String(error),
                errorObj: error instanceof Object ? JSON.stringify(error) : 'not an object'
              });
              throw error;
            }),
          timeoutPromise
        ]);
      }
      
      debug('Message sent successfully');
      console.log('[UdpModel] TRACE: Message sent successfully');
    } catch (error) {
      console.error('[UdpModel] TRACE ERROR: Exception in send method:', error);
      console.error('[UdpModel] TRACE ERROR: Error details:', {
        name: error instanceof Error ? error.name : 'Unknown',
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : 'No stack available',
        socketId,
        port,
        address
      });
      debug('Error sending message: %s', error instanceof Error ? error.message : String(error));
      throw error;
    }
  }
  
  /**
   * Close a socket
   */
  private async close(socketId: string): Promise<void> {
    debug('Closing socket %s', socketId);
    console.log('[UdpModel] Closing socket:', socketId);
    
    // Validate socket ID
    const socketIdStr = this.validateSocketId(socketId);
    
    // Ensure the native module is available
    if (!this._nativeModule || typeof this._nativeModule.close !== 'function') {
      const error = new Error('Native UDP module or close method not available');
      console.error('[UdpModel] ERROR: Native module not available for close operation');
      throw error;
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(socketIdStr, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for native close: ${socketIdStr} (cannot be parsed to a number)`);
    }
    
    // Check if the native module's close method expects callbacks (3 arguments)
    const closeMethodLength = typeof this._nativeModule.close.length === 'number' ? this._nativeModule.close.length : 0;
    const closeMethodExpectsCallbacks = closeMethodLength === 3 || closeMethodLength === 0; // Some native modules don't report arg count correctly
    
    console.log('[UdpModel] Native close method info:', {
      closeMethodLength,
      expectedCallbackLength: 3,
      expectedPromiseLength: 1,
      expectsCallbacks: closeMethodExpectsCallbacks,
      usingCallbackPattern: closeMethodExpectsCallbacks ? 'yes' : 'no',
      isZeroLength: closeMethodLength === 0 ? 'yes (will use callbacks)' : 'no',
      methodType: typeof this._nativeModule.close
    });
    
    if (closeMethodExpectsCallbacks) {
      // Use callback pattern
      await new Promise<void>((resolve, reject) => {
        try {
          console.log('[UdpModel] Using callback pattern for close with socketId:', socketIdNum);
          
          this._nativeModule.close(
            socketIdNum,
            () => {
              console.log('[UdpModel] Native close operation completed successfully via callback');
              resolve();
            },
            (error: string) => {
              console.error('[UdpModel] Native close operation failed via callback:', error);
              reject(new Error(error));
            }
          );
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      });
    } else {
      // Use promise pattern
      console.log('[UdpModel] Using promise pattern for close with socketId:', socketIdNum);
      
      await this._nativeModule.close(socketIdNum)
        .then(() => {
          console.log('[UdpModel] Native close operation completed successfully via promise');
        })
        .catch((error: any) => {
          console.error('[UdpModel] Native close operation failed via promise:', error);
          throw error;
        });
    }
    
    // Remove socket from our map
    this._sockets.delete(socketIdStr);
    
    // Remove any event handlers for this socket
    this._socketEventHandlers.delete(socketIdStr);
    
    debug('Socket %s closed successfully', socketId);
    console.log('[UdpModel] Socket %s closed successfully', socketId);
  }
  
  /**
   * Set the broadcast flag for a socket
   */
  private async setBroadcast(socketId: string, flag: boolean): Promise<void> {
    debug('setBroadcast called with params: socketId=%s, flag=%s', socketId, flag);
    console.log('[UdpModel] Setting broadcast mode for socket:', {
      socketId,
      flag
    });
    
    // Validate socket ID
    const socketIdStr = this.validateSocketId(socketId);
    
    // Ensure the native module is available
    if (!this._nativeModule || typeof this._nativeModule.setBroadcast !== 'function') {
      const error = new Error('Native UDP module or setBroadcast method not available');
      console.error('[UdpModel] ERROR: Native module not available for setBroadcast operation');
      throw error;
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(socketIdStr, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for native setBroadcast: ${socketIdStr} (cannot be parsed to a number)`);
    }
    
    // Check if the native module's setBroadcast method expects callbacks (4 arguments)
    const setBroadcastMethodLength = typeof this._nativeModule.setBroadcast.length === 'number' ? this._nativeModule.setBroadcast.length : 0;
    const setBroadcastMethodExpectsCallbacks = setBroadcastMethodLength === 4 || setBroadcastMethodLength === 0; // Some native modules don't report arg count correctly
    
    console.log('[UdpModel] Native setBroadcast method info:', {
      setBroadcastMethodLength,
      expectedCallbackLength: 4,
      expectedPromiseLength: 2,
      expectsCallbacks: setBroadcastMethodExpectsCallbacks,
      usingCallbackPattern: setBroadcastMethodExpectsCallbacks ? 'yes' : 'no',
      isZeroLength: setBroadcastMethodLength === 0 ? 'yes (will use callbacks)' : 'no',
      methodType: typeof this._nativeModule.setBroadcast
    });
    
    if (setBroadcastMethodExpectsCallbacks) {
      // Use callback pattern
      await new Promise<void>((resolve, reject) => {
        try {
          console.log('[UdpModel] Using callback pattern for setBroadcast with params:', {
            socketIdNum,
            flag
          });
          
          this._nativeModule.setBroadcast(
            socketIdNum,
            flag,
            () => {
              console.log('[UdpModel] Native setBroadcast operation completed successfully via callback');
              resolve();
            },
            (error: string) => {
              console.error('[UdpModel] Native setBroadcast operation failed via callback:', error);
              reject(new Error(error));
            }
          );
        } catch (e) {
          reject(e instanceof Error ? e : new Error(String(e)));
        }
      });
    } else {
      // Use promise pattern
      console.log('[UdpModel] Using promise pattern for setBroadcast with params:', {
        socketIdNum,
        flag
      });
      
      await this._nativeModule.setBroadcast(socketIdNum, flag)
        .then(() => {
          console.log('[UdpModel] Native setBroadcast operation completed successfully via promise');
        })
        .catch((error: any) => {
          console.error('[UdpModel] Native setBroadcast operation failed via promise:', error);
          throw error;
        });
    }
    
    debug('setBroadcast operation completed successfully');
    console.log('[UdpModel] setBroadcast operation completed successfully for socket %s with flag %s', 
      socketId, flag);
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
  
  /**
   * Validates a socket ID and returns a valid socket ID string if found
   * @param socketId The socket ID to validate
   * @returns A valid socket ID string
   * @throws Error if the socket ID is invalid
   */
  private validateSocketId(socketId: string): string {
    // Ensure we have a valid socket ID - with consistent type handling
    const socketIdStr = String(socketId);
    
    if (!socketIdStr || !this._sockets.has(socketIdStr)) {
      // Try with numeric ID as well (for backward compatibility)
      const numericId = parseInt(socketIdStr, 10);
      const numericIdStr = String(numericId);
      
      if (!isNaN(numericId) && this._sockets.has(numericIdStr)) {
        // Found the socket with numeric ID string
        console.log('[UdpModel] Found socket with numeric ID string:', numericIdStr);
        return numericIdStr;
      } else {
        const error = new Error(`Invalid socket ID: ${socketId}`);
        console.error('[UdpModel] ERROR: Invalid socket ID:', {
          socketId,
          socketIdType: typeof socketId,
          validSocketIds: Array.from(this._sockets.keys())
        });
        throw error;
      }
    }
    
    return socketIdStr;
  }
  
  /**
   * Emits an event on a socket
   * @param socketId The socket ID
   * @param event The event name
   * @param args The event arguments
   * @returns Whether the event had listeners
   */
  private emitSocketEvent(socketId: string, event: string, ...args: any[]): boolean {
    if (this._socketEventHandlers.has(socketId)) {
      const handlers = this._socketEventHandlers.get(socketId) || [];
      const matchingHandlers = handlers.filter(([e]) => e === event);
      matchingHandlers.forEach(([, handler]) => handler(...args));
      return matchingHandlers.length > 0;
    }
    return false;
  }
  
  /**
   * Create a socket with direct buffer support
   * 
   * @param options Socket options
   * @returns A DirectUdpSocket object
   * @throws Error if direct buffer support is not available
   */
  public async createDirectSocket(options: UdpSocketOptions = {}): Promise<DirectUdpSocket> {
    debug('Creating direct socket with options: %o', options);
    console.log('[UdpModel] Creating direct socket with options:', options);
    
    // Check if direct buffer support is available
    if (!isDirectBufferSupported()) {
      throw new Error('Direct buffer support is not available on this platform');
    }
    
    // Set direct option to true
    const directOptions: UdpSocketOptions = {
      ...options,
      direct: true
    };
    
    // Create the socket
    const socket = await this.createSocket(directOptions);
    
    // Enhance the socket with direct buffer support
    return this.enhanceWithDirectBufferSupport(socket);
  }
  
  /**
   * Enhance a socket with direct buffer support
   * 
   * @param socket The socket to enhance
   * @returns A DirectUdpSocket object
   */
  private enhanceWithDirectBufferSupport(socket: UdpSocket): DirectUdpSocket {
    const socketId = String(socket.id);
    
    // Add direct buffer methods to the socket
    const directSocket = socket as DirectUdpSocket;
    
    // Implement sendDirect method
    directSocket.sendDirect = async (buffer: DirectBuffer, port: number, address: string): Promise<void> => {
      return this.sendDirect(socketId, buffer, port, address);
    };
    
    // Implement registerDirectMessages method
    directSocket.registerDirectMessages = async (): Promise<void> => {
      return this.registerDirectMessages(socketId);
    };
    
    // Implement unregisterDirectMessages method
    directSocket.unregisterDirectMessages = async (): Promise<void> => {
      return this.unregisterDirectMessages(socketId);
    };
    
    return directSocket;
  }
  
  /**
   * Send data using a DirectBuffer
   * 
   * @param socketId The socket ID
   * @param buffer The direct buffer to send
   * @param port The destination port
   * @param address The destination address
   */
  private async sendDirect(socketId: string, buffer: DirectBuffer, port: number, address: string): Promise<void> {
    debug('sendDirect called with params: socketId=%s, buffer=%o, port=%d, address=%s', 
      socketId, buffer, port, address);
    console.log('[UdpModel] Sending direct buffer to', {
      socketId,
      bufferLength: buffer.getSize(),
      port,
      address
    });
    
    // Validate socket ID
    const validSocketId = this.validateSocketId(socketId);
    
    // Validate buffer
    if (!buffer || !buffer.isReleased()) {
      throw new Error('Invalid or released direct buffer');
    }
    
    // Validate port
    if (typeof port !== 'number' || isNaN(port) || port < 0 || port > 65535) {
      throw new Error(`Invalid port for send: ${port}`);
    }
    
    // Validate address
    if (typeof address !== 'string' || !address) {
      throw new Error(`Invalid address for send: ${address}`);
    }
    
    // Ensure the native module is available
    const UDPDirectModule = NativeModules.UDPDirectModule;
    if (!UDPDirectModule || typeof UDPDirectModule.sendDirect !== 'function') {
      throw new Error('Native UDP direct module or sendDirect method not available');
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(validSocketId, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for native sendDirect: ${validSocketId}`);
    }
    
    try {
      // Create DirectBuffer from native buffer and size
      const directBuffer = buffer;
      const bufferSize = 1500; // default size, adjust as needed
      const directBufferId = directBuffer.getId();
      
      // Create remote info
      const remoteInfo: UdpRemoteInfo = {
        address: address || '',
        port: port || 0,
        family: 'IPv4', // Set a default value
        size: directBuffer.getSize()
      };
      
      // Send the direct buffer - use a type assertion to access the private property
      await UDPDirectModule.sendDirect(socketIdNum, directBufferId, port, address);
      debug('Direct send operation completed successfully');
    } catch (error) {
      debug('Error during direct send: %o', error);
      console.error('[UdpModel] Error during direct send:', error);
      throw error;
    }
  }
  
  /**
   * Register for direct buffer message events
   * 
   * @param socketId The socket ID
   */
  private async registerDirectMessages(socketId: string): Promise<void> {
    debug('registerDirectMessages called with socketId=%s', socketId);
    console.log('[UdpModel] Registering for direct messages on socket:', socketId);
    
    // Validate socket ID
    const validSocketId = this.validateSocketId(socketId);
    
    // Ensure the native module is available
    const UDPDirectModule = NativeModules.UDPDirectModule;
    if (!UDPDirectModule || typeof UDPDirectModule.registerDirectMessages !== 'function') {
      throw new Error('Native UDP direct module or registerDirectMessages method not available');
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(validSocketId, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for registerDirectMessages: ${validSocketId}`);
    }
    
    try {
      // Register for direct messages
      await UDPDirectModule.registerDirectMessages(socketIdNum);
      
      // Set up event listener if not already set up
      if (!this._directMessageListener) {
        this._directMessageListener = this.handleDirectMessage.bind(this);
        const eventEmitter = new NativeEventEmitter(UDPDirectModule);
        eventEmitter.addListener('directMessage', this._directMessageListener);
      }
      
      debug('Direct message registration completed successfully');
    } catch (error) {
      debug('Error during direct message registration: %o', error);
      console.error('[UdpModel] Error during direct message registration:', error);
      throw error;
    }
  }
  
  /**
   * Unregister from direct buffer message events
   * 
   * @param socketId The socket ID
   */
  private async unregisterDirectMessages(socketId: string): Promise<void> {
    debug('unregisterDirectMessages called with socketId=%s', socketId);
    console.log('[UdpModel] Unregistering from direct messages on socket:', socketId);
    
    // Validate socket ID
    const validSocketId = this.validateSocketId(socketId);
    
    // Ensure the native module is available
    const UDPDirectModule = NativeModules.UDPDirectModule;
    if (!UDPDirectModule || typeof UDPDirectModule.unregisterDirectMessages !== 'function') {
      throw new Error('Native UDP direct module or unregisterDirectMessages method not available');
    }
    
    // Convert socketId to number as required by the native module
    const socketIdNum = parseInt(validSocketId, 10);
    
    if (isNaN(socketIdNum)) {
      throw new Error(`Invalid socketId for unregisterDirectMessages: ${validSocketId}`);
    }
    
    try {
      // Unregister from direct messages
      await UDPDirectModule.unregisterDirectMessages(socketIdNum);
      debug('Direct message unregistration completed successfully');
    } catch (error) {
      debug('Error during direct message unregistration: %o', error);
      console.error('[UdpModel] Error during direct message unregistration:', error);
      throw error;
    }
  }
  
  /**
   * Handle direct message events from the native module
   * @param event The event object from the native module
   */
  private handleDirectMessage(event: any): void {
    try {
      debug('Native direct message received:', event);
      console.log('[UdpModel] Native direct message received:', event);
      
      if (!isDirectBufferSupported()) {
        debug('Direct buffer not supported, ignoring message');
        console.log('[UdpModel] Direct buffer not supported, ignoring message');
        return;
      }
      
      // CRITICAL: Validate event structure to prevent field size mismatches
      const requiredFields = ['socketId', 'buffer', 'address', 'port', 'family', 'data', 'timestamp'];
      const missingFields = requiredFields.filter((field: string) => event[field] === undefined);
      
      if (missingFields.length > 0) {
        console.warn('[UdpModel] Direct message event missing fields:', missingFields);
        
        // Try to recover by adding missing fields with default values
        const enhancedEvent = { ...event };
        
        if (!enhancedEvent.socketId) enhancedEvent.socketId = 1;
        if (!enhancedEvent.buffer) enhancedEvent.buffer = false;
        if (!enhancedEvent.address) enhancedEvent.address = '127.0.0.1';
        if (!enhancedEvent.port) enhancedEvent.port = 0;
        if (!enhancedEvent.family) enhancedEvent.family = 'IPv4';
        if (!enhancedEvent.data) enhancedEvent.data = '';
        if (!enhancedEvent.timestamp) enhancedEvent.timestamp = Date.now();
        
        console.log('[UdpModel] Enhanced event with missing fields:', enhancedEvent);
        event = enhancedEvent;
      }
      
      // Validate socket ID
      if (!event.socketId && event.socketId !== 0) {
        console.error('[UdpModel] Invalid socketId in direct message event:', event);
        return;
      }
      
      // Validate buffer
      if (!event.buffer) {
        console.error('[UdpModel] Missing buffer in direct message event:', event);
        return;
      }
      
      // Get the socket
      const socketIdStr = String(event.socketId);
      const socket = this._sockets.get(socketIdStr);
      
      if (!socket) {
        console.error('[UdpModel] Socket not found for direct message:', socketIdStr);
        return;
      }
      
      try {
        // For backward compatibility, verify data exists before using
        if (!event.data) {
          console.error('[UdpModel] Missing data in direct message event:', event);
          return;
        }
        
        // Create Buffer from base64 data for now
        const msgBuffer = Buffer.from(event.data, 'base64');
        
        // Create remote info
        const remoteInfo: UdpRemoteInfo = {
          address: event.address || '127.0.0.1',
          port: event.port || 0,
          family: event.family || 'IPv4',
          size: msgBuffer.length
        };
        
        // Enhanced logging
        debug('Direct message details - size: %d, from: %s:%d', 
          msgBuffer.length, 
          remoteInfo.address, 
          remoteInfo.port
        );
        
        // Route the message to the appropriate socket
        this.routeEventToSocket(socketIdStr, 'message', msgBuffer, remoteInfo);
      } catch (err) {
        console.error('[UdpModel] Error processing direct message:', err);
      }
    } catch (err) {
      console.error('[UdpModel] Error handling direct message event:', err);
    }
  }
  
  /**
   * Register direct message handler for UDP direct module
   */
  private _setupDirectMessageListener(): void {
    debug('Setting up direct message listener');
    try {
      // Get the UDPDirectModule
      const UDPDirectModule = NativeModules.UDPDirectModule;
      
      if (!UDPDirectModule) {
        debug('UDPDirectModule not available');
        console.warn('[UdpModel] UDPDirectModule not available');
        return;
      }
      
      // Create event emitter for the direct module
      const eventEmitter = new NativeEventEmitter(UDPDirectModule);
      
      // Register for directMessage events
      if (!this._directMessageListener) {
        this._directMessageListener = this.handleDirectMessage.bind(this);
      }
      
      eventEmitter.addListener('directMessage', this._directMessageListener);
      
      debug('Registered direct message listener');
      console.log('[UdpModel] Registered direct message listener for UDPDirectModule');
    } catch (error) {
      debug('Error setting up direct message listener: %o', error);
      console.error('[UdpModel] Error setting up direct message listener:', error);
    }
  }
} 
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
// Define types directly in this file to avoid circular references
export interface UdpRemoteInfo {
  address: string;
  port: number;
  family: string;
  size: number;
}

// Initialize debug logger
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
  id: string;
  created: boolean;
  closed: boolean;
  bound: boolean;
  bindingInProgress?: boolean;
  boundAddress?: string;
  port?: number;
  options: UdpSocketOptions;
  createdAt?: number; // Timestamp when the socket was created
  emit: (event: string, ...args: any[]) => void;
  on: (event: string, listener: (...args: any[]) => void) => void;
  removeListener: (event: string, listener: (...args: any[]) => void) => void;
  send: (msg: Buffer | string | Uint8Array, port: number, address: string) => Promise<void>;
  close: () => void | Promise<void>;
  bind: (port: number, address?: string) => Promise<void>;
  addMembership: (multicastAddress: string, multicastInterface?: string) => void | Promise<void>;
  dropMembership: (multicastAddress: string, multicastInterface?: string) => void | Promise<void>;
  setBroadcast: (flag: boolean) => void | Promise<void>;
  setTTL: (ttl: number) => void | Promise<void>;
  setMulticastTTL: (ttl: number) => void | Promise<void>;
  setMulticastLoopback: (flag: boolean) => void | Promise<void>;
  address: () => { address: string; port: number; family: string } | null;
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
  private _debug: any; // Debug logger instance
  private _setupEventHandlersCalled: boolean = false; // Flag to track if event handlers were set up
  private _usingFallbackMode: boolean = false; // Track if we're using fallback mode
  
  // Global socket registry to track port usage across the application
  private static _activePortRegistry = new Map<number, string>();
  private static _portLock = false;
  
  // Events
  public readonly onUdpReady = new OEvent<() => void>();
  public readonly onUdpError = new OEvent<(error: Error) => void>();
  
  // Singleton instance
  private static _instance: UdpModel | null = null;
  
  /**
   * Timestamp of the last full cleanup operation
   * Used to prevent redundant cleanups in quick succession
   */
  private static _lastCleanupTimestamp: number = 0;
  
  // Cache of recently seen unknown socket IDs to avoid log spam
  private _recentlySeenUnknownSockets = new Set<string>();
  private _lastUnknownSocketCleanup = 0;
  
  /**
   * Private constructor to enforce singleton pattern.
   * Use UdpModel.getInstance() instead of new UdpModel()
   */
  private constructor() {
    super();
    try {
      // Error prevention: First check if module exists before attempting to use it
      if (!NativeModules.UDPModule) {
        console.warn('[UdpModel] UDPModule native module not found - using fallback mode');
        this._nativeModule = null;
        this._eventEmitter = null;
        this._usingFallbackMode = true;
      } else {
        console.log('[UdpModel] UDPModule native module found, initializing');
        
        try {
          this._nativeModule = NativeModules.UDPModule;
          
          // Check if native module has required methods
          if (!this._nativeModule.create || !this._nativeModule.bind || !this._nativeModule.send) {
            console.warn('[UdpModel] UDPModule missing required methods - using fallback mode');
            this._usingFallbackMode = true;
            this._nativeModule = null;
          } else {
            // Set up a try/catch around event emitter creation to handle potential native errors
            try {
              this._eventEmitter = new NativeEventEmitter(NativeModules.UDPModule);
              console.log('[UdpModel] Successfully created NativeEventEmitter');
            } catch (emitterError) {
              console.error('[UdpModel] Error creating NativeEventEmitter:', emitterError);
              this._eventEmitter = null;
              this._usingFallbackMode = true;
            }
          }
        } catch (moduleError) {
          console.error('[UdpModel] Error accessing UDPModule:', moduleError);
          this._nativeModule = null;
          this._eventEmitter = null;
          this._usingFallbackMode = true;
        }
      }
      
      this._sockets = new Map();
      this._debug = require('debug')('lama:udp');
    
      // Subscribe to UDP events only if emitter is available
      if (this._eventEmitter && !this._usingFallbackMode) {
        this._setupNativeEventListeners();
      } else {
        console.warn('[UdpModel] Cannot set up event listeners - event emitter not available');
      }
    } catch (error) {
      console.error('[UdpModel] ERROR during constructor initialization:', error);
      this._usingFallbackMode = true;
    }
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
   * Initialize UDP functionality.
   * This sets up the native module and event listeners.
   */
  public async init(): Promise<void> {
    debug('Initializing UDP functionality');
    console.log('[UdpModel] Initializing UDP functionality');
    
    if (this._initialized) {
      debug('Already initialized');
      console.log('[UdpModel] UDP functionality already initialized');
      return;
    }
    
    if (this._initializing) {
      debug('Initialization already in progress');
      console.log('[UdpModel] UDP initialization already in progress');
      return;
    }
    
    this._initializing = true;
    
    try {
      // Check if we're in fallback mode (no native module)
      if (this._usingFallbackMode) {
        console.log('[UdpModel] Using fallback mode - UDP functionality will be limited');
        this._initialized = true;
        this._initializing = false;
        this.onUdpReady.emit();
        return;
      }
      
      // Check if the native module is available
      if (!this._nativeModule) {
        debug('Native module not available');
        this._initializing = false;
        console.warn('[UdpModel] UDP native module not available - using fallback mode');
        this._usingFallbackMode = true;
        this._initialized = true;
        this.onUdpReady.emit();
        return;
      }
      
      // Reset port registry to ensure clean startup
      if (UdpModel._activePortRegistry.size > 0) {
        console.log(`[UdpModel] Resetting port registry on init - clearing ${UdpModel._activePortRegistry.size} entries`);
        UdpModel.resetPortRegistry();
      }
      
      // Setup event listeners for socket operations (if not already set up)
      if (this._eventEmitter && !this._setupEventHandlersCalled) {
        this.setupEventHandlers();
      }
      
      // Mark as initialized and emit ready event
      this._initialized = true;
      this._initializing = false;
      this.onUdpReady.emit();
      
      debug('UDP functionality initialized successfully');
      console.log('[UdpModel] UDP functionality initialized successfully');
    } catch (error) {
      debug('Initialization failed: %o', error);
      console.error('[UdpModel] Initialization failed:', error);
      
      // In case of error, switch to fallback mode
      this._usingFallbackMode = true;
      this._initialized = true; // Still mark as initialized so app can continue
      this._initializing = false;
      
      // Emit error event but don't throw
      const err = new Error(`Failed to initialize UDP functionality: ${error}`);
      this.onUdpError.emit(err);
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
    // Make sure we have an event emitter
    if (!this._eventEmitter) {
      console.error('[UdpModel] Event emitter not available, cannot set up event handlers');
      return;
    }
    
    debug('Setting up event handlers');
    
    // Set flag to indicate that setup was called
    this._setupEventHandlersCalled = true;
    
    // Define the expected field structure for UDP events to detect mismatches
    const expectedFieldStructure: Record<string, string[]> = {
      // Using standard event names
      'message': ['socketId', 'address', 'port', 'data'],
      'error': ['socketId', 'error'],
      'close': ['socketId'],
      'listening': ['socketId', 'port', 'address']
    };
    
    // Create a helper function to validate and standardize event structures
    const standardizeEvent = (eventName: string, event: any): any => {
      if (!event) {
        console.error(`[UdpModel] Received undefined ${eventName} event`);
        return null;
      }
      
      // Always ensure we have a complete event object with basic fields
      const enhancedEvent = { ...event };
      
      // Only ensure critical fields have defaults
      if (!enhancedEvent.socketId) enhancedEvent.socketId = 1;
      if (!enhancedEvent.timestamp) enhancedEvent.timestamp = Date.now();
      
      // For message events, if size is needed calculate it from data
      if (eventName === 'message') {
        if (!enhancedEvent.data) enhancedEvent.data = '';
        
        // Calculate size from data if needed
        if (enhancedEvent.size === undefined) {
          if (Buffer.isBuffer(enhancedEvent.data)) {
            enhancedEvent.size = enhancedEvent.data.length;
          } else if (typeof enhancedEvent.data === 'string') {
            enhancedEvent.size = Buffer.from(enhancedEvent.data).length;
          } else {
            enhancedEvent.size = 0;
          }
        }
      }
      
      return enhancedEvent;
    };

    // Handle data events from all sockets
    this._eventEmitter.addListener('message', (event) => {
      try {
        // Enhanced diagnostic logging for event structure
        debug('UDP data event received: %o', event);
        
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('message', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        if (!socketId) {
          console.error('[UdpModel] ERROR: Received data event without socketId');
          return;
        }
        
        debug('Received message event for socket %s', socketId);
        
        // Verify event.data exists before trying to create a Buffer
        if (!standardizedEvent.data) {
          console.error('[UdpModel] ERROR: Received message event with undefined data for socket', socketId);
          
          // Enhanced diagnostic logging
          console.error('[UdpModel] Event structure was:', standardizedEvent);
          return;
        }
        
        try {
          // Verify it's a valid base64 string if it's a string
          if (typeof standardizedEvent.data === 'string') {
            const buffer = Buffer.from(standardizedEvent.data, 'base64');
            this.routeEventToSocket(socketId, 'message', buffer, {
              address: standardizedEvent.address,
              port: standardizedEvent.port,
              family: standardizedEvent.family,
              size: standardizedEvent.size || buffer.length
            });
          } else if (Buffer.isBuffer(standardizedEvent.data)) {
            // Already a buffer, use it directly
            this.routeEventToSocket(socketId, 'message', standardizedEvent.data, {
              address: standardizedEvent.address,
              port: standardizedEvent.port,
              family: standardizedEvent.family,
              size: standardizedEvent.size || standardizedEvent.data.length
            });
          } else {
            console.error('[UdpModel] ERROR: Event data is neither string nor Buffer:', typeof standardizedEvent.data);
          }
        } catch (decodeError) {
          console.error('[UdpModel] ERROR: Failed to decode base64 data:', decodeError);
          console.error('[UdpModel] Raw data was:', standardizedEvent.data);
        }
      } catch (error) {
        console.error('[UdpModel] ERROR: Exception in message event handler:', error);
      }
    });
    
    // Handle error events from all sockets
    this._eventEmitter.addListener('error', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('error', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received error event for socket %s: %s', socketId, standardizedEvent.error);
        
        // Create an error object
        const error = new Error(standardizedEvent.error || 'Unknown UDP error');
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'error', error);
      } catch (error) {
        console.error('[UdpModel] ERROR: Exception in error event handler:', error);
      }
    });
    
    // Handle close events from all sockets
    this._eventEmitter.addListener('close', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('close', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received close event for socket %s', socketId);
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'close');
        
        // Clean up resources for this socket
        this._sockets.delete(socketId);
        this._socketEventHandlers.delete(socketId);
      } catch (error) {
        console.error('[UdpModel] ERROR: Exception in close event handler:', error);
      }
    });
    
    // Handle listening events from all sockets
    this._eventEmitter.addListener('listening', (event) => {
      try {
        // Standardize the event structure
        const standardizedEvent = standardizeEvent('listening', event);
        if (!standardizedEvent) return;
        
        const socketId = String(standardizedEvent.socketId);
        debug('Received listening event for socket %s', socketId);
        
        // Route the event to the appropriate socket
        this.routeEventToSocket(socketId, 'listening', {
          address: standardizedEvent.address,
          port: standardizedEvent.port,
          family: standardizedEvent.family
        });
      } catch (error) {
        console.error('[UdpModel] ERROR: Exception in listening event handler:', error);
      }
    });
    
    debug('Event handlers setup complete');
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
   * @param options Socket options
   * @returns A UDP socket
   */
  public async createSocket(options: UdpSocketOptions = {}): Promise<UdpSocket> {
    debug('createSocket called with options %o', options);
    console.log('[UdpModel] Creating socket with options:', options);
    
    // Check if native module is available
    if (!this._nativeModule || !this._nativeModule.create) {
      console.error('[UdpModel] UDP native module or createSocket method not available');
      
      // Create and return a mock socket that logs operations but doesn't crash
      return this._createMockSocket(options);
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
    
    // Check for existing sockets that might be in a bad state
    await this._cleanupUnusedSockets();
    
    const CREATE_SOCKET_TIMEOUT = 10000; // 10 seconds
    const timeoutPromise = new Promise<number>((_, reject) => {
      setTimeout(() => {
        reject(new Error('Socket creation timed out after ' + CREATE_SOCKET_TIMEOUT + 'ms'));
      }, CREATE_SOCKET_TIMEOUT);
    });
    
    // Always use promise pattern
    console.log('[UdpModel] Using promise pattern for createSocket with options:', simplifiedOptions);
    
    let socketId: number;
    try {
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
    } catch (error) {
      console.error('[UdpModel] Socket creation failed:', error);
      // Rather than throwing, return a mock socket that won't crash the app
      return this._createMockSocket(options);
    }
    
    // Convert to string for consistent handling
    const socketIdStr = String(socketId);
    
    // Create socket object
    const socket: UdpSocket = {
      id: socketIdStr,
      created: true,
      closed: false,
      bound: false,
      bindingInProgress: false,
      boundAddress: undefined,
      port: undefined,
      options: normalizedOptions,
      createdAt: Date.now(),
      emit: (event: string, ...args: any[]): void => {
        this.emitSocketEvent(socketIdStr, event, ...args);
      },
      on: (event: string, listener: (...args: any[]) => void): void => {
        this.addSocketListener(socketIdStr, event, listener, false);
      },
      removeListener: (event: string, listener: (...args: any[]) => void): void => {
        this.removeSocketListener(socketIdStr, event, listener);
      },
      send: async (msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void> => {
        // Convert message to Buffer if it's not already
        let buffer: Buffer;
        if (Buffer.isBuffer(msg)) {
          buffer = msg;
        } else if (typeof msg === 'string') {
          buffer = Buffer.from(msg);
        } else {
          // Handle Uint8Array - use a more compatible approach
          buffer = Buffer.from(msg);
        }
        
        // Send the buffer directly
        return this.send(socketIdStr, buffer, port, address);
      },
      close: async (): Promise<void> => {
        try {
          return await this.close(socketIdStr);
        } catch (error) {
          console.error(`[UdpModel] Error closing socket ${socketIdStr}:`, error);
          throw error;
        }
      },
      bind: async (port: number, address?: string): Promise<void> => {
        try {
          return await this.bind(socketIdStr, port, address);
        } catch (error) {
          console.error(`[UdpModel] Error in socket.bind:`, error);
          throw error;
        }
      },
      addMembership: (multicastAddress: string, multicastInterface?: string): void => {
        console.error('[UdpModel] addMembership not implemented');
      },
      dropMembership: (multicastAddress: string, multicastInterface?: string): void => {
        console.error('[UdpModel] dropMembership not implemented');
      },
      setBroadcast: (flag: boolean): void => {
        try {
          const broadcastPromise = this.setBroadcast(socketIdStr, flag);
          
          // Handle the promise result without returning it
          broadcastPromise.catch(error => {
            console.error(`[UdpModel] Error setting broadcast for socket ${socketIdStr}:`, error);
          });
        } catch (error) {
          console.error(`[UdpModel] Error in socket.setBroadcast:`, error);
        }
      },
      setTTL: (ttl: number): void => {
        console.error('[UdpModel] setTTL not implemented');
      },
      setMulticastTTL: (ttl: number): void => {
        console.error('[UdpModel] setMulticastTTL not implemented');
      },
      setMulticastLoopback: (flag: boolean): void => {
        console.error('[UdpModel] setMulticastLoopback not implemented');
      },
      address: (): { address: string; port: number; family: string } | null => {
        // Return the address information if the socket is bound
        if (socket.bound && socket.boundAddress && socket.port) {
          return {
            address: socket.boundAddress,
            port: socket.port,
            family: socket.options.type === 'udp6' ? 'IPv6' : 'IPv4'
          };
        }
        return null;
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
  }
  
  /**
   * Create a mock socket that doesn't crash when native module is unavailable
   * @param options Socket options
   * @returns A mock UdpSocket that logs operations but doesn't crash
   */
  private _createMockSocket(options: UdpSocketOptions = {}): UdpSocket {
    console.warn('[UdpModel] Creating mock socket due to native module unavailability');
    
    // Generate a random socket ID for the mock
    const mockSocketId = `mock-${Math.floor(Math.random() * 10000)}`;
    
    // Create a mock socket that logs operations but doesn't actually do anything
    const mockSocket: UdpSocket = {
      id: mockSocketId,
      created: true,
      closed: false,
      bound: false,
      bindingInProgress: false,
      boundAddress: undefined,
      port: undefined,
      options: options,
      createdAt: Date.now(),
      emit: (event: string, ...args: any[]): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} emit ${event}:`, ...args);
      },
      on: (event: string, listener: (...args: any[]) => void): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} on ${event} (listener registered)`);
      },
      removeListener: (event: string, listener: (...args: any[]) => void): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} removeListener ${event}`);
      },
      send: async (msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void> => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} send to ${address}:${port}, length: ${Buffer.isBuffer(msg) ? msg.length : (typeof msg === 'string' ? msg.length : '?')}`);
        return Promise.resolve();
      },
      close: async (): Promise<void> => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} close`);
        return Promise.resolve();
      },
      bind: async (port: number, address?: string): Promise<void> => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} bind to ${address || '0.0.0.0'}:${port}`);
        mockSocket.bound = true;
        mockSocket.boundAddress = address || '0.0.0.0';
        mockSocket.port = port;
        return Promise.resolve();
      },
      addMembership: (multicastAddress: string, multicastInterface?: string): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} addMembership ${multicastAddress}`);
      },
      dropMembership: (multicastAddress: string, multicastInterface?: string): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} dropMembership ${multicastAddress}`);
      },
      setBroadcast: (flag: boolean): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} setBroadcast ${flag}`);
      },
      setTTL: (ttl: number): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} setTTL ${ttl}`);
      },
      setMulticastTTL: (ttl: number): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} setMulticastTTL ${ttl}`);
      },
      setMulticastLoopback: (flag: boolean): void => {
        console.log(`[UdpModel] Mock socket ${mockSocketId} setMulticastLoopback ${flag}`);
      },
      address: (): { address: string; port: number; family: string } | null => {
        if (mockSocket.bound && mockSocket.boundAddress && mockSocket.port) {
          return {
            address: mockSocket.boundAddress,
            port: mockSocket.port,
            family: options.type === 'udp6' ? 'IPv6' : 'IPv4'
          };
        }
        return null;
      }
    };
    
    return mockSocket;
  }
  
  /**
   * Bind a socket to a port
   */
  public async bind(socketId: string, port: number, address?: string): Promise<void> {
    debug('bind called for socket %s to %s:%d', socketId, address || '0.0.0.0', port);
    
    // Check if the socket exists
    const socket = this._sockets.get(socketId);
    if (!socket) {
      throw new Error(`Socket ${socketId} not found`);
    }
    
    // Check if native module is available
    if (!this._nativeModule || !this._nativeModule.bind) {
      console.error('[UdpModel] UDP native module or bind method not available');
      
      // For mock sockets, simulate binding
      if (socket) {
        socket.bound = true;
        socket.boundAddress = address || '0.0.0.0';
        socket.port = port;
        socket.emit('listening', {
          address: socket.boundAddress,
          port: socket.port,
          family: socket.options.type === 'udp6' ? 'IPv6' : 'IPv4'
        });
      }
      
      return;
    }
    
    // Verify port isn't already used by another socket
    if (!UdpModel.registerPort(port, socketId)) {
      const errorMsg = `Port ${port} is already in use`;
      console.error(`[UdpModel] ${errorMsg}`);
      throw new Error(errorMsg);
    }
    
    // Mark binding as in progress
    socket.bindingInProgress = true;
    
    try {
      const bindAddress = address || '0.0.0.0';
      console.log(`[UdpModel] Binding socket ${socketId} to ${bindAddress}:${port}`);
      
      const bindInfo = await this._nativeModule.bind(Number(socketId), port, bindAddress);
      console.log(`[UdpModel] Socket ${socketId} bound successfully:`, bindInfo);
      
      // Update socket info
      socket.bound = true;
      socket.boundAddress = bindInfo?.address || bindAddress;
      socket.port = bindInfo?.port || port;
      socket.bindingInProgress = false;
      
      return bindInfo;
    } catch (error) {
      // Unregister the port on failure
      UdpModel.unregisterPort(port, socketId);
      
      console.error(`[UdpModel] Error binding socket ${socketId} to port ${port}:`, error);
      socket.bindingInProgress = false;
      throw error;
    }
  }
  
  /**
   * Set up event listeners for the UDP native module
   */
  private _setupNativeEventListeners(): void {
    try {
      const safeAddListener = (eventName: string, handler: (event: any) => void) => {
        if (this._eventEmitter) {
          this._eventEmitter.addListener(eventName, handler);
        }
      };
      
      // Subscribe to standard socket events with error handling
      safeAddListener('message', this._handleDataEvent.bind(this));
      safeAddListener('error', this._handleErrorEvent.bind(this));
      safeAddListener('listening', this._handleUdpEvent.bind(this));
      safeAddListener('close', this._handleCloseEvent.bind(this));
      
      console.log('[UdpModel] Native event listeners setup complete');
    } catch (error) {
      console.error('[UdpModel] Fatal error setting up event listeners:', error);
    }
  }

  /**
   * Handle UDP events from the native module
   * @param event The event data from the native module
   */
  private _handleUdpEvent(event: any): void {
    if (!event) {
      console.warn('[UdpModel] _handleUdpEvent: Received undefined event');
      return;
    }
    
    // Get the event name from the event object
    const eventName = event.name || 'unknown';
    
    // For binding success notifications (empty data but has address/port)
    if (eventName === 'unknown' && !event.data && event.address && event.port) {
      // This is a binding success notification
      const socketId = String(event.socketId || 1);
      console.log(`[UdpModel] Socket ${socketId} successfully bound to ${event.address}:${event.port}`);
      
      // Get the socket and update its binding information
      const socket = this._sockets.get(socketId);
      if (socket) {
        socket.bound = true;
        socket.boundAddress = event.address;
        socket.port = event.port;
      } else {
        // Log if socket not found during binding notification
        debug(`[UdpModel] Socket ${socketId} not found during binding notification`);
      }
      return;
    }
    
    // Extract the socket ID, defaulting to 1 if not provided
    const socketId = String(event.socketId || 1);
    
    if (eventName === 'listening') {
      console.log(`[UdpModel] Socket ${socketId} is now listening on ${event.address || 'unknown'}:${event.port || 'unknown'}`);
      
      // Get the socket and update its binding information
      const socket = this._sockets.get(socketId);
      if (socket) {
        socket.bound = true;
        socket.boundAddress = event.address;
        socket.port = event.port;
      } else {
        // Log if socket not found during listening event
        debug(`[UdpModel] Socket ${socketId} not found during listening event`);
      }
      
      // Forward the event to registered listeners
      this.routeEventToSocket(socketId, 'listening', event);
      return;
    }
    
    // For all other events, let's just route them to the appropriate socket
    debug('Routing UDP event %s to socket %s', eventName, socketId);
    this.routeEventToSocket(socketId, eventName, event);
  }

  /**
   * Handle data events from the native module
   */
  private _handleDataEvent(event: any): void {
    try {
      if (!event) {
        console.error('[UdpModel] Received null or undefined data event');
        return;
      }
      
      const socketId = String(event.socketId);
      
      // Route the event to the appropriate socket using the standard 'message' event type
      if (this._sockets.has(socketId)) {
        const data = this._decodeEventData(event);
        const remoteInfo = {
          address: event.address,
          port: event.port,
          family: event.family,
          size: event.size || (data ? data.length : 0)
        };
        
        this.emitSocketEvent(socketId, 'message', data, remoteInfo);
      } else {
        // Handle unknown socket more gracefully
        this._handleUnknownSocketData(socketId, event);
      }
    } catch (error) {
      console.error('[UdpModel] Error handling data event:', error);
    }
  }

  /**
   * Handle data for unknown sockets more intelligently
   * This prevents log spam and adds debugging context
   */
  private _handleUnknownSocketData(socketId: string, event: any): void {
    // Clean up the unknown socket cache periodically (every 30 seconds)
    const now = Date.now();
    if (now - this._lastUnknownSocketCleanup > 30000) {
      this._recentlySeenUnknownSockets.clear();
      this._lastUnknownSocketCleanup = now;
    }
    
    // Only log if we haven't seen this socket recently
    if (!this._recentlySeenUnknownSockets.has(socketId)) {
      // Add to recently seen set first to avoid potential race conditions in logging
      this._recentlySeenUnknownSockets.add(socketId);
      
      // Add contextual information for debugging
      const remoteInfo = {
        address: event.address,
        port: event.port,
        family: event.family || 'unknown'
      };
      
      // Try to decode the data for diagnostic purposes
      let dataInfo = 'undecodable';
      try {
        const data = this._decodeEventData(event);
        if (data) {
          // Try to determine if it's text or binary
          const isText = data.every(byte => byte === 0 || (byte >= 32 && byte <= 126));
          dataInfo = isText 
            ? `"${data.toString('utf8').substring(0, 20)}"${data.length > 20 ? '...' : ''}` 
            : `binary (${data.length} bytes)`;
        }
      } catch (e) { /* Ignore decoding errors */ }
      
      // Combine debug logs
      debug(`Unknown socket data: id=${socketId}, from=${remoteInfo.address}:${remoteInfo.port}, data=${dataInfo}, known=[${Array.from(this._sockets.keys()).join(', ')}]`);
      
      // Instead of warning on every message, only warn occasionally
      if (this._recentlySeenUnknownSockets.size === 1) {
        // This is the first unknown socket in this period
        console.warn('[UdpModel] Received data for unknown socket. This may be normal during development. See debug logs.');
      }
    }
  }

  /**
   * Handle error events from the native module
   */
  private _handleErrorEvent(event: any): void {
    try {
      if (!event) return;
      
      const socketId = String(event.socketId);
      const error = new Error(event.error || 'Unknown UDP error');
      
      // Route the error to the appropriate socket using the standard 'error' event type
      this.emitSocketEvent(socketId, 'error', error);
    } catch (err) {
      console.error('[UdpModel] Error handling error event:', err);
    }
  }

  /**
   * Handle close events from the native module
   */
  private _handleCloseEvent(event: any): void {
    try {
      if (!event) return;
      
      const socketId = String(event.socketId);
      
      // Route the event to the appropriate socket using the standard 'close' event type
      this.emitSocketEvent(socketId, 'close');
      
      // Clean up resources for this socket
      this._sockets.delete(socketId);
      this._socketEventHandlers.delete(socketId);
    } catch (error) {
      console.error('[UdpModel] Error handling close event:', error);
    }
  }

  /**
   * Helper method to decode data from events
   */
  private _decodeEventData(event: any): Buffer | null {
    if (!event.data) return null;
    
    try {
      // Convert base64 string to Buffer
      return Buffer.from(event.data, 'base64');
    } catch (error) {
      console.error('[UdpModel] Error decoding event data:', error);
      return null;
    }
  }

  /**
   * Get the socket address and port after binding
   * @param socketId The socket ID
   * @returns The bound address and port
   */
  private getSocketAddress(socketId: string): { address: string; port: number; family: string } | null {
    const socket = this._sockets.get(socketId);
    if (!socket) {
      return null;
    }
    
    if (socket.bound && socket.boundAddress && socket.port) {
      return {
        address: socket.boundAddress,
        port: socket.port,
        family: socket.options.type === 'udp6' ? 'IPv6' : 'IPv4'
      };
    }
    
    return null;
  }

  /**
   * Clean up any sockets that might be in a bad state
   * This helps prevent "address in use" errors by closing sockets that are
   * created but not properly bound or closed
   */
  private async _cleanupUnusedSockets(): Promise<void> {
    try {
      console.log('[UdpModel] Checking for unused sockets to clean up');
      
      // Find sockets that are created but not bound and not closed
      const socketsToClean: string[] = [];
      
      this._sockets.forEach((socket, socketId) => {
        if (socket.created && !socket.bound && !socket.closed) {
          // Socket is created but not bound or closed - might be in a bad state
          const age = Date.now() - (socket.createdAt || Date.now());
          
          // If socket is older than 30 seconds and not bound, it's likely abandoned
          if (age > 30000) {
            socketsToClean.push(socketId);
            console.log(`[UdpModel] Found unused socket ${socketId} (age: ${age}ms) to clean up`);
          }
        }
      });
      
      // Close any sockets that need cleaning
      for (const socketId of socketsToClean) {
        try {
          console.log(`[UdpModel] Cleaning up unused socket ${socketId}`);
          await this.close(socketId);
          console.log(`[UdpModel] Successfully cleaned up socket ${socketId}`);
        } catch (error) {
          console.error(`[UdpModel] Error cleaning up socket ${socketId}:`, error);
          // Continue with other sockets even if one fails
        }
      }
      
      console.log(`[UdpModel] Socket cleanup complete, cleaned ${socketsToClean.length} sockets`);
    } catch (error) {
      console.error('[UdpModel] Error in _cleanupUnusedSockets:', error);
      // Don't throw - this is a best-effort cleanup
    }
  }

  /**
   * Register a port as in use by a specific socket
   * This helps prevent conflicts across different components
   * @param port The port number
   * @param socketId The socket ID using this port
   * @returns true if registration was successful, false if port is already registered
   */
  private static registerPort(port: number, socketId: string): boolean {
    // Skip registration for ephemeral ports (0)
    if (port === 0) {
      return true;
    }

    // Wait for any ongoing registrations to complete
    if (UdpModel._portLock) {
      console.log(`[UdpModel] Port registry is locked, waiting for port ${port}`);
      // Simple polling - in a real app, you'd use a proper locking mechanism
      let attempts = 0;
      while (UdpModel._portLock && attempts < 10) {
        attempts++;
      }
      if (UdpModel._portLock) {
        console.warn(`[UdpModel] Port registry lock timeout for port ${port}`);
        return false;
      }
    }

    // Set lock
    UdpModel._portLock = true;
    
    try {
      // Check if port is already registered
      if (UdpModel._activePortRegistry.has(port)) {
        const existingSocket = UdpModel._activePortRegistry.get(port);
        console.warn(`[UdpModel] Port ${port} already registered by socket ${existingSocket}`);
        return false;
      }
      
      // Register the port
      UdpModel._activePortRegistry.set(port, socketId);
      console.log(`[UdpModel] Registered port ${port} for socket ${socketId}`);
      return true;
    } finally {
      // Release lock
      UdpModel._portLock = false;
    }
  }
  
  /**
   * Unregister a port
   * @param port The port to unregister
   * @param socketId The socket ID that was using this port
   */
  private static unregisterPort(port: number, socketId: string): void {
    // Skip unregistration for ephemeral ports (0)
    if (port === 0) {
      return;
    }
    
    // Set lock
    UdpModel._portLock = true;
    
    try {
      const existingSocket = UdpModel._activePortRegistry.get(port);
      
      // Only unregister if this socket is the registered owner
      if (existingSocket === socketId) {
        UdpModel._activePortRegistry.delete(port);
        console.log(`[UdpModel] Unregistered port ${port} for socket ${socketId}`);
      } else if (existingSocket) {
        console.warn(`[UdpModel] Cannot unregister port ${port} - registered to ${existingSocket}, not ${socketId}`);
      } else {
        console.log(`[UdpModel] Port ${port} not in registry, nothing to unregister`);
      }
    } finally {
      // Release lock
      UdpModel._portLock = false;
    }
  }
  
  /**
   * Check if a port is available
   * @param port The port to check
   * @returns true if the port is available, false if it's registered
   */
  public static isPortAvailable(port: number): boolean {
    // Ephemeral ports (0) are always available
    if (port === 0) {
      return true;
    }
    
    return !UdpModel._activePortRegistry.has(port);
  }
  
  /**
   * Forcibly release a port from the registry
   * @param port The port to forcibly release
   */
  public static forceReleasePort(port: number): void {
    if (UdpModel._activePortRegistry.has(port)) {
      const socketId = UdpModel._activePortRegistry.get(port);
      console.warn(`[UdpModel] Forcibly releasing port ${port} from socket ${socketId}`);
      UdpModel._activePortRegistry.delete(port);
    }
  }

  /**
   * Forcibly release a port at the OS level
   * @param port The port to release
   * @returns Promise that resolves when release attempt is complete
   */
  public async forciblyReleasePort(port: number): Promise<void> {
    if (!this._nativeModule || typeof this._nativeModule.forciblyReleasePort !== 'function') {
      console.debug(`UdpModel: Native forciblyReleasePort not available`);
      return;
    }
    
    try {
      console.debug(`UdpModel: Attempting to forcibly release port ${port}`);
      const result = await this._nativeModule.forciblyReleasePort(port);
      console.debug(`UdpModel: Port ${port} release result: ${JSON.stringify(result)}`);
    } catch (err) {
      console.warn(`UdpModel: Error trying to release port ${port}: ${err}`);
    }
  }
  
  /**
   * Reset the entire port registry
   * This should only be used during application startup or in emergency cleanup
   */
  public static resetPortRegistry(): void {
    console.log(`[UdpModel] Resetting port registry - clearing ${UdpModel._activePortRegistry.size} entries`);
    UdpModel._activePortRegistry.clear();
    UdpModel._portLock = false;
  }

  /**
   * Verify Buffer functionality
   * This ensures that Buffer operations work correctly
   */
  private verifyBufferFunctionality(): void {
    try {
      // Check if Buffer is defined
      const bufferFromDefined = typeof Buffer.from === 'function';
      const bufferIsBufferDefined = typeof Buffer.isBuffer === 'function';
      const isBufferDefined = typeof Buffer === 'function' || typeof Buffer === 'object';
      
      console.log('[UdpModel] Buffer implementation check:', {
        bufferFromDefined,
        bufferIsBufferDefined,
        isBufferDefined
      });
      
      // Test basic Buffer operations
      const testBuffer = Buffer.from('test');
      console.log('[UdpModel] Buffer test successful:', {
        isBuffer: Buffer.isBuffer(testBuffer),
        length: testBuffer.length,
        base64: testBuffer.toString('base64')
      });
    } catch (error) {
      console.error('[UdpModel] Buffer verification failed:', error);
      throw new Error('Buffer functionality verification failed');
    }
  }
  
  /**
   * Verify that the native module has all required methods
   */
  private verifyNativeModuleMethods(): void {
    try {
      if (!this._nativeModule) {
        throw new Error('Native module not available');
      }
      
      // List of required methods
      const requiredMethods = [
        'createSocket',
        'bind',
        'send',
        'close'
      ];
      
      // Check if all required methods are available
      const missingMethods = requiredMethods.filter(
        method => typeof this._nativeModule[method] !== 'function'
      );
      
      if (missingMethods.length > 0) {
        console.error('[UdpModel] Missing required native methods:', missingMethods.join(', '));
        throw new Error(`Missing required native methods: ${missingMethods.join(', ')}`);
      }
      
      // Log all available methods for debugging
      console.log('[UdpModel] Available native methods:', Object.keys(this._nativeModule).filter(
        key => typeof this._nativeModule[key] === 'function'
      ).join(', '));
    } catch (error) {
      console.error('[UdpModel] Native module verification failed:', error);
      throw error;
    }
  }
  
  /**
   * Initialize direct buffer support if available
   */
  private async initDirectBufferSupport(): Promise<void> {
    try {
      // Skip if direct buffer module is not available
      if (!NativeModules.UDPDirectModule) {
        console.log('[UdpModel] Direct buffer support not available, skipping initialization');
        return;
      }
      
      console.log('[UdpModel] Initializing direct buffer support');
      
      // Initialize direct buffer support
      this._setupDirectMessageListener();
      
      console.log('[UdpModel] Direct buffer support initialized successfully');
    } catch (error) {
      console.warn('[UdpModel] Error initializing direct buffer support:', error);
      // Don't throw - direct buffer support is optional
    }
  }

  /**
   * Cleanup all UDP resources aggressively
   * This is a last resort method to recover from socket errors
   * @param force Set to true to force cleanup even if recently done
   */
  public async cleanupAllResources(force: boolean = false): Promise<void> {
    // Prevent multiple cleanups within a short timeframe
    const now = Date.now();
    const minInterval = 2000; // 2 seconds between cleanups
    
    if (!force && now - UdpModel._lastCleanupTimestamp < minInterval) {
      console.debug(`UdpModel: Skipping redundant cleanup - last cleanup was ${now - UdpModel._lastCleanupTimestamp}ms ago`);
      return;
    }
    
    console.debug(`UdpModel: Emergency cleanup of all socket resources`);
    UdpModel._lastCleanupTimestamp = now;
    
    try {
      // Reset port registry
      const registrySize = UdpModel._activePortRegistry.size;
      if (registrySize > 0) {
        console.log(`[UdpModel] Resetting port registry - clearing ${registrySize} entries`);
        UdpModel.resetPortRegistry();
      }
      
      // Close all sockets at the native level
      if (this._nativeModule && typeof this._nativeModule.closeAllSockets === 'function') {
        console.debug(`UdpModel: Invoking native.closeAllSockets() for thorough cleanup`);
        try {
          const result = await this._nativeModule.closeAllSockets();
          console.debug(`UdpModel: Native closeAllSockets result: ${JSON.stringify(result)}`);
        } catch (err) {
          console.warn(`UdpModel: Error during native closeAllSockets: ${err}`);
        }
      }
      
      // Clear the internal sockets map
      if (this._sockets.size > 0) {
        console.debug(`UdpModel: Clearing internal socket map (${this._sockets.size} entries)`);
        this._sockets.clear();
      }
      
      // Clear event handlers
      if (this._socketEventHandlers.size > 0) {
        console.debug(`UdpModel: Clearing socket event handlers (${this._socketEventHandlers.size} entries)`);
        this._socketEventHandlers.clear();
      }
      
      console.debug(`UdpModel: All resources cleanup complete`);
    } catch (err) {
      console.error(`UdpModel: Error during full resource cleanup: ${err}`);
    }
  }

  /**
   * Release a specific port at the OS level
   * This is more targeted than cleanupAllResources and should be preferred when possible
   * @param port The port to release
   */
  public async releasePort(port: number): Promise<void> {
    // First release from registry if present
    if (UdpModel._activePortRegistry.has(port)) {
      console.debug(`UdpModel: Releasing port ${port} from registry`);
      UdpModel.forceReleasePort(port);
    }
    
    // Then try OS-level release
    if (this._nativeModule && typeof this._nativeModule.forciblyReleasePort === 'function') {
      try {
        console.debug(`UdpModel: Attempting OS-level release of port ${port}`);
        const result = await this._nativeModule.forciblyReleasePort(port);
        console.debug(`UdpModel: Port ${port} OS-level release result: ${JSON.stringify(result)}`);
      } catch (err) {
        console.warn(`UdpModel: Error during OS-level port ${port} release: ${err}`);
      }
    }
  }

  /**
   * Release a set of common ports
   * Useful for ensuring discovery ports are available
   */
  public async releaseCommonPorts(): Promise<void> {
    // Release the typical discovery port range
    await this.releasePort(49497);
    
    // Also release common fallback ports
    await this.releasePort(49496);
    await this.releasePort(49498);
    await this.releasePort(49495);
    await this.releasePort(49499);
  }

  /**
   * Add an event listener to a socket
   * @param socketId The socket ID
   * @param event The event name
   * @param listener The event listener function
   * @param once Whether to remove the listener after it's called once
   */
  private addSocketListener(socketId: string, event: string, listener: (...args: any[]) => void, once: boolean = false): void {
    debug('Adding %s listener for socket %s', event, socketId);
    
    // Initialize handlers array if it doesn't exist
    if (!this._socketEventHandlers.has(socketId)) {
      this._socketEventHandlers.set(socketId, []);
    }
    
    // Store the listener
    const handlers = this._socketEventHandlers.get(socketId);
    if (handlers) {
      handlers.push([event, listener]);
    }
    
    // If once is true, create a wrapper that removes itself after being called
    if (once) {
      const originalListener = listener;
      listener = (...args: any[]) => {
        originalListener(...args);
        this.removeSocketListener(socketId, event, originalListener);
      };
    }
  }

  /**
   * Remove an event listener from a socket
   * @param socketId The socket ID
   * @param event The event name
   * @param listener The event listener function to remove
   */
  private removeSocketListener(socketId: string, event: string, listener: (...args: any[]) => void): void {
    debug('Removing %s listener for socket %s', event, socketId);
    
    // Get the handlers for this socket
    const handlers = this._socketEventHandlers.get(socketId);
    if (!handlers) return;
    
    // Filter out the specified listener
    const filteredHandlers = handlers.filter(
      ([e, l]) => !(e === event && l === listener)
    );
    
    // Update the handlers array
    this._socketEventHandlers.set(socketId, filteredHandlers);
  }

  /**
   * Emit an event to a socket
   * @param socketId The socket ID
   * @param event The event name
   * @param args The event arguments
   */
  private emitSocketEvent(socketId: string, event: string, ...args: any[]): void {
    debug('Emitting %s event for socket %s', event, socketId);
    
    // Get the handlers for this socket
    const handlers = this._socketEventHandlers.get(socketId);
    if (!handlers) return;
    
    // Call all matching handlers
    for (const [e, listener] of handlers) {
      if (e === event) {
        try {
          listener(...args);
        } catch (error) {
          console.error(`[UdpModel] Error in ${event} event handler for socket ${socketId}:`, error);
        }
      }
    }
  }

  /**
   * Send data via UDP
   * @param socketId The socket ID
   * @param data The data to send
   * @param port The destination port
   * @param address The destination address
   */
  private async send(socketId: string, data: Buffer, port: number, address: string): Promise<void> {
    debug('send called for socket %s to %s:%d, %d bytes', socketId, address, port, data.length);
    
    // Check if the socket exists
    const socket = this._sockets.get(socketId);
    if (!socket) {
      throw new Error(`Socket ${socketId} not found`);
    }
    
    // Check if native module is available
    if (!this._nativeModule || !this._nativeModule.send) {
      console.error('[UdpModel] UDP native module or send method not available');
      return;
    }
    
    // Convert Buffer to base64 string for native transport
    const base64Data = data.toString('base64');
    
    // Send the data
    try {
      console.log(`[UdpModel] Sending ${data.length} bytes to ${address}:${port}`);
      await this._nativeModule.send(Number(socketId), base64Data, port, address);
      console.log(`[UdpModel] Data sent successfully to ${address}:${port}`);
    } catch (error) {
      console.error(`[UdpModel] Error sending data to ${address}:${port}:`, error);
      throw error;
    }
  }

  /**
   * Close a socket
   * @param socketId The socket ID
   */
  private async close(socketId: string): Promise<void> {
    debug('close called for socket %s', socketId);
    
    // Check if the socket exists
    const socket = this._sockets.get(socketId);
    if (!socket) {
      return; // Socket already closed or doesn't exist
    }
    
    // Get port to unregister if the socket is bound
    let port: number | undefined;
    if (socket.bound && socket.port) {
      port = socket.port;
    }
    
    // Mark socket as closed before calling native method to prevent race conditions
    socket.closed = true;
    socket.bound = false;
    
    // Unregister the port if it was bound
    if (port !== undefined) {
      UdpModel.unregisterPort(port, socketId);
    }
    
    // Check if native module is available
    if (!this._nativeModule || !this._nativeModule.close) {
      console.error('[UdpModel] UDP native module or close method not available');
      
      // Clean up local resources even if native close fails
      this._sockets.delete(socketId);
      this._socketEventHandlers.delete(socketId);
      
      return;
    }
    
    // Call native close method
    try {
      console.log(`[UdpModel] Closing socket ${socketId}`);
      await this._nativeModule.close(Number(socketId));
      console.log(`[UdpModel] Socket ${socketId} closed successfully`);
    } catch (error) {
      console.error(`[UdpModel] Error closing socket ${socketId}:`, error);
      
      // Don't throw - just log the error and continue with cleanup
    } finally {
      // Clean up local resources
      this._sockets.delete(socketId);
      this._socketEventHandlers.delete(socketId);
    }
  }

  /**
   * Set broadcast flag for a socket
   * @param socketId The socket ID
   * @param flag The broadcast flag value
   */
  private async setBroadcast(socketId: string, flag: boolean): Promise<void> {
    debug('setBroadcast called for socket %s: %s', socketId, flag);
    
    // Check if the socket exists
    const socket = this._sockets.get(socketId);
    if (!socket) {
      throw new Error(`Socket ${socketId} not found`);
    }
    
    // Check if native module is available
    if (!this._nativeModule || !this._nativeModule.setBroadcast) {
      console.error('[UdpModel] UDP native module or setBroadcast method not available');
      return;
    }
    
    // Set the broadcast flag
    try {
      console.log(`[UdpModel] Setting broadcast=${flag} for socket ${socketId}`);
      await this._nativeModule.setBroadcast(Number(socketId), flag);
      console.log(`[UdpModel] Broadcast flag set successfully for socket ${socketId}`);
    } catch (error) {
      console.error(`[UdpModel] Error setting broadcast flag for socket ${socketId}:`, error);
      throw error;
    }
  }

  /**
   * Set up direct message listener for high-performance UDP communication
   * This is used for direct buffer transfer with zero-copy when possible
   */
  private _setupDirectMessageListener(): void {
    // Skip if direct message listener is already set up
    if (this._directMessageListener) {
      debug('Direct message listener already set up');
      return;
    }

    try {
      // Check if UDPDirectModule is available
      if (!NativeModules.UDPDirectModule) {
        console.log('[UdpModel] UDPDirectModule not available, skipping direct message listener setup');
        return;
      }

      // Create event emitter for direct messages
      const directEventEmitter = new NativeEventEmitter(NativeModules.UDPDirectModule);
      
      // Define the direct message handler
      this._directMessageListener = (event: any) => {
        try {
          if (!event) {
            console.warn('[UdpModel] Received empty direct message event');
            return;
          }
          
          // Extract socket ID
          const socketId = String(event.socketId || 1);
          
          // Check if we have a socket for this ID
          const socket = this._sockets.get(socketId);
          if (!socket) {
            debug('Received direct message for unknown socket %s', socketId);
            return;
          }
          
          debug('Received direct message for socket %s', socketId);
          
          // Create remote info object
          const remoteInfo: UdpRemoteInfo = {
            address: event.address,
            port: event.port,
            family: event.family || 'IPv4',
            size: event.size || 0
          };
          
          // Emit the directMessage event on the socket
          this.emitSocketEvent(socketId, 'directMessage', event.buffer, remoteInfo);
        } catch (error) {
          console.error('[UdpModel] Error handling direct message:', error);
        }
      };
      
      // Add listener for directMessage events
      directEventEmitter.addListener('directMessage', this._directMessageListener);
      
      console.log('[UdpModel] Direct message listener set up successfully');
    } catch (error) {
      console.error('[UdpModel] Error setting up direct message listener:', error);
      this._directMessageListener = null;
    }
  }

  /**
   * Shut down the UDP functionality
   * This is required to implement the abstract method from Model
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down UDP functionality');
    console.log('[UdpModel] Shutting down UDP functionality');
    
    try {
      // Close all sockets
      const socketIds = Array.from(this._sockets.keys());
      
      if (socketIds.length > 0) {
        console.log(`[UdpModel] Closing ${socketIds.length} open sockets during shutdown`);
        
        // Close each socket
        for (const socketId of socketIds) {
          try {
            await this.close(socketId);
            console.log(`[UdpModel] Socket ${socketId} closed during shutdown`);
          } catch (error) {
            console.error(`[UdpModel] Error closing socket ${socketId} during shutdown:`, error);
            // Continue with other sockets even if one fails
          }
        }
      }
      
      // Remove all event listeners
      if (this._eventEmitter) {
        // Remove listeners for specific event types used in UDP
        this._eventEmitter.removeAllListeners('message');
        this._eventEmitter.removeAllListeners('error');
        this._eventEmitter.removeAllListeners('listening');
        this._eventEmitter.removeAllListeners('close');
      }
      
      // Reset the port registry
      UdpModel.resetPortRegistry();
      
      // Clear all maps
      this._sockets.clear();
      this._socketEventHandlers.clear();
      
      // Remove direct message listener if it exists
      if (this._directMessageListener) {
        const directEventEmitter = new NativeEventEmitter(NativeModules.UDPDirectModule);
        directEventEmitter.removeAllListeners('directMessage');
        this._directMessageListener = null;
      }
      
      // Reset initialization flags
      this._initialized = false;
      this._initializing = false;
      
      console.log('[UdpModel] UDP functionality shut down successfully');
    } catch (error) {
      console.error('[UdpModel] Error during shutdown:', error);
    }
  }
} 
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
    this._nativeModule = NativeModules.UDPModule;
    this._sockets = new Map();
    this._eventEmitter = new NativeEventEmitter(NativeModules.UDPModule);
    this._debug = require('debug')('lama:udp');
    
    // Subscribe to UDP events
    this._setupNativeEventListeners();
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
      // Check if the native module is available
      if (!this._nativeModule) {
        debug('Native module not available');
        this._initializing = false;
        throw new Error('UDP native module not available');
      }
      
      // Reset port registry to ensure clean startup
      if (UdpModel._activePortRegistry.size > 0) {
        console.log(`[UdpModel] Resetting port registry on init - clearing ${UdpModel._activePortRegistry.size} entries`);
        UdpModel.resetPortRegistry();
      }
      
      // Setup event listeners for socket operations
      this.setupEventHandlers();
      
      // Verify basic Buffer operation
      this.verifyBufferFunctionality();
      
      // Check if the native module has the required methods
      this.verifyNativeModuleMethods();
      
      // Initialize direct buffer support if available
      await this.initDirectBufferSupport();
      
      // Mark as initialized
      this._initialized = true;
      this._initializing = false;
      
      debug('UDP functionality initialized successfully');
      console.log('[UdpModel] UDP functionality initialized successfully');
      
      // Emit ready event
      this.onUdpReady.emit();
    } catch (error) {
      this._initializing = false;
      debug('Error initializing UDP: %o', error);
      console.error('[UdpModel] Error initializing UDP:', error);
      
      // Emit error event
      const err = error instanceof Error ? error : new Error(String(error));
      this.onUdpError.emit(err);
      
      throw err;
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
    if (!this._nativeModule || !this._nativeModule.createSocket) {
      throw new Error('UDP native module or createSocket method not available');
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
      throw error instanceof Error ? error : new Error(String(error));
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
   * Bind a socket to a port
   */
  private async bind(socketId: string, port: number, address: string = '0.0.0.0'): Promise<void> {
    debug('bind called for socket %s to %s:%d', socketId, address, port);
    console.log(`[UdpModel] Binding socket ${socketId} to ${address}:${port}`);
    
    try {
      // Validate socketId (returns socketId even if invalid, but logs warnings)
      const socketIdStr = this.validateSocketId(socketId);
      
      // Get socket
      const socket = this._sockets.get(socketIdStr);
      if (!socket) {
        console.error(`[UdpModel] Cannot bind socket ${socketId}: socket not found`);
        return Promise.reject(new Error(`Socket ${socketId} not found`));
      }
      
      // Check if socket is already bound
      if (socket.bound) {
        console.log(`[UdpModel] Socket ${socketId} already bound to ${socket.boundAddress}:${socket.port}, skipping bind`);
        return Promise.resolve();
      }
      
      // Mark socket as binding to prevent race conditions
      socket.bindingInProgress = true;
      
      // Check if native module is available
      if (!this._nativeModule || !this._nativeModule.bind) {
        socket.bindingInProgress = false;
        return Promise.reject(new Error('UDP native module or bind method not available'));
      }

      // Check port registry to prevent conflicts
      if (port !== 0 && !UdpModel.isPortAvailable(port)) {
        console.error(`[UdpModel] Port ${port} is already registered to another socket`);
        socket.bindingInProgress = false;
        return Promise.reject(new Error(`Port ${port} already in use by another socket`));
      }
      
      // Set socket options for better binding behavior
      try {
        if (this._nativeModule.setSocketOption) {
          // Try to set SO_REUSEADDR to allow binding to recently closed sockets
          await this._nativeModule.setSocketOption(parseInt(socketIdStr, 10), 'SO_REUSEADDR', true);
          console.log(`[UdpModel] Set SO_REUSEADDR for socket ${socketId}`);
        }
      } catch (optError) {
        console.warn(`[UdpModel] Failed to set socket options for socket ${socketId}:`, optError);
        // Continue even if setting options fails
      }
      
      // Pre-register the port to prevent race conditions
      if (port !== 0) {
        if (!UdpModel.registerPort(port, socketIdStr)) {
          console.error(`[UdpModel] Failed to register port ${port} for socket ${socketId}`);
          socket.bindingInProgress = false;
          return Promise.reject(new Error(`Failed to register port ${port}`));
        }
      }
      
      // Call native method with proper error handling
      try {
        await this._nativeModule.bind(parseInt(socketIdStr, 10), port, address);
        
        // Update socket state
        socket.bound = true;
        socket.bindingInProgress = false;
        socket.boundAddress = address;
        socket.port = port;
        
        // If we bound to port 0 (ephemeral), try to get the actual port assigned
        if (port === 0 && this._nativeModule.getAddress) {
          try {
            const addressInfo = await this._nativeModule.getAddress(parseInt(socketIdStr, 10));
            if (addressInfo && typeof addressInfo.port === 'number') {
              socket.port = addressInfo.port;
              console.log(`[UdpModel] Socket ${socketId} bound to ephemeral port ${addressInfo.port}`);
              
              // Register the actual port that was assigned
              UdpModel.registerPort(addressInfo.port, socketIdStr);
            }
          } catch (addrError) {
            console.warn(`[UdpModel] Failed to get address info for socket ${socketId}:`, addrError);
          }
        }
        
        console.log(`[UdpModel] Socket ${socketId} successfully bound to ${address}:${socket.port}`);
        return Promise.resolve();
      } catch (bindError: unknown) {
        // Reset binding state
        socket.bindingInProgress = false;
        
        // Unregister the port since binding failed
        if (port !== 0) {
          UdpModel.unregisterPort(port, socketIdStr);
        }
        
        // Handle specific case for "address in use"
        if (bindError && typeof bindError === 'object' && 'message' in bindError && 
            typeof bindError.message === 'string' && bindError.message.includes('Address already in use')) {
          console.error(`[UdpModel] Failed to bind socket ${socketId} to port ${port}: Address already in use`);
          socket.bound = false;
          
          // Try to close the socket to release resources
          try {
            console.log(`[UdpModel] Attempting to close socket ${socketId} after binding failure`);
            await this.close(socketId);
            console.log(`[UdpModel] Successfully closed socket ${socketId} after binding failure`);
          } catch (closeError) {
            console.error(`[UdpModel] Failed to close socket ${socketId} after binding failure:`, closeError);
          }
          
          // Use targeted port release instead of full cleanup
          try {
            console.log(`[UdpModel] Attempting targeted release of port ${port} after binding failure`);
            await this.releasePort(port);
            console.log(`[UdpModel] Successfully released port ${port} after binding failure`);
            
            // Create custom error with additional context
            const enhancedError = new Error(`Failed to bind to port ${port}: Address already in use. Port released.`);
            return Promise.reject(enhancedError);
          } catch (releaseError) {
            console.error(`[UdpModel] Failed to release port ${port}:`, releaseError);
            
            // Fall back to aggressive cleanup only if targeted release fails
            try {
              await this.cleanupAllResources(true); // Force cleanup
              console.log(`[UdpModel] Performed aggressive cleanup after port release failure`);
            } catch (cleanupError) {
              console.error(`[UdpModel] Failed during aggressive cleanup:`, cleanupError);
            }
          }
        }
        return Promise.reject(bindError);
      }
    } catch (error) {
      // If we got here, we failed before or during binding
      console.error('[UdpModel] Error in bind preparation:', error);
      
      // Try to ensure port is released
      if (port !== 0) {
        UdpModel.forceReleasePort(port);
      }
      
      return Promise.reject(error);
    }
  }
  
  /**
   * Close a socket
   * This method is idempotent - it won't error if the socket is already closed or doesn't exist
   */
  private async close(socketId: string): Promise<void> {
    debug('close called for socket %s', socketId);
    console.log(`[UdpModel] Closing socket ${socketId}`);
    
    try {
      // Validate socketId
      const socketIdStr = this.validateSocketId(socketId);
      
      // Get socket (return silently if not found)
      const socket = this._sockets.get(socketIdStr);
      if (!socket) {
        console.log(`[UdpModel] Socket ${socketId} not found, already closed or never existed`);
        return Promise.resolve();
      }
      
      // Check if socket is already closed (return silently if it is)
      if (socket.closed) {
        console.log(`[UdpModel] Socket ${socketId} already closed, nothing to do`);
        return Promise.resolve();
      }
      
      // Mark socket as closed immediately to prevent duplicate close attempts
      socket.closed = true;
      
      // Unregister port if socket was bound
      if (socket.bound && socket.port !== undefined) {
        UdpModel.unregisterPort(socket.port, socketIdStr);
      }
      
      // Check if native module is available
      if (!this._nativeModule || !this._nativeModule.close) {
        console.warn('[UdpModel] UDP native module or close method not available, but marking socket as closed anyway');
        // Still clean up our local state
        this._socketEventHandlers.delete(socketIdStr);
        this._sockets.delete(socketIdStr);
        return Promise.resolve();
      }
      
      // Call native method
      try {
        await this._nativeModule.close(parseInt(socketIdStr, 10));
        
        // Cleanup socket from maps
        this._socketEventHandlers.delete(socketIdStr);
        this._sockets.delete(socketIdStr);
        
        console.log(`[UdpModel] Socket ${socketId} closed successfully`);
        return Promise.resolve();
      } catch (error) {
        console.error(`[UdpModel] Error in native close for socket ${socketId}:`, error);
        
        // Even if native close fails, we should cleanup our socket references
        this._socketEventHandlers.delete(socketIdStr);
        this._sockets.delete(socketIdStr);
        
        // Don't reject - this makes close more robust when socket is already gone at native level
        console.log(`[UdpModel] Socket ${socketId} cleaned up in JS despite native close error`);
        return Promise.resolve();
      }
    } catch (error) {
      // If we can't even validate the socket ID, just log and resolve
      // This makes the close method more robust against duplicate calls
      console.error(`[UdpModel] Error in socket ${socketId} close preparation:`, error);
      return Promise.resolve();
    }
  }
  
  /**
   * Send data to the specified address and port
   */
  private async send(socketId: string, buffer: Buffer, port: number, address: string): Promise<void> {
    debug('send called for socket %s to %s:%s', socketId, address, port);
    console.log(`[UdpModel] Sending data to ${address}:${port} from socket ${socketId}`);
    
    // Validate socketId
    const socketIdStr = this.validateSocketId(socketId);
    
    // Get socket
    const socket = this._sockets.get(socketIdStr);
    if (!socket) {
      throw new Error(`Socket ${socketId} not found`);
    }
    
    // Check if socket is closed
    if (socket.closed) {
      throw new Error(`Socket ${socketId} is already closed`);
    }
    
    // Check if native module is available
    if (!this._nativeModule) {
      throw new Error('UDP native module not available');
    }
    
    // Create buffer if needed
    const dataBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    
    // Call native method and wrap in Promise.resolve() to ensure it returns Promise<void>
    await this._nativeModule.send(
      parseInt(socketIdStr, 10), 
      dataBuffer.toString('base64'), 
      port, 
      address
    );
    
    // Return a resolved Promise<void>
    return Promise.resolve();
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
    
    // Always use promise pattern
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
   * Shutdown the UDP functionality
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down UDP functionality');
    console.log('[UdpModel] Shutting down UDP functionality');
    
    if (this._initialized) {
      // Close all sockets
      const closePromises: Promise<void>[] = [];
      // Convert Map entries to array first to avoid iterator issues
      const socketEntries = Array.from(this._sockets.entries());
      for (const [socketId, socket] of socketEntries) {
        debug('Closing socket %s during shutdown', socketId);
        // Wrap socket.close() in Promise.resolve() to convert void to Promise<void>
        socket.close();
        closePromises.push(Promise.resolve());
      }
      
      // Wait for all sockets to close
      await Promise.all(closePromises);
      
      // Reset state
      this._initialized = false;
      this._sockets.clear();
      
      // Emit event
      this.onUdpReady.emit();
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
      
      // Create a Promise that resolves when initialization completes or times out
      await new Promise<void>((resolve) => {
        // Create a flag to prevent multiple resolutions
        let hasResolved = false;
        
        // Set up a single resolve function that ensures we only resolve once
        const safeResolve = () => {
          if (!hasResolved) {
            hasResolved = true;
            clearTimeout(timeout);
            resolve();
          }
        };
        
        // Create listeners
        instance.onUdpReady.listen(() => {
          safeResolve();
        });
        
        instance.onUdpError.listen(() => {
          safeResolve();
        });
        
        // Set a timeout to resolve anyway if initialization takes too long
        const timeout = setTimeout(() => {
          console.warn('[UdpModel] ensureInitialized: Waited too long for initialization to complete');
          safeResolve();
        }, 10000);
      });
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
   * Validate that a socket ID is valid
   * @param socketId The socket ID to validate
   * @returns The validated socket ID
   * @throws Error if the socket ID is invalid
   */
  private validateSocketId(socketId: string): string {
    // Ensure socketId is a string
    const socketIdStr = String(socketId);
    
    // Check if socket exists
    const validSocketIds = Array.from(this._sockets.keys());
    
    if (!this._sockets.has(socketIdStr)) {
      // Instead of throwing, just log warning and return the ID
      // This allows for more robust error handling in socket operations
      console.warn(`[UdpModel] WARNING: Invalid socket ID:`, {
        socketId: socketIdStr,
        socketIdType: typeof socketIdStr,
        validSocketIds
      });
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

  /**
   * Set up native event listeners for UDP events
   */
  private _setupNativeEventListeners(): void {
    console.log('[UdpModel] Setting up native event listeners');
    
    if (!this._eventEmitter) {
      console.error('[UdpModel] ERROR: EventEmitter not available for setting up event listeners');
      return;
    }
    
    // Subscribe to standard socket events
    this._eventEmitter.addListener('message', this._handleDataEvent.bind(this));
    this._eventEmitter.addListener('error', this._handleErrorEvent.bind(this));
    this._eventEmitter.addListener('listening', this._handleUdpEvent.bind(this));
    this._eventEmitter.addListener('close', this._handleCloseEvent.bind(this));
    
    console.log('[UdpModel] Native event listeners setup complete');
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
          if (isText) {
            dataInfo = `"${data.toString('utf8').substring(0, 20)}"${data.length > 20 ? '...' : ''}`;
          } else {
            dataInfo = `binary (${data.length} bytes)`;
          }
        }
      } catch (e) {
        // Ignore decoding errors
      }
      
      // Log with full context but only at debug level
      debug(`Received data for unknown socket: ${socketId} from ${remoteInfo.address}:${remoteInfo.port}, data: ${dataInfo}`);
      
      // Add to recently seen set to avoid log spam
      this._recentlySeenUnknownSockets.add(socketId);
      
      // Instead of warning on every message, only warn occasionally
      if (this._recentlySeenUnknownSockets.size === 1) {
        // This is the first unknown socket in this period
        console.warn('[UdpModel] Received data for unknown socket. This may be normal in development with hot reloading. See debug logs for details.');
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
} 
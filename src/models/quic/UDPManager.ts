/**
 * UDPManager - Manages UDP sockets
 * 
 * This class manages UDP sockets and provides a consistent interface
 * for creating and managing UDP sockets. It connects to the native UDPModule
 * which handles the low-level UDP operations.
 * 
 * Event Handling Strategy:
 * - Native module (UDPModule.mm) emits standard events with names like 'udp-data', 'udp-error'
 * - Events include socket ID in the payload for routing
 * - JavaScript layer listens for these events and routes them to the appropriate socket based on socketId
 * - Socket objects expose a Node.js-like API (on, once, addListener, etc.)
 * 
 * Socket ID Handling:
 * - Socket IDs are assigned by the native module during socket creation
 * - UDPManager normalizes socket IDs to ensure consistent format
 * - All operations include socket ID as the first parameter
 * 
 * Error Handling:
 * - All native operations return Promises that reject with clear error messages
 * - JavaScript layer converts errors to appropriate Error objects
 * - Error events include socketId for routing to the appropriate socket
 * 
 * @see udp.md for detailed documentation on the UDP module
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { NativeModules, NativeEventEmitter } from 'react-native';
import type { UDPSocket, UDPSocketOptions, UDPRemoteInfo, UDPSocketEventType } from './types';
import Debug from 'debug';
import { Buffer } from 'buffer';
import { createTrackingPromise } from '@refinio/one.core/lib/util/promise';
import { EventEmitter } from 'events';

// Enable debug logging for UDP
Debug.enable('one:udp:*,one:quic:*');
const debug = Debug('one:udp:manager');

// Get the native UDP module
let UDPModule: any;
let nativeEventEmitter: NativeEventEmitter;

try {
  UDPModule = NativeModules.UDPModule;
  
  // Check if we have Platform to get OS info
  const { Platform } = require('react-native');
  const platformOS = Platform?.OS || 'unknown';
  
  // Create event emitter for UDP events if module is available
  if (UDPModule) {
    debug(`UDPModule found in NativeModules on platform: ${platformOS}`);
    
    // Log the available methods for diagnostic purposes
    console.log('[UDPManager] UDPModule available methods:', Object.keys(UDPModule));
    
    // If on iOS, provide guidance about Info.plist requirement
    if (platformOS === 'ios') {
      console.log('[UDPManager] iOS detected - ensure Info.plist has required entries:');
      console.log('- NSLocalNetworkUsageDescription for local network permission');
      console.log('- NSBonjourServices if using mDNS discovery');
    }
    
    nativeEventEmitter = new NativeEventEmitter(UDPModule);
  } else {
    // NO MOCKS! Throw an error if the native module is missing
    const errorMsg = `CRITICAL ERROR: UDPModule not found in NativeModules on ${platformOS}. UDP functionality will not work!`;
    debug(errorMsg);
    console.error(errorMsg);
    
    // On Android and iOS, this is likely a linking issue
    if (platformOS === 'android' || platformOS === 'ios') {
      console.error(`[UDPManager] UDP native module not found on ${platformOS}. This indicates:`);
      console.error('1. The native module is not properly linked');
      console.error('2. Module registration failed during app startup');
      console.error('3. A build or packaging issue with the native modules');
      console.error('Please check your project configuration and rebuild the app.');
    }
    
    throw new Error(`UDPModule not available on ${platformOS}. Device discovery will not work!`);
  }
} catch (error) {
  debug('Error accessing UDPModule: %o', error);
  console.error('[UDPManager] CRITICAL ERROR accessing UDPModule:', error);
  
  // Re-throw the error to make it visible
  throw new Error(`Failed to initialize UDPModule: ${error instanceof Error ? error.message : String(error)}`);
}

/**
 * UDPManager - Manages UDP sockets
 * 
 * This class provides a wrapper around the native UDP module
 * and manages socket creation and event handling.
 * 
 * Event Flow:
 * 1. Native UDP module receives UDP packets and creates events
 * 2. Events include socket ID and payload data
 * 3. Events are emitted with standard names (e.g., 'udp-data')
 * 4. UDPManager filters events by socketId and routes to appropriate socket objects
 * 5. Socket objects call registered event handlers with transformed data
 * 
 * Socket ID Handling:
 * - Socket IDs are assigned by the native module during socket creation
 * - All operations include socket ID as the first parameter
 * - UDPManager normalizes socket IDs to ensure consistent format
 */
export class UDPManager {
  private readonly TAG = 'UDPManager';
  private readonly sockets: Map<string, UDPSocket> = new Map();
  private readonly UDPModule: any;
  private readonly eventEmitter: any;
  private nextSocketId: number = 1;
  private initialized: boolean = false;
  
  // Events
  public readonly onSocketCreated = new OEvent<(socket: UDPSocket) => void>();
  public readonly onSocketClosed = new OEvent<(socketId: string) => void>();
  
  constructor() {
    debug('Created UDPManager instance');
    console.debug('[UDPManager] Created');
    
    // Check if UDPModule is available in NativeModules
    if (!NativeModules.UDPModule) {
      const error = new Error('UDPModule is not available! Device discovery will not work!');
      console.error('[UDPManager] ' + error.message);
      throw error;
    }
    
    // Use the native module
    this.UDPModule = NativeModules.UDPModule;
    debug('Using native UDPModule');
    console.log('[UDPManager] Using native UDPModule');
    
    // Create event emitter for UDP events
    this.eventEmitter = new NativeEventEmitter(this.UDPModule);
    
    // Add diagnostic logging for available events
    console.log('[UDPManager] 🔍 DIAGNOSTIC: Event emitter created');
    
    // Log supported events from the native module if available
    try {
      if (this.UDPModule.supportedEvents) {
        console.log('[UDPManager] 📋 Supported events from native module:', this.UDPModule.supportedEvents());
      } else {
        console.log('[UDPManager] ⚠️ Native module does not expose supportedEvents method');
      }
    } catch (error) {
      console.log('[UDPManager] ⚠️ Error checking supported events:', error);
    }
    
    // Add a test listener for udp-data event to verify event routing
    this.eventEmitter.addListener('udp-data', (event: any) => {
      console.log('[UDPManager] 🎯 TEST LISTENER: Received udp-data event:', event);
    });
    
    // Check if required methods are available
    const requiredMethods = ['createSocket', 'bind', 'send', 'close', 'setBroadcast', 'setDataEventHandler', 'addMembership', 'dropMembership', 'getAddress', 'setTTL', 'setMulticastTTL', 'setMulticastLoopback'];
    const availableMethods = Object.keys(this.UDPModule);
    
    debug('UDPModule methods: %o', JSON.stringify(availableMethods));
    console.debug('[UDPManager] UDPModule methods:', JSON.stringify(availableMethods));
    
    // Check if required methods are available and throw errors if missing
    for (const method of requiredMethods) {
      if (!availableMethods.includes(method)) {
        const errorMsg = `Required method ${method} is not available in UDPModule`;
        debug(errorMsg);
        console.error('[UDPManager] ' + errorMsg);
        throw new Error(errorMsg);
      }
    }
    
    // No need to listen for 'udp-data' events since we now listen for socket-specific events
    // We'll add listeners for each socket when it's created in createSocket method
  }
  
  /**
   * Initialize the UDP manager
   * 
   * This method initializes the UDP manager and prepares it for use.
   * It checks if the manager is already initialized and returns early if it is.
   * 
   * @returns A Promise that resolves when initialization is complete
   */
  public async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    
    debug('Initializing');
    console.debug('[UDPManager] Initializing');
    
    // No additional initialization needed at this time
    
    this.initialized = true;
    debug('Initialized successfully');
    console.debug('[UDPManager] Initialized successfully');
  }
  
  /**
   * Normalize socket ID to a consistent format
   * 
   * This method ensures that socket IDs are consistently represented as strings
   * throughout the JavaScript layer, making it easier to use them as keys in Maps.
   * 
   * @param socketId Socket ID in any format
   * @returns Normalized socket ID as a string
   */
  private normalizeSocketId(socketId: any): string {
    // Convert to string for consistent handling
    return String(socketId);
  }
  
  /**
   * Normalize socket ID for native module calls
   * 
   * This method converts socket IDs to numbers for native module calls,
   * as the native module expects numeric socket IDs.
   * 
   * @param socketId Socket ID in any format
   * @returns Socket ID as a number for native module calls
   */
  private normalizeSocketIdForNative(socketId: any): number {
    // Convert to number for native module calls
    return parseInt(String(socketId), 10);
  }
  
  /**
   * Set up the data event handler for a socket
   * 
   * This method tells the native module to start emitting data events for a socket.
   * It's called automatically when a socket is created.
   * 
   * @param socketId The socket ID
   * @returns A Promise that resolves when the handler is set
   */
  private async setDataEventHandler(socketId: string): Promise<void> {
    try {
      debug('Setting data event handler for socket %s', socketId);
      
      // Convert socket ID to number for native module
      const socketIdNum = this.normalizeSocketIdForNative(socketId);
      
      // Call the native module to set the data event handler
      await this.UDPModule.setDataEventHandler(socketIdNum);
      
      debug('Data event handler set for socket %s', socketId);
    } catch (error) {
      debug('Error setting data event handler for socket %s: %o', socketId, error);
      console.error('[UDPManager] Error setting data event handler for socket', socketId, ':', error);
      
      // Don't throw here, just log the error
    }
  }
  
  /**
   * Create a UDP socket
   * 
   * This method creates a new UDP socket with the specified options.
   * It calls the native module to create the socket and then wraps it
   * with a JavaScript object that provides a Node.js-like API.
   * 
   * The socket object includes methods for binding, sending, and closing,
   * as well as event handling methods like on, once, and removeListener.
   * 
   * @param options Socket options
   * @returns A Promise that resolves to a UDPSocket instance
   */
  public async createSocket(options: UDPSocketOptions = {}): Promise<UDPSocket> {
    debug('Creating socket with options: %o', options);
    
    try {
      // Check if we've reached the maximum number of sockets (5)
      if (this.sockets.size >= 5) {
        throw new Error('Maximum number of sockets (5) reached. The native module only supports socket IDs 1-5.');
      }
      
      // Call the native createSocket method
      const rawSocketId = await this.UDPModule.createSocket(options);
      debug('Socket created with ID: %d', rawSocketId);
      
      // Normalize the socket ID for consistent handling
      const socketId = this.normalizeSocketId(rawSocketId);
      
      // Create socket wrapper with all methods
      const socket: UDPSocket = {
        // Socket properties
        id: rawSocketId,
        options,
        _events: {},
        
        // Socket methods
        bind: async (port = 0, address = '0.0.0.0'): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.bind(this.normalizeSocketIdForNative(socketId), port, address);
            const listeningHandlers = socket._events['listening'];
            if (listeningHandlers && Array.isArray(listeningHandlers)) {
              for (const handler of listeningHandlers) {
                if (typeof handler === 'function') {
                  handler();
                }
              }
            } else if (listeningHandlers && typeof listeningHandlers === 'function') {
              listeningHandlers();
            }
            trackingPromise.resolve();
            } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers && Array.isArray(errorHandlers)) {
              for (const handler of errorHandlers) {
                if (typeof handler === 'function') {
                  handler(error instanceof Error ? error : new Error(String(error)));
                }
              }
            } else if (errorHandlers && typeof errorHandlers === 'function') {
              errorHandlers(error instanceof Error ? error : new Error(String(error)));
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
        
        send: async (msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            // Convert the message to a base64-encoded string for transmission
            let data: string;
            if (typeof msg === 'string') {
              data = Buffer.from(msg, 'utf8').toString('base64');
            } else if (msg instanceof Buffer) {
              data = msg.toString('base64');
            } else {
              data = Buffer.from(msg).toString('base64');
            }
            
            await this.UDPModule.send(this.normalizeSocketIdForNative(socketId), data, port, address);
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers && Array.isArray(errorHandlers)) {
              for (const handler of errorHandlers) {
                if (typeof handler === 'function') {
                  handler(error instanceof Error ? error : new Error(String(error)));
                }
              }
            } else if (errorHandlers && typeof errorHandlers === 'function') {
              errorHandlers(error instanceof Error ? error : new Error(String(error)));
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
          
          close: async (): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.close(this.normalizeSocketIdForNative(socketId));
            this.sockets.delete(socketId);
            this.onSocketClosed.emit(socketId);
            
            const closeHandlers = socket._events['close'];
            if (closeHandlers && Array.isArray(closeHandlers)) {
              for (const handler of closeHandlers) {
                if (typeof handler === 'function') {
                  handler();
                }
              }
            } else if (closeHandlers && typeof closeHandlers === 'function') {
              closeHandlers();
            }
            trackingPromise.resolve();
           } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers && Array.isArray(errorHandlers)) {
              for (const handler of errorHandlers) {
                if (typeof handler === 'function') {
                  handler(error instanceof Error ? error : new Error(String(error)));
                }
              }
            } else if (errorHandlers && typeof errorHandlers === 'function') {
              errorHandlers(error instanceof Error ? error : new Error(String(error)));
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
          
          addMembership: async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.addMembership(
              this.normalizeSocketIdForNative(socketId),
              multicastAddress,
              interfaceAddress
            );
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
          
          dropMembership: async (multicastAddress: string, interfaceAddress?: string): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.dropMembership(
              this.normalizeSocketIdForNative(socketId),
              multicastAddress,
              interfaceAddress
            );
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
          
          setBroadcast: async (flag: boolean): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.setBroadcast(this.normalizeSocketIdForNative(socketId), flag);
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
        
        setTTL: async (ttl: number): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.setTTL(this.normalizeSocketIdForNative(socketId), ttl);
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
        
        setMulticastTTL: async (ttl: number): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.setMulticastTTL(this.normalizeSocketIdForNative(socketId), ttl);
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
        
        setMulticastLoopback: async (flag: boolean): Promise<void> => {
          const trackingPromise = createTrackingPromise<void>();
          
          try {
            await this.UDPModule.setMulticastLoopback(this.normalizeSocketIdForNative(socketId), flag);
            trackingPromise.resolve();
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            trackingPromise.reject(error);
          }
          
          return trackingPromise.promise;
        },
        
        address: () => {
          try {
            return this.UDPModule.getAddress(this.normalizeSocketIdForNative(socketId));
          } catch (error) {
            const errorHandlers = socket._events['error'];
            if (errorHandlers) {
              if (Array.isArray(errorHandlers)) {
                for (const handler of errorHandlers) {
                  if (typeof handler === 'function') {
                    handler(error instanceof Error ? error : new Error(String(error)));
                  }
                }
              } else if (typeof errorHandlers === 'function') {
                errorHandlers(error instanceof Error ? error : new Error(String(error)));
              }
            }
            return null;
          }
        },
        
        // Replace multiple overloaded implementations with a single implementation
        on: (event: 'message' | 'listening' | 'close' | 'error' | string, listener: any): UDPSocket => {
          if (!socket._events[event]) {
            socket._events[event] = [];
          }
          
          if (Array.isArray(socket._events[event])) {
            (socket._events[event] as Array<(...args: any[]) => void>).push(listener);
          } else {
            socket._events[event] = [socket._events[event] as (...args: any[]) => void, listener];
          }
          
          return socket;
        },
        
        addListener: (event: 'message' | 'listening' | 'close' | 'error' | string, listener: any): UDPSocket => {
          // Use type assertion to handle the string event type
          if (event === 'message') {
            return socket.on('message' as 'message', listener);
          } else if (event === 'error') {
            return socket.on('error' as 'error', listener);
          } else if (event === 'listening' || event === 'close') {
            return socket.on(event as 'listening' | 'close', listener);
          } else {
            // For any other string event, use type assertion
            return socket.on(event as any, listener);
          }
        },
        
        once: (event: 'message' | 'listening' | 'close' | 'error' | string, listener: any): UDPSocket => {
          let onceWrapper: any;
          
          if (event === 'message') {
            onceWrapper = (msg: Buffer, rinfo: UDPRemoteInfo) => {
              socket.removeListener(event, onceWrapper);
              listener(msg, rinfo);
            };
            return socket.on('message' as 'message', onceWrapper);
          } else if (event === 'error') {
            onceWrapper = (err: Error) => {
              socket.removeListener(event, onceWrapper);
              listener(err);
            };
            return socket.on('error' as 'error', onceWrapper);
          } else if (event === 'listening' || event === 'close') {
            onceWrapper = () => {
              socket.removeListener(event, onceWrapper);
              listener();
            };
            return socket.on(event as 'listening' | 'close', onceWrapper);
          } else {
            // For any other string event, use type assertion
            onceWrapper = (...args: any[]) => {
              socket.removeListener(event, onceWrapper);
              listener(...args);
            };
            return socket.on(event as any, onceWrapper);
          }
        },
        
        removeListener: (event: string, listener: (...args: any[]) => void): UDPSocket => {
          if (socket._events[event]) {
            if (Array.isArray(socket._events[event])) {
              socket._events[event] = (socket._events[event] as Array<(...args: any[]) => void>)
                .filter((l: (...args: any[]) => void) => l !== listener);
            } else if (socket._events[event] === listener) {
              delete socket._events[event];
            }
          }
          return socket;
        },
        
        emit: (event: UDPSocketEventType, ...args: any[]): boolean => {
          if (!socket._events[event]) {
            return false;
          }
          
          if (Array.isArray(socket._events[event])) {
            const listeners = (socket._events[event] as Array<(...args: any[]) => void>).slice();
            for (const listener of listeners) {
              listener(...args);
            }
            return listeners.length > 0;
          } else if (typeof socket._events[event] === 'function') {
            (socket._events[event] as (...args: any[]) => void)(...args);
            return true;
          }
          
          return false;
        }
      };
      
      // Store the socket in our map
      this.sockets.set(socketId, socket);
      
      // Set up event listeners for this specific socket
      // The native module will emit events with standard names and include socketId in the payload
      // We need to filter these events based on the socketId
      
      // Add listeners for standard events and filter by socketId
      this.eventEmitter.addListener('udp-data', this.createMessageHandler(socketId));
      this.eventEmitter.addListener('udp-error', this.createErrorHandler(socketId));
      this.eventEmitter.addListener('udp-listening', this.createGenericHandler(socketId, 'listening'));
      this.eventEmitter.addListener('udp-close', this.createGenericHandler(socketId, 'close'));
      
      debug('Socket event listeners registered for socket %s', socketId);
      console.log(`[UDPManager] Socket event listeners registered for socket ${socketId}`);
      
      // Notify listeners that a socket was created
      this.onSocketCreated.emit(socket);
      
      return socket;
    } catch (error) {
      debug('Error creating socket: %o', error);
      console.error('[UDPManager] Error creating socket:', error);
      throw new Error(`Error creating socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Create a message event handler for a specific socket
   * 
   * This method creates a handler function that processes message events
   * for a specific socket. It extracts the data and remote info from the
   * event and calls the appropriate message handlers.
   * 
   * @param socketId The socket ID
   * @returns A function that handles message events for the socket
   */
  private createMessageHandler(socketId: string) {
    return (event: any) => {
      // First filter the event to ensure it's for this socket
      if (event.socketId !== parseInt(socketId, 10) && 
          event.socketId !== this.normalizeSocketIdForNative(socketId)) {
        return; // Event is for a different socket
      }
      
      try {
        debug('Received message event for socket %s: %o', socketId, event);
        
        // Enhanced logging to trace UDP packet path
        console.log(`[UDPManager] 📡 UDP PACKET RECEIVED for socket ${socketId} from ${event.address}:${event.port}`, {
          dataLength: event.data ? (typeof event.data === 'string' ? event.data.length : 'unknown') : 0,
          timestamp: new Date().toISOString(),
          eventKeys: event ? Object.keys(event) : []
        });
        
        // Detailed diagnostic logging
        console.log(`[UDPManager] 🔬 DIAGNOSTIC: Message event details:`, {
          socketId,
          eventType: typeof event,
          hasData: !!event.data,
          dataType: event.data ? typeof event.data : 'undefined',
          address: event.address,
          port: event.port,
          family: event.family,
          rawEvent: JSON.stringify(event)
        });
        
        // Get the socket
        const socket = this.sockets.get(socketId);
        if (!socket) {
          debug('Received data for unknown socket: %s', socketId);
          console.warn('[UDPManager] ❌ Received data for unknown socket:', socketId);
          return;
        }
        
        // Extract and ensure message data is a Buffer
        let msg: Buffer;
        if (event.data) {
          // If data is already a Buffer, use it directly
          if (Buffer.isBuffer(event.data)) {
            msg = event.data;
            console.log(`[UDPManager] 📦 Data is already a Buffer (${msg.length} bytes)`);
          } 
          // If data is base64 string, convert to Buffer
          else if (typeof event.data === 'string') {
            try {
              msg = Buffer.from(event.data, 'base64');
              console.log(`[UDPManager] 📦 Converted base64 string to Buffer (${msg.length} bytes)`);
            } catch (e) {
              console.error(`[UDPManager] ❌ Failed to decode base64 string:`, e);
              msg = Buffer.from(event.data);
              console.log(`[UDPManager] 📦 Fallback: Converted string to Buffer (${msg.length} bytes)`);
            }
          } 
          // Otherwise, try to convert to Buffer
          else {
            msg = Buffer.from(event.data);
            console.log(`[UDPManager] 📦 Converted unknown data type to Buffer (${msg.length} bytes)`);
          }
        } else {
          // If no data, create an empty Buffer
          msg = Buffer.alloc(0);
          console.log(`[UDPManager] ⚠️ No data in event, created empty Buffer`);
        }
        
        // Create a fresh rinfo object to avoid mutating frozen objects
        const rinfo: UDPRemoteInfo = {
          address: event.address || '0.0.0.0',
          port: event.port || 0,
          family: event.family || 'IPv4',
          size: msg.length
        };
        
        // Log packet content (first 50 chars if text)
        try {
          const dataPreview = msg.length > 0 ? msg.toString('utf8').substring(0, 50) + (msg.length > 50 ? '...' : '') : '';
          console.log(`[UDPManager] 📦 UDP Packet Content from ${rinfo.address}:${rinfo.port}: ${dataPreview}`);
        } catch (previewError) {
          console.log(`[UDPManager] 📦 UDP Packet Content: (binary data, ${msg.length} bytes)`);
        }
        
        // Call the 'message' event handler if it exists
        const messageHandler = socket._events['message'];
        if (messageHandler) {
          debug('Calling message handler for socket %s', socketId);
          console.log(`[UDPManager] 📨 Forwarding message to registered handlers for socket ${socketId}`);
          
          if (Array.isArray(messageHandler)) {
            console.log(`[UDPManager] 📨 Found ${messageHandler.length} message handlers`);
            for (const handler of messageHandler) {
              if (typeof handler === 'function') {
                handler(msg, rinfo);
              }
            }
          } else if (typeof messageHandler === 'function') {
            console.log(`[UDPManager] 📨 Found single message handler`);
            messageHandler(msg, rinfo);
          }
        } else {
          debug('No message handler registered for socket %s', socketId);
          console.warn(`[UDPManager] ⚠️ No message handler registered for socket ${socketId}`);
        }
      } catch (error) {
        debug('Error handling message event: %o', error);
        console.error('[UDPManager] ❌ Error handling message event:', error);
      }
    };
  }
  
  /**
   * Create an error event handler for a specific socket
   * 
   * This method creates a handler function that processes error events
   * for a specific socket. It creates an Error object from the event
   * and calls the appropriate error handlers.
   * 
   * @param socketId The socket ID
   * @returns A function that handles error events for the socket
   */
  private createErrorHandler(socketId: string) {
    return (event: any) => {
      // First filter the event to ensure it's for this socket
      if (event.socketId !== parseInt(socketId, 10) && 
          event.socketId !== this.normalizeSocketIdForNative(socketId)) {
        return; // Event is for a different socket
      }
      
      try {
        debug('Received error event for socket %s: %o', socketId, event);
        
        // Get the socket
        const socket = this.sockets.get(socketId);
        if (!socket) {
          debug('Received error for unknown socket: %s', socketId);
          console.warn('[UDPManager] ❌ Received error for unknown socket:', socketId);
          return;
        }
        
        // Create an Error object from the event
        const error = new Error(event.message || 'Unknown UDP error');
        if (event.code) {
          (error as any).code = event.code;
        }
        
        // Call the 'error' event handler if it exists
        const errorHandler = socket._events['error'];
        if (errorHandler) {
          debug('Calling error handler for socket %s', socketId);
          if (Array.isArray(errorHandler)) {
            for (const handler of errorHandler) {
              if (typeof handler === 'function') {
                handler(error);
              }
            }
          } else if (typeof errorHandler === 'function') {
            errorHandler(error);
          }
        } else {
          debug('No error handler registered for socket %s', socketId);
          console.error(`[UDPManager] Error on socket ${socketId} (unhandled):`, error);
        }
      } catch (handlerError) {
        debug('Error handling error event: %o', handlerError);
        console.error('[UDPManager] Error handling error event:', handlerError);
      }
    };
  }
  
  /**
   * Create a generic event handler for a specific socket
   * 
   * This method creates a handler function that processes generic events
   * (like 'listening' and 'close') for a specific socket. It calls the
   * appropriate event handlers.
   * 
   * @param socketId The socket ID
   * @param eventName The event name
   * @returns A function that handles the specified event for the socket
   */
  private createGenericHandler(socketId: string, eventName: string) {
    return (event: any) => {
      // First filter the event to ensure it's for this socket
      if (event && event.socketId !== undefined && 
          event.socketId !== parseInt(socketId, 10) && 
          event.socketId !== this.normalizeSocketIdForNative(socketId)) {
        return; // Event is for a different socket
      }
      
      try {
        debug('Received %s event for socket %s', eventName, socketId);
        
        // Get the socket
        const socket = this.sockets.get(socketId);
        if (!socket) {
          debug('Received %s for unknown socket: %s', eventName, socketId);
          console.warn(`[UDPManager] ❌ Received ${eventName} for unknown socket:`, socketId);
          return;
        }
        
        // Call the event handler if it exists
        const handler = socket._events[eventName];
        if (handler) {
          debug('Calling %s handler for socket %s', eventName, socketId);
          if (Array.isArray(handler)) {
            for (const fn of handler) {
              if (typeof fn === 'function') {
                fn();
              }
            }
          } else if (typeof handler === 'function') {
            handler();
          }
        } else {
          debug('No %s handler registered for socket %s', eventName, socketId);
        }
      } catch (error) {
        debug('Error handling %s event: %o', eventName, error);
        console.error(`[UDPManager] Error handling ${eventName} event:`, error);
      }
    };
  }
  
  /**
   * Get all active sockets
   * 
   * This method returns an array of all active sockets managed by this instance.
   * 
   * @returns An array of UDPSocket instances
   */
  public getSockets(): UDPSocket[] {
    const sockets = Array.from(this.sockets.values());
    debug('Getting all sockets: %d active', sockets.length);
    console.log('[UDPManager] Getting all sockets:', sockets.length, 'active');
    return sockets;
  }
  
  /**
   * Shutdown the UDP manager and close all sockets
   * 
   * This method closes all sockets and removes all event listeners.
   * It should be called when the app is shutting down or when UDP
   * functionality is no longer needed.
   * 
   * @returns A Promise that resolves when shutdown is complete
   */
  public async shutdown(): Promise<void> {
    debug('Shutting down UDP manager');
    console.log('[UDPManager] Shutting down UDP manager');
    
    // Close all sockets
    const sockets = this.getSockets();
    for (const socket of sockets) {
      try {
        await socket.close();
      } catch (error) {
        debug('Error closing socket during shutdown: %o', error);
        console.error('[UDPManager] Error closing socket during shutdown:', error);
      }
    }
    
    // Remove event listeners
    this.eventEmitter.removeAllListeners('udp-data');
    
    // When we add support for more event types, we'll need to remove those listeners as well
    // this.eventEmitter.removeAllListeners('message');
    // this.eventEmitter.removeAllListeners('listening');
    // this.eventEmitter.removeAllListeners('error');
    // this.eventEmitter.removeAllListeners('close');
    
    debug('UDP manager shutdown complete');
    console.log('[UDPManager] UDP manager shutdown complete');
  }

  /**
   * Remove a socket from the manager
   * 
   * This method removes a socket from the manager's internal map
   * and emits a socketClosed event.
   * 
   * @param id The socket ID
   */
  private removeSocket(id: number) {
    if (this.sockets.has(String(id))) {
      this.sockets.delete(String(id));
      this.onSocketClosed.emit(String(id));
    }
  }

  /**
   * Get network interfaces
   * 
   * This method returns information about the device's network interfaces.
   * It's useful for determining which interfaces are available for binding.
   * 
   * @returns A promise that resolves to an object containing network interfaces
   */
  public async getNetworkInterfaces(): Promise<any> {
    try {
      debug('Getting network interfaces');
      
      if (!this.UDPModule || !this.UDPModule.getNetworkInterfaces) {
        debug('getNetworkInterfaces not available in UDPModule');
        console.warn('[UDPManager] getNetworkInterfaces not available in UDPModule');
        return {};
      }
      
      const interfaces = await this.UDPModule.getNetworkInterfaces();
      debug('Network interfaces: %o', interfaces);
      console.debug('[UDPManager] Network interfaces:', interfaces);
      
      return interfaces;
    } catch (error) {
      debug('Error getting network interfaces: %o', error);
      console.error('[UDPManager] Error getting network interfaces:', error);
      return {};
    }
  }

  /**
   * Check network permissions
   * 
   * This method checks if the app has the necessary permissions to use UDP.
   * It's useful for diagnosing permission issues.
   * 
   * @returns A promise that resolves to an object containing network permission information
   */
  public async checkNetworkPermissions(): Promise<any> {
    try {
      debug('Checking network permissions');
      
      if (!this.UDPModule || !this.UDPModule.checkNetworkPermissions) {
        debug('checkNetworkPermissions not available in UDPModule');
        console.warn('[UDPManager] checkNetworkPermissions not available in UDPModule');
        return {};
      }
      
      const permissions = await this.UDPModule.checkNetworkPermissions();
      debug('Network permissions: %o', permissions);
      console.debug('[UDPManager] Network permissions:', permissions);
      
      return permissions;
    } catch (error) {
      debug('Error checking network permissions: %o', error);
      console.error('[UDPManager] Error checking network permissions:', error);
      return {};
    }
  }

  /**
   * Test UDP connectivity by sending a test packet and listening for a response
   * 
   * This method tests UDP connectivity by sending a test packet to a specified
   * address and port and waiting for a response. It's useful for diagnosing
   * network connectivity issues.
   * 
   * @param targetAddress Target address to test connectivity with
   * @param targetPort Target port to test connectivity with
   * @param timeout Timeout in milliseconds (default: 5000)
   * @returns A promise that resolves to an object containing test results
   */
  public async testUDPConnectivity(targetAddress: string, targetPort: number, timeout: number = 5000): Promise<any> {
    try {
      debug('Testing UDP connectivity to %s:%d', targetAddress, targetPort);
      
      // Create a test socket
      const socket = await this.createSocket({ debug: true });
      if (!socket) {
        debug('Failed to create test socket');
        return { success: false, error: 'Failed to create test socket' };
      }
      
      // Bind to a random port
      await socket.bind(0, '0.0.0.0');
      
      // Enable broadcast
      await socket.setBroadcast(true);
      
      // Get socket info
      const socketInfo = await socket.address();
      if (!socketInfo) {
        debug('Failed to get socket address');
        return { success: false, error: 'Failed to get socket address' };
      }
      
      debug('Test socket bound to %s:%d', socketInfo.address, socketInfo.port);
      
      // Create a promise that will resolve when we receive a response
      const responsePromise = new Promise<any>((resolve) => {
        // Set up message handler
        socket.on('message', (msg: Buffer, rinfo: any) => {
          debug('Received response from %s:%d: %s', rinfo.address, rinfo.port, msg.toString('utf8'));
          resolve({
            success: true,
            response: {
              data: msg.toString('utf8'),
              address: rinfo.address,
              port: rinfo.port
            }
          });
        });
        
        // Set timeout
        setTimeout(() => {
          resolve({ success: false, error: 'Timeout waiting for response' });
        }, timeout);
      });
      
      // Send test packet
      const testMessage = `UDP-TEST-${Date.now()}`;
      debug('Sending test message to %s:%d: %s', targetAddress, targetPort, testMessage);
      
      await socket.send(testMessage, targetPort, targetAddress);
      
      // Wait for response or timeout
      const result = await responsePromise;
      
      // Close the socket
      await socket.close();
      
      return result;
    } catch (error) {
      debug('Error testing UDP connectivity: %o', error);
      console.error('[UDPManager] Error testing UDP connectivity:', error);
      return { success: false, error: String(error) };
    }
  }

  /**
   * Run a UDP loopback test to verify that sending and receiving is working
   * 
   * This method tests UDP functionality by creating two sockets, binding one
   * to a port, and sending a message from the other to that port. It then
   * waits for the message to be received and verifies that it matches the
   * sent message.
   * 
   * This is useful for diagnosing UDP functionality issues and verifying
   * that the UDP module is working correctly.
   * 
   * @returns Promise that resolves with test results including success/failure and timing data
   */
  public async testUDPLoopback(): Promise<any> {
    const TEST_PORT = 54321;
    const TEST_MESSAGE = `LOOPBACK-TEST-${Date.now()}`;
    const TIMEOUT_MS = 3000;
    
    debug('Starting UDP loopback test on port %d', TEST_PORT);
    console.log(`[UDPManager] Starting UDP loopback test on port ${TEST_PORT}`);
    
    // Track timing for diagnostics
    const startTime = Date.now();
    const results: any = {
      success: false,
      startTime,
      endTime: 0,
      duration: 0,
      error: null,
      receivedData: null,
      socketsCreated: false,
      listenerBound: false,
      senderCreated: false,
      messageSent: false,
    };
    
    try {
      // Create receiver socket
      const receiver = await this.createSocket({ 
        debug: true,
        reuseAddr: true,
        type: 'udp4'
      });
      
      if (!receiver) {
        throw new Error('Failed to create receiver socket');
      }
      
      results.socketsCreated = true;
      debug('Created receiver socket');
      console.log('[UDPManager] Created receiver socket');
      
      // Create a promise that will resolve when we receive the message
      const receivePromise = new Promise<any>((resolve, reject) => {
        // Set timeout
        const timeout = setTimeout(() => {
          debug('UDP loopback test timed out after %dms', TIMEOUT_MS);
          console.log(`[UDPManager] UDP loopback test timed out after ${TIMEOUT_MS}ms`);
          reject(new Error(`Timeout after ${TIMEOUT_MS}ms`));
        }, TIMEOUT_MS);
        
        // Set up message handler
        receiver.on('message', (msg: Buffer, rinfo: any) => {
          clearTimeout(timeout);
          debug('Received loopback test message from %s:%d: %s', 
                rinfo.address, rinfo.port, msg.toString('utf8'));
          console.log(`[UDPManager] Received loopback message from ${rinfo.address}:${rinfo.port}: ${msg.toString('utf8')}`);
          
          resolve({
            message: msg.toString('utf8'),
            rinfo
          });
        });
        
        // Also add more verbose error handling
        receiver.on('error', (err: any) => {
          debug('Receiver socket error: %o', err);
          console.error('[UDPManager] Receiver socket error:', err);
          
          // Don't reject here, let the timeout handle it
          // as we still want to continue with cleanup
        });
      });
      
      // Bind the receiver socket
      debug('Binding receiver to 127.0.0.1:%d', TEST_PORT);
      console.log(`[UDPManager] Binding receiver to 127.0.0.1:${TEST_PORT}`);
      
      await receiver.bind(TEST_PORT, '0.0.0.0');
      results.listenerBound = true;
      
      debug('Receiver bound successfully');
      console.log('[UDPManager] Receiver bound successfully');
      
      // Create sender socket
      const sender = await this.createSocket({
        debug: true,
        type: 'udp4'
      });
      
      if (!sender) {
        throw new Error('Failed to create sender socket');
      }
      
      results.senderCreated = true;
      debug('Created sender socket');
      console.log('[UDPManager] Created sender socket');
      
      // Send the test message
      debug('Sending test message to 127.0.0.1:%d: %s', TEST_PORT, TEST_MESSAGE);
      console.log(`[UDPManager] Sending test message to 127.0.0.1:${TEST_PORT}: ${TEST_MESSAGE}`);
      
      await sender.send(TEST_MESSAGE, TEST_PORT, '127.0.0.1');
      results.messageSent = true;
      
      debug('Test message sent');
      console.log('[UDPManager] Test message sent');
      
      // Also send to localhost - trying alternative addresses
      debug('Sending test message to localhost:%d: %s', TEST_PORT, TEST_MESSAGE);
      console.log(`[UDPManager] Sending test message to localhost:${TEST_PORT}: ${TEST_MESSAGE}`);
      await sender.send(TEST_MESSAGE, TEST_PORT, 'localhost');
      
      // Wait for the response or timeout
      try {
        const receiveResult = await receivePromise;
        
        results.success = receiveResult.message === TEST_MESSAGE;
        results.receivedData = receiveResult;
        
        debug('Loopback test succeeded: %o', receiveResult);
        console.log(`[UDPManager] Loopback test succeeded:`, receiveResult);
      } catch (receiveError) {
        debug('Error waiting for loopback response: %o', receiveError);
        console.error('[UDPManager] Error waiting for loopback response:', receiveError);
        results.error = String(receiveError);
      }
      
      // Clean up
      debug('Closing test sockets');
      console.log('[UDPManager] Closing test sockets');
      
      await sender.close();
      await receiver.close();
      
    } catch (error) {
      debug('Loopback test error: %o', error);
      console.error('[UDPManager] Loopback test error:', error);
      results.error = String(error);
    }
    
    // Calculate timing
    results.endTime = Date.now();
    results.duration = results.endTime - results.startTime;
    
    // Log detailed results
    debug('UDP loopback test complete: %o', results);
    console.log('[UDPManager] UDP loopback test complete:', 
                results.success ? 'SUCCESS' : 'FAILED', 
                `(${results.duration}ms)`,
                results.error ? `Error: ${results.error}` : '');
    
    return results;
  }

  /**
   * Close all sockets
   * 
   * This method closes all open sockets managed by this instance.
   * It's useful for cleanup during application lifecycle events.
   * 
   * @returns A Promise that resolves when all sockets have been closed
   */
  public async closeAllSockets(): Promise<void> {
    debug('Closing all sockets');
    
    // Create a copy of the sockets Map entries to avoid modification during iteration
    const socketEntries = Array.from(this.sockets.entries());
    
    // Close each socket
    const closePromises = socketEntries.map(async ([socketId, socket]) => {
      try {
        debug('Closing socket %s', socketId);
        await socket.close();
        debug('Socket %s closed successfully', socketId);
      } catch (error) {
        debug('Error closing socket %s: %o', socketId, error);
        console.error(`[UDPManager] Error closing socket ${socketId}:`, error);
        // Don't rethrow - we want to try to close all sockets
      }
    });
    
    // Wait for all sockets to close
    await Promise.all(closePromises);
    
    debug('All sockets closed');
  }
} 
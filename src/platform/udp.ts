/**
 * UDP Module wrapper for React Native
 * 
 * This file provides a TypeScript wrapper for the native UDPModule 
 * implementation in iOS/Android.
 */
import { TurboModuleRegistry, NativeModules, NativeEventEmitter } from 'react-native';
// Import Buffer type for compatibility
import { Buffer } from 'buffer';

/**
 * Interface for the native UDPModule based on UDPModuleSpec.h
 * Uses promises instead of callbacks to match the native implementation
 */
interface UDPModuleInterface {
  // Core socket operations
  createSocket(options: any): Promise<number>;
  bind(socketId: number, port: number, address: string): Promise<void>;
  send(socketId: number, message: string, port: number, address: string): Promise<void>;
  close(socketId: number): Promise<void>;
  
  // Multicast operations
  addMembership(socketId: number, multicastAddress: string, interfaceAddress: string): Promise<void>;
  dropMembership(socketId: number, multicastAddress: string, interfaceAddress: string): Promise<void>;
  
  // Socket configuration
  setBroadcast(socketId: number, flag: boolean): Promise<void>;
  getAddress(socketId: number): Promise<string>;
  setTTL(socketId: number, ttl: number): Promise<void>;
  setMulticastTTL(socketId: number, ttl: number): Promise<void>;
  setMulticastLoopback(socketId: number, flag: boolean): Promise<void>;
  
  // Event handling
  setDataEventHandler(socketId: number): Promise<void>;
  addListener(eventName: string): void;
  removeListener(eventName: string): void;
  
  // Constants
  getConstants?(): {
    name: string;
    version: string;
  };
}

// Get the native module directly - no fallback
let UDPModule: UDPModuleInterface;

try {
  UDPModule = TurboModuleRegistry.get<UDPModuleInterface>('UDPModule') || 
              NativeModules.UDPModule as UDPModuleInterface;
              
  if (!UDPModule) {
    throw new Error('UDPModule not found in TurboModuleRegistry or NativeModules');
  }
  
  console.log('UDPModule native module is available.');
} catch (error) {
  console.error('Failed to get UDPModule:', error);
  throw new Error('UDPModule is required but not available');
}

// Create a native event emitter for handling all UDP events
const eventEmitter = new NativeEventEmitter(UDPModule as any);

// Register for UDP events with the native module - only needs to be done once
// The native module now uses standard event names
UDPModule.addListener('udp-data');
UDPModule.addListener('udp-error');
UDPModule.addListener('udp-listening');
UDPModule.addListener('udp-close');

/**
 * Enhanced UDP socket interface with multicast support
 */
export interface UDPSocket {
  // Core socket operations
  bind: (port: number, address?: string) => Promise<void>;
  send: (message: string | Buffer | Uint8Array, host: string, port: number) => Promise<void>;
  close: () => Promise<void>;
  
  // Multicast operations
  addMembership: (multicastAddress: string, interfaceAddress?: string) => Promise<void>;
  dropMembership: (multicastAddress: string, interfaceAddress?: string) => Promise<void>;
  
  // Socket configuration
  setBroadcast: (flag: boolean) => Promise<void>;
  getAddress: () => Promise<string>;
  setTTL: (ttl: number) => Promise<void>;
  setMulticastTTL: (ttl: number) => Promise<void>;
  setMulticastLoopback: (flag: boolean) => Promise<void>;
  
  // Event handling
  addListener: (eventType: string, listener: (...args: any[]) => void) => void;
  removeListener: (eventType: string, listener: (...args: any[]) => void) => void;
}

/**
 * Create a UDP socket
 */
export function createSocket(options: any = {}): Promise<UDPSocket> {
  return UDPModule.createSocket(options)
    .then((socketId) => {
      const socket: UDPSocket = {
        bind: (port, address = '0.0.0.0') => {
          return UDPModule.bind(socketId, port, address);
        },
        send: (message, host, port) => {
          // Convert message to base64 string
          let data: string;
          if (Buffer.isBuffer(message)) {
            data = message.toString('base64');
          } else if (message instanceof Uint8Array) {
            data = Buffer.from(message).toString('base64');
          } else {
            data = Buffer.from(String(message)).toString('base64');
          }
          return UDPModule.send(socketId, data, port, host);
        },
        close: () => {
          return UDPModule.close(socketId);
        },
        
        // Multicast operations
        addMembership: (multicastAddress, interfaceAddress = '0.0.0.0') => {
          return UDPModule.addMembership(socketId, multicastAddress, interfaceAddress);
        },
        dropMembership: (multicastAddress, interfaceAddress = '0.0.0.0') => {
          return UDPModule.dropMembership(socketId, multicastAddress, interfaceAddress);
        },
        
        // Socket configuration
        setBroadcast: (flag) => {
          return UDPModule.setBroadcast(socketId, flag);
        },
        getAddress: () => {
          return UDPModule.getAddress(socketId);
        },
        setTTL: (ttl) => {
          return UDPModule.setTTL(socketId, ttl);
        },
        setMulticastTTL: (ttl) => {
          return UDPModule.setMulticastTTL(socketId, ttl);
        },
        setMulticastLoopback: (flag) => {
          return UDPModule.setMulticastLoopback(socketId, flag);
        },
        
        // Event handling
        addListener: (eventType, listener) => {
          if (eventType === 'message') {
            UDPModule.setDataEventHandler(socketId)
              .then(() => {
                // Listen to the generic 'udp-data' event and filter by socketId in the payload
                const subscription = eventEmitter.addListener('udp-data', (data) => {
                  // Only forward events for this socket
                  if (data && data.socketId === socketId) {
                    listener(data);
                  }
                });
              })
              .catch(error => {
                console.error(`Failed to set data event handler for socket ${socketId}:`, error);
              });
          }
          
          // Add support for other event types
          if (eventType === 'error') {
            // Listen to the generic 'udp-error' event and filter by socketId
            eventEmitter.addListener('udp-error', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
          }
          
          if (eventType === 'listening') {
            // Listen to the generic 'udp-listening' event and filter by socketId
            eventEmitter.addListener('udp-listening', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
          }
          
          if (eventType === 'close') {
            // Listen to the generic 'udp-close' event and filter by socketId
            eventEmitter.addListener('udp-close', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
          }
        },
        removeListener: (eventType, listener) => {
          // Note: We can't selectively remove individual listeners with the current API
          // This is a limitation of the NativeEventEmitter implementation
          // For a complete solution, we would need to track subscriptions
          
          // For now, we could manually remove all listeners for this socket by using
          // filter functions and re-adding other sockets' listeners, but this is complex
          
          // Instead, we warn the user that removeListener has limitations
          console.warn(`UDP socket ${socketId}: removeListener called, but can't selectively remove listeners. Consider using close() instead.`);
        }
      };
      
      return socket;
    });
}

console.log('[UDP] Native UDP Module initialized'); 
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
  send(socketId: number, message: string, port: number, address: string, options?: any): Promise<void>;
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
  removeListeners(count: number): void;
  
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
  removeAllListeners: (eventType: string) => void;
}

// Track subscriptions for each socket
const subscriptions: Record<number, any[]> = {};

/**
 * Create a UDP socket
 */
export function createSocket(options: any = {}): Promise<UDPSocket> {
  return UDPModule.createSocket(options)
    .then((socketId) => {
      // Initialize subscription array for this socket
      subscriptions[socketId] = [];
      
      const socket: UDPSocket = {
        bind: (port, address = '0.0.0.0') => {
          return UDPModule.bind(socketId, port, address);
        },
        send: (message, host, port) => {
          // Convert message to base64 string
          let data: string;
          
          // Ensure message is not null or undefined
          if (message === null || message === undefined) {
            console.error('[UDP] Cannot send null or undefined message');
            return Promise.reject(new Error('Message cannot be null or undefined'));
          }
          
          try {
            if (Buffer.isBuffer(message)) {
              data = message.toString('base64');
            } else if (message instanceof Uint8Array) {
              data = Buffer.from(message).toString('base64');
            } else {
              data = Buffer.from(String(message)).toString('base64');
            }
            
            // Validate the parameters before sending
            if (!data) {
              return Promise.reject(new Error('Failed to encode message to base64'));
            }
            
            if (!host) {
              return Promise.reject(new Error('Destination host is required'));
            }
            
            if (!port || port <= 0 || port > 65535) {
              return Promise.reject(new Error(`Invalid port: ${port}`));
            }
            
            return UDPModule.send(socketId, data, port, host, {});
          } catch (error) {
            return Promise.reject(error);
          }
        },
        close: () => {
          // Clean up all subscriptions when socket is closed
          if (subscriptions[socketId]) {
            subscriptions[socketId].forEach(sub => sub.remove());
            delete subscriptions[socketId];
          }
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
        
        // Event handling - key improvement here
        addListener: (eventType, listener) => {
          if (eventType === 'message') {
            // Make sure we're set up to receive data events
            UDPModule.setDataEventHandler(socketId)
              .then(() => {
                // Create subscription specific to this socket
                const subscription = eventEmitter.addListener('udp-data', (data) => {
                  // Only forward events for this socket
                  if (data && data.socketId === socketId) {
                    listener(data);
                  }
                });
                
                // Store subscription for cleanup
                if (subscriptions[socketId]) {
                  subscriptions[socketId].push(subscription);
                }
              })
              .catch(error => {
                console.error(`Failed to set data event handler for socket ${socketId}:`, error);
              });
          } else if (eventType === 'error') {
            const subscription = eventEmitter.addListener('udp-error', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
            
            if (subscriptions[socketId]) {
              subscriptions[socketId].push(subscription);
            }
          } else if (eventType === 'listening') {
            const subscription = eventEmitter.addListener('udp-listening', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
            
            if (subscriptions[socketId]) {
              subscriptions[socketId].push(subscription);
            }
          } else if (eventType === 'close') {
            const subscription = eventEmitter.addListener('udp-close', (data) => {
              if (data && data.socketId === socketId) {
                listener(data);
              }
            });
            
            if (subscriptions[socketId]) {
              subscriptions[socketId].push(subscription);
            }
          }
        },
        removeAllListeners: (eventType) => {
          // Remove all listeners for a specific event type
          if (subscriptions[socketId]) {
            subscriptions[socketId] = subscriptions[socketId].filter(sub => {
              if (sub.eventType === eventType) {
                sub.remove();
                return false;
              }
              return true;
            });
          }
        }
      };
      
      return socket;
    });
}

console.log('[UDP] Native UDP Module initialized'); 
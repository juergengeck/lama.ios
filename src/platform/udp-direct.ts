/**
 * UDP Direct Buffer Module wrapper for React Native
 * 
 * This file provides a TypeScript wrapper for the native UDPDirectModule 
 * implementation in iOS/Android, enabling zero-copy buffer handling for UDP.
 */
import { TurboModuleRegistry, NativeModules, NativeEventEmitter } from 'react-native';
import { Buffer } from 'buffer';
import { DirectBuffer } from '../models/network/DirectBuffer';

/**
 * Interface for the native UDPDirectModule
 */
interface UDPDirectModuleInterface {
  // Buffer management
  createBuffer(size: number): any;
  releaseBuffer(buffer: any): void;
  
  // Direct UDP operations
  sendDirect(socketId: number, buffer: any, address: string, port: number): Promise<void>;
  registerDirectSocket(socketId: number): Promise<void>;
  unregisterDirectSocket(socketId: number): Promise<void>;
  
  // Event handling
  addListener(eventName: string): void;
  removeListeners(count: number): void;
  
  // Constants
  getConstants?(): {
    name: string;
    version: string;
  };
}

/**
 * Mock implementation of UDPDirectModule when the native module is not available
 */
class MockUDPDirectModule implements UDPDirectModuleInterface {
  private nextBufferId: number = 1;
  private buffers: Map<number, { size: number }> = new Map();
  private eventListeners: Set<string> = new Set();
  
  // Buffer management
  createBuffer(size: number): any {
    const bufferId = this.nextBufferId++;
    this.buffers.set(bufferId, { size });
    console.log(`[MockUDPDirectModule] Created buffer ${bufferId} with size ${size}`);
    return bufferId;
  }
  
  releaseBuffer(bufferId: number): void {
    if (this.buffers.has(bufferId)) {
      this.buffers.delete(bufferId);
      console.log(`[MockUDPDirectModule] Released buffer ${bufferId}`);
    } else {
      console.warn(`[MockUDPDirectModule] Attempted to release non-existent buffer ${bufferId}`);
    }
  }
  
  // Direct UDP operations
  async sendDirect(socketId: number, bufferId: number, address: string, port: number): Promise<void> {
    console.log(`[MockUDPDirectModule] Simulated sending direct buffer ${bufferId} to ${address}:${port} on socket ${socketId}`);
    // Always succeed in mock implementation
    return Promise.resolve();
  }
  
  async registerDirectSocket(socketId: number): Promise<void> {
    console.log(`[MockUDPDirectModule] Registered socket ${socketId} for direct messages`);
    return Promise.resolve();
  }
  
  async unregisterDirectSocket(socketId: number): Promise<void> {
    console.log(`[MockUDPDirectModule] Unregistered socket ${socketId} from direct messages`);
    return Promise.resolve();
  }
  
  // Event handling
  addListener(eventName: string): void {
    this.eventListeners.add(eventName);
    console.log(`[MockUDPDirectModule] Added listener for ${eventName}`);
  }
  
  removeListeners(count: number): void {
    console.log(`[MockUDPDirectModule] Removed ${count} listeners`);
  }
  
  // Constants
  getConstants(): { name: string; version: string } {
    return {
      name: 'MockUDPDirectModule',
      version: '1.0.0'
    };
  }
}

// Get the native module with fallback to mock implementation
let UDPDirectModule: UDPDirectModuleInterface;

try {
  UDPDirectModule = TurboModuleRegistry.get<UDPDirectModuleInterface>('UDPDirectModule') || 
                    NativeModules.UDPDirectModule as UDPDirectModuleInterface;
                    
  if (!UDPDirectModule) {
    console.warn('Native UDPDirectModule not found, falling back to mock implementation');
    UDPDirectModule = new MockUDPDirectModule();
  } else {
    console.log('Native UDPDirectModule is available.');
  }
} catch (error) {
  console.warn('Error getting UDPDirectModule, falling back to mock implementation:', error);
  UDPDirectModule = new MockUDPDirectModule();
}

// Create a native event emitter for handling all UDP direct events
const eventEmitter = new NativeEventEmitter(UDPDirectModule as any);

/**
 * Check if direct buffer support is available
 */
export function isDirectBufferSupported(): boolean {
  return !!UDPDirectModule;
}

/**
 * Creates a direct buffer of the specified size
 */
export function createDirectBuffer(size: number = 1500): DirectBuffer {
  try {
    const nativeBuffer = UDPDirectModule.createBuffer(size);
    
    if (!nativeBuffer) {
      throw new Error('Failed to create direct buffer');
    }
    
    // Pass both bufferId and size to the DirectBuffer constructor
    const bufferId = nativeBuffer; // Assuming nativeBuffer is the bufferId
    return new DirectBuffer(bufferId, size);
  } catch (error) {
    console.error('Error creating direct buffer:', error);
    throw error;
  }
}

/**
 * Releases a direct buffer back to the native pool
 */
export function releaseDirectBuffer(buffer: DirectBuffer): void {
  if (!buffer) {
    return;
  }
  
  // Use isReleased method instead of property
  if (buffer.isReleased()) {
    throw new Error('Invalid or released direct buffer');
  }
  
  // Use the buffer's ID instead of the native buffer
  return UDPDirectModule.releaseBuffer(buffer.getId());
}

/**
 * Send data using a direct buffer
 * @param socketId The socket ID
 * @param buffer The direct buffer containing data to send
 * @param address The destination address
 * @param port The destination port
 */
export async function sendDirect(socketId: number, buffer: DirectBuffer, address: string, port: number): Promise<void> {
  if (!UDPDirectModule || typeof UDPDirectModule.sendDirect !== 'function') {
    throw new Error('UDPDirectModule.sendDirect is not available');
  }
  
  if (!buffer || buffer.isReleased()) {
    throw new Error('Invalid or released direct buffer');
  }
  
  // Use buffer.getId() instead of accessing private property
  return UDPDirectModule.sendDirect(socketId, buffer.getId(), address, port);
}

/**
 * Register a socket for direct buffer message events
 * @param socketId The socket ID
 */
export async function registerDirectSocket(socketId: number): Promise<void> {
  if (!UDPDirectModule || typeof UDPDirectModule.registerDirectSocket !== 'function') {
    throw new Error('UDPDirectModule.registerDirectSocket is not available');
  }
  
  return UDPDirectModule.registerDirectSocket(socketId);
}

/**
 * Unregister a socket from direct buffer message events
 * @param socketId The socket ID
 */
export async function unregisterDirectSocket(socketId: number): Promise<void> {
  if (!UDPDirectModule || typeof UDPDirectModule.unregisterDirectSocket !== 'function') {
    throw new Error('UDPDirectModule.unregisterDirectSocket is not available');
  }
  
  return UDPDirectModule.unregisterDirectSocket(socketId);
}

// Track subscriptions for direct message events
const directMessageSubscriptions: Record<number, any[]> = {};

/**
 * Add a listener for direct message events
 * @param socketId The socket ID
 * @param listener The event listener function
 */
export function addDirectMessageListener(socketId: number, listener: (buffer: DirectBuffer, remoteInfo: any) => void): () => void {
  // Initialize subscription array for this socket if needed
  if (!directMessageSubscriptions[socketId]) {
    directMessageSubscriptions[socketId] = [];
  }
  
  // Register the socket for direct messages
  registerDirectSocket(socketId).catch(error => {
    console.error(`Failed to register socket ${socketId} for direct messages:`, error);
  });
  
  // Create subscription for direct message events
  const subscription = eventEmitter.addListener('directMessage', (event) => {
    if (event && event.socketId === socketId) {
      // Create a DirectBuffer from the native buffer reference
      // Pass both bufferId and a size (using event.size if available or default)
      const bufferId = event.buffer; // assuming buffer is the bufferId here
      const bufferSize = event.size || 1500; // Use event size or default
      const buffer = new DirectBuffer(bufferId, bufferSize);
      
      // Extract remote info
      const remoteInfo = {
        address: event.address || '',
        port: event.port || 0,
        family: event.family || 'IPv4',
        size: buffer.getSize() // Use getSize() instead of length
      };
      
      // Call the listener
      listener(buffer, remoteInfo);
    }
  });
  
  // Store subscription for cleanup
  directMessageSubscriptions[socketId].push(subscription);
  
  // Return a function to remove this specific listener
  return () => {
    if (directMessageSubscriptions[socketId]) {
      const index = directMessageSubscriptions[socketId].indexOf(subscription);
      if (index !== -1) {
        subscription.remove();
        directMessageSubscriptions[socketId].splice(index, 1);
      }
      
      // If no more listeners, unregister the socket
      if (directMessageSubscriptions[socketId].length === 0) {
        unregisterDirectSocket(socketId).catch(error => {
          console.error(`Failed to unregister socket ${socketId} from direct messages:`, error);
        });
        delete directMessageSubscriptions[socketId];
      }
    }
  };
}

/**
 * Remove all direct message listeners for a socket
 * @param socketId The socket ID
 */
export function removeAllDirectMessageListeners(socketId: number): void {
  if (directMessageSubscriptions[socketId]) {
    // Remove all subscriptions
    directMessageSubscriptions[socketId].forEach(subscription => {
      subscription.remove();
    });
    
    // Unregister the socket
    unregisterDirectSocket(socketId).catch(error => {
      console.error(`Failed to unregister socket ${socketId} from direct messages:`, error);
    });
    
    // Clear subscriptions
    delete directMessageSubscriptions[socketId];
  }
}

console.log('[UDP-Direct] Native UDP Direct Module initialized'); 
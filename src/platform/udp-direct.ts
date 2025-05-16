/**
 * UDP Direct Buffer Platform Interface
 *
 * Provides efficient, zero-copy UDP communication using direct buffer access.
 * This module interfaces with the native UDPDirectModule Turbo Module
 * to enable high-performance networking.
 */

import { checkDirectBufferSupport, createDirectBuffer as createBuffer, releaseDirectBuffer as releaseBuffer, DirectBuffer } from '../models/network/DirectBuffer';
import { NativeModules } from 'react-native';
import Debug from 'debug';

// Setup debug logging
const debug = Debug('one:platform:udp-direct');

// Get the native module - fail immediately if not available
const UDPDirectModule = NativeModules.UDPDirectModule;
if (!UDPDirectModule) {
  throw new Error('UDPDirectModule native module not available - direct buffer support is required');
}

// Validate that required methods are available - fail fast
const requiredMethods = [
  'createDirectBuffer',
  'releaseDirectBuffer',
  'sendWithDirectBuffer',
  'receiveWithDirectBuffer'
];

for (const method of requiredMethods) {
  if (typeof UDPDirectModule[method] !== 'function') {
    throw new Error(
      `UDPDirectModule.${method} is not a function — direct buffer support requires these to be callable methods`
    );
  }
}

debug('UDPDirectModule loaded successfully with all required methods');

// Reference counting for proper lifecycle management
let globalInstanceRefCount = 0;
let isInitialized = false;
let shutdownPromise: Promise<void> | null = null;
let isShuttingDown = false;

/**
 * DirectBufferManager implementation with proper lifecycle management
 * 
 * This class follows the singleton pattern with reference counting
 * to ensure resources are properly initialized and cleaned up.
 */
class DirectBufferManager {
  private static instance: DirectBufferManager | null = null;
  
  private constructor() {
    // Verify support before allowing instantiation
    if (!checkDirectBufferSupport()) {
      throw new Error('Direct buffer support is not available - check native module implementation');
    }
    debug('DirectBufferManager constructed');
  }
  
  /**
   * Get the singleton instance of the DirectBufferManager
   */
  public static getInstance(): DirectBufferManager {
    if (!DirectBufferManager.instance) {
      debug('Creating new DirectBufferManager instance');
      DirectBufferManager.instance = new DirectBufferManager();
    }
    return DirectBufferManager.instance;
  }
  
  /**
   * Check if direct buffer support is available on this platform
   */
  public isSupported(): boolean {
    return true; // We already checked in constructor
  }
  
  /**
   * Check if the manager has been initialized
   */
  public isInitialized(): boolean {
    return isInitialized;
  }
  
  /**
   * Initialize the direct buffer system
   */
  public async init(): Promise<void> {
    if (isInitialized) {
      debug('DirectBufferManager already initialized');
      return;
    }
    
    try {
      debug('Initializing DirectBufferManager');
      
      // Call native initialization
      if (UDPDirectModule.initialize) {
        await UDPDirectModule.initialize();
        debug('Native UDPDirectModule.initialize() called successfully');
      } else {
        debug('UDPDirectModule.initialize not available, assuming module self-initializes');
      }
      
      isInitialized = true;
      debug('DirectBufferManager initialized successfully');
    } catch (error) {
      debug('DirectBufferManager initialization failed: %o', error);
      isInitialized = false;
      throw error instanceof Error ? error : new Error(String(error));
    }
  }
  
  /**
   * Shut down the direct buffer system
   */
  public async shutdown(): Promise<void> {
    if (!isInitialized) {
      debug('DirectBufferManager not initialized, skipping shutdown');
      return;
    }
    
    try {
      debug('Shutting down DirectBufferManager');
      
      // Call native shutdown
      if (UDPDirectModule.shutdown) {
        await UDPDirectModule.shutdown();
        debug('Native UDPDirectModule.shutdown() called successfully');
      } else {
        debug('UDPDirectModule.shutdown not available, assuming cleanup happens automatically');
      }
      
      isInitialized = false;
      debug('DirectBufferManager shutdown complete');
    } catch (error) {
      debug('DirectBufferManager shutdown failed: %o', error);
      // Still mark as uninitialized even if shutdown fails
      isInitialized = false;
      throw error instanceof Error ? error : new Error(String(error));
    }
  }
  
  /**
   * Send data using a direct buffer
   */
  public async send(
    buffer: DirectBuffer,
    length: number,
    port: number,
    address: string
  ): Promise<void> {
    if (!isInitialized) {
      throw new Error('DirectBufferManager not initialized');
    }
    
    if (!UDPDirectModule.sendWithDirectBuffer) {
      throw new Error('UDPDirectModule.sendWithDirectBuffer not available');
    }
    
    if (buffer.getId() === -1) {
      throw new Error('Cannot send with a released buffer');
    }
    
    debug('Sending %d bytes to %s:%d', length, address, port);
    await UDPDirectModule.sendWithDirectBuffer(buffer.getId(), length, port, address);
  }
  
  /**
   * Receive data into a direct buffer
   */
  public async receive(
    buffer: DirectBuffer,
    timeout?: number
  ): Promise<{ bytesRead: number; address: string; port: number }> {
    if (!isInitialized) {
      throw new Error('DirectBufferManager not initialized');
    }
    
    if (!UDPDirectModule.receiveWithDirectBuffer) {
      throw new Error('UDPDirectModule.receiveWithDirectBuffer not available');
    }
    
    if (buffer.getId() === -1) {
      throw new Error('Cannot receive into a released buffer');
    }
    
    debug('Receiving into buffer with timeout %d', timeout);
    return UDPDirectModule.receiveWithDirectBuffer(buffer.getId(), timeout);
  }
  
  /**
   * Release a buffer
   */
  public async releaseBuffer(buffer: DirectBuffer): Promise<boolean> {
    return releaseBuffer(buffer);
  }
}

/**
 * Get the DirectBufferManager singleton with reference counting
 * 
 * @returns A Promise that resolves to the DirectBufferManager instance
 */
export async function getDirectBufferManager(): Promise<DirectBufferManager> {
  try {
    // If we're in the process of shutting down, wait for it to complete
    if (shutdownPromise) {
      debug('Waiting for previous shutdown to complete before initialization');
      await shutdownPromise;
      shutdownPromise = null;
      isShuttingDown = false;
    }
    
    debug('Getting DirectBufferManager instance (ref count: %d)', globalInstanceRefCount);
    
    // Get the singleton instance
    const manager = DirectBufferManager.getInstance();
    
    // Initialize if needed
    if (!manager.isInitialized()) {
      debug('DirectBufferManager not initialized, calling init()');
      await manager.init();
      debug('DirectBufferManager init() complete');
    }
    
    // Increment the reference count
    globalInstanceRefCount++;
    debug('Incremented reference count to %d', globalInstanceRefCount);
    
    return manager;
  } catch (error) {
    debug('DirectBufferManager initialization failed: %o', error);
    console.error('[UDP-Direct] DirectBufferManager initialization failed:', error);
    throw error instanceof Error ? error : new Error(String(error));
  }
}

/**
 * Safely release a reference to the DirectBufferManager
 * 
 * @returns A Promise that resolves when the release operation is complete
 */
export async function releaseDirectBufferManager(): Promise<void> {
  if (globalInstanceRefCount <= 0) {
    debug('releaseDirectBufferManager called but ref count is already 0');
    return;
  }
  
  // Decrement the reference count
  globalInstanceRefCount--;
  debug('Decremented reference count to %d', globalInstanceRefCount);
  
  // If there are no more references, shut down
  if (globalInstanceRefCount === 0) {
    return resetDirectBufferManager();
  }
}

/**
 * Reset the DirectBufferManager singleton
 * 
 * @returns A Promise that resolves when shutdown is complete
 */
export async function resetDirectBufferManager(): Promise<void> {
  // If already shutting down, just return the existing promise
  if (isShuttingDown && shutdownPromise) {
    debug('Already shutting down, returning existing promise');
    return shutdownPromise;
  }
  
  debug('Resetting DirectBufferManager singleton');
  isShuttingDown = true;
  
  // Create a new shutdown promise
  shutdownPromise = (async () => {
    try {
      // Reset reference count to avoid multiple shutdown attempts
      globalInstanceRefCount = 0;
      
      // Get manager instance
      const manager = DirectBufferManager.getInstance();
      
      // Only shut down if initialized
      if (manager.isInitialized()) {
        debug('Shutting down DirectBufferManager...');
        await manager.shutdown();
        debug('DirectBufferManager shutdown completed successfully');
      } else {
        debug('DirectBufferManager not initialized, skipping shutdown');
      }
    } catch (error) {
      // Log error but rethrow to make failures explicit
      console.error('[UDP-Direct] Error during DirectBufferManager shutdown:', error);
      debug('DirectBufferManager shutdown failed: %o', error);
      throw error instanceof Error ? error : new Error(String(error));
    } finally {
      // Always reset state
      isShuttingDown = false;
      debug('DirectBufferManager reset completed');
    }
  })();
  
  return shutdownPromise;
}

/**
 * Check if direct buffer functionality is available
 * 
 * @returns True since we verify availability during module load
 */
export function isDirectBufferSupported(): boolean {
  return true; // We already verified this when loading the module
}

/**
 * Create a shared buffer for efficient UDP communication
 * 
 * @param size Size of the buffer to create in bytes
 * @returns A Promise that resolves to the created shared buffer
 */
export async function createDirectBuffer(size: number): Promise<DirectBuffer> {
  if (size <= 0) {
    throw new Error('Buffer size must be greater than 0');
  }
  
  // Ensure the manager is initialized
  await getDirectBufferManager();
  
  debug(`Creating direct buffer of size ${size}`);
  return createBuffer(size);
}

/**
 * Send data using a direct buffer
 * 
 * @param buffer Shared buffer containing the data
 * @param length Number of bytes to send from the buffer
 * @param port Destination port
 * @param address Destination address
 * @returns A Promise that resolves when the data is sent
 */
export async function sendWithDirectBuffer(
  buffer: DirectBuffer,
  length: number,
  port: number,
  address: string
): Promise<void> {
if (!buffer) {
   throw new Error('Buffer cannot be null or undefined');
 }

if (buffer.getId() === -1) {
  debug('sendWithDirectBuffer called on an already released buffer');
  throw new Error('Cannot send using a released buffer');
}
  
if (length <= 0) {
   throw new Error('Send length must be greater than 0');
 }
// Get buffer size and verify length doesn't exceed it
const bufferSize = await buffer.getSize();
if (length > bufferSize) {
  throw new Error(`Send length (${length}) exceeds buffer capacity (${bufferSize})`);
}
  
  const manager = await getDirectBufferManager();
  return manager.send(buffer, length, port, address);
}

/**
 * Receive data into a direct buffer
 * 
 * @param buffer Shared buffer to receive data into
 * @param timeout Optional timeout in milliseconds
 * @returns A Promise that resolves to information about the received data
 */
export async function receiveWithDirectBuffer(
  buffer: DirectBuffer,
  timeout?: number
): Promise<{ bytesRead: number; address: string; port: number }> {
  if (!buffer) {
    throw new Error('Buffer cannot be null or undefined');
  }
  
  const manager = await getDirectBufferManager();
  return manager.receive(buffer, timeout);
}

/**
 * Release a shared buffer
 * 
 * @param buffer Shared buffer to release
 * @returns A Promise that resolves to true if the buffer was released successfully
 */
export async function releaseDirectBuffer(buffer: DirectBuffer): Promise<boolean> {
  if (!buffer) {
    throw new Error('Buffer cannot be null or undefined');
  }
  
  const manager = await getDirectBufferManager();
  return manager.releaseBuffer(buffer);
}

/**
 * Get the current DirectBufferManager state for diagnostics
 * 
 * @returns Object with diagnostic information
 */
export function getDirectBufferManagerState(): Record<string, any> {
  const manager = DirectBufferManager.getInstance();
  
  return {
    refCount: globalInstanceRefCount,
    initialized: manager.isInitialized(),
    isShuttingDown,
    hasShutdownPromise: !!shutdownPromise,
    nativeMethods: requiredMethods.reduce<Record<string, boolean>>(
      (acc, method) => ({ ...acc, [method]: typeof UDPDirectModule[method] === 'function' }),
      {}
    )
  };
}

// Export types
export type { DirectBuffer as SharedBuffer };

// Export API as default
export default {
  isDirectBufferSupported,
  createDirectBuffer,
  sendWithDirectBuffer,
  receiveWithDirectBuffer,
  releaseDirectBuffer,
  getDirectBufferManager,
  releaseDirectBufferManager,
  resetDirectBufferManager,
  getDirectBufferManagerState
}; 
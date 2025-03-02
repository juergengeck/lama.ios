/**
 * UDPSingleton - Ensures UDP module is initialized only once
 * 
 * This module provides a singleton wrapper around the UDPManager
 * to ensure that the native UDP module is only initialized once
 * in the application lifecycle.
 */

import { UDPManager } from './UDPManager';
import Debug from 'debug';

// Enable debug logging for UDP
const debug = Debug('one:udp:singleton');

// Private singleton instance
let instance: UDPManager | null = null;
let initializationPromise: Promise<UDPManager> | null = null;
let initializationError: Error | null = null;
let isInitializing = false;

/**
 * Get the UDPManager singleton instance
 * 
 * This function ensures that only one UDPManager instance exists in
 * the application. If the instance doesn't exist, it creates one.
 * If initialization is already in progress, it returns the existing promise.
 * 
 * @returns A Promise that resolves to the UDPManager instance
 */
export async function getUDPManager(): Promise<UDPManager> {
  // If we already have an instance, return it
  if (instance) {
    debug('Returning existing UDPManager instance');
    return instance;
  }
  
  // If initialization failed previously, throw the error
  if (initializationError) {
    debug('Previous initialization failed, throwing error');
    throw initializationError;
  }
  
  // If initialization is in progress, return the existing promise
  if (initializationPromise) {
    debug('Initialization in progress, returning existing promise');
    return initializationPromise;
  }
  
  // Start initialization
  debug('Starting UDPManager initialization');
  isInitializing = true;
  
  // Create a promise that will resolve when initialization is complete
  initializationPromise = (async () => {
    try {
      debug('Creating new UDPManager instance');
      
      // Create a new UDPManager instance
      const manager = new UDPManager();
      
      // Initialize the manager
      await manager.init();
      
      // Set the singleton instance
      instance = manager;
      
      debug('UDPManager initialization successful');
      return manager;
    } catch (error) {
      debug('UDPManager initialization failed: %o', error);
      console.error('[UDPSingleton] UDPManager initialization failed:', error);
      
      // Save the error for future calls
      initializationError = error instanceof Error 
        ? error 
        : new Error(String(error));
      
      // Reset the initialization promise
      initializationPromise = null;
      
      throw initializationError;
    } finally {
      isInitializing = false;
    }
  })();
  
  return initializationPromise;
}

/**
 * Reset the UDPManager singleton
 * 
 * This function is primarily for testing purposes. It clears the
 * singleton instance, allowing it to be re-created on the next call
 * to getUDPManager().
 */
export function resetUDPManager(): void {
  debug('Resetting UDPManager singleton');
  
  if (instance) {
    // Close all sockets
    console.log('[UDPSingleton] Closing all sockets');
    
    try {
      // Don't await, just fire and forget
      instance.closeAllSockets().catch((error: Error | unknown) => {
        console.error('[UDPSingleton] Error closing sockets:', error);
      });
    } catch (error: unknown) {
      console.error('[UDPSingleton] Error during resetUDPManager:', error);
    }
  }
  
  // Reset all variables
  instance = null;
  initializationPromise = null;
  initializationError = null;
  isInitializing = false;
  
  debug('UDPManager singleton reset complete');
}

/**
 * Test UDP connectivity
 * 
 * This is a convenience function that gets the UDPManager instance
 * and calls its testUDPConnectivity method.
 * 
 * @param targetAddress Target address to test connectivity with
 * @param targetPort Target port to test connectivity with
 * @param timeout Timeout in milliseconds
 * @returns Promise resolving to test results
 */
export async function testUDPConnectivity(
  targetAddress: string, 
  targetPort: number, 
  timeout?: number
): Promise<any> {
  try {
    const manager = await getUDPManager();
    return await manager.testUDPConnectivity(targetAddress, targetPort, timeout);
  } catch (error) {
    console.error('[UDPSingleton] Error testing UDP connectivity:', error);
    return { 
      success: false, 
      error: `Failed to test UDP connectivity: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Test UDP loopback connectivity
 * 
 * This is a convenience function that gets the UDPManager instance
 * and calls its testUDPLoopback method.
 * 
 * @returns Promise resolving to test results
 */
export async function testUDPLoopback(): Promise<any> {
  try {
    const manager = await getUDPManager();
    return await manager.testUDPLoopback();
  } catch (error) {
    console.error('[UDPSingleton] Error testing UDP loopback:', error);
    return { 
      success: false, 
      error: `Failed to test UDP loopback: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

export default {
  getUDPManager,
  resetUDPManager,
  testUDPConnectivity,
  testUDPLoopback
}; 
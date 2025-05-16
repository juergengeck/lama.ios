// Disable all debug output as early as possible - MUST be before any imports
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'false';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = '-*';  // Disable all debug output
process.env.NODE_DEBUG = ''; // Disable Node.js internal debug

/**
 * Platform-specific code initialization
 * 
 * This file initializes all platform-specific implementations and integrates with one.core.
 * It follows the principle of using one.core implementations whenever available,
 * while providing custom implementations only when necessary.
 * 
 * Key architectural decisions:
 * 1. For QUIC transport: 
 *    - QUIC transport is initialized in the root index.js file
 *    - We don't handle QUIC transport in this file to avoid initialization issues
 * 
 * 2. For UDP: We import our Turbo Module implementation
 *    - Primarily uses native UDPModule for improved performance and reliability
 *    - Fails fast if UDP support is not available
 *    - No fallbacks or mock implementations are used
 * 
 * 3. For UDP Direct Buffer: We import our Turbo Module implementation
 *    - Uses native UDPDirectModule for zero-copy buffer handling
 *    - Provides efficient memory management for UDP communication
 *    - Works alongside the standard UDP implementation
 */

// Initialize platform capabilities early
import { NativeModules, Platform } from 'react-native';

// Strict capability requirements - fail immediately if essential modules are missing
if (!NativeModules.UDPModule) {
  console.error('[Platform] UDPModule not found - this is a critical requirement');
  throw new Error('UDPModule not found - UDP support is required for this application');
}

// Initialize UDP module implementation - must be done before any other imports
// that might depend on UDP functionality
console.log('[Platform] Native UDP module detected, initializing...');
import './udp';
console.log('[Platform] UDP Module initialized successfully');

// Initialize UDP Direct Buffer module if available
if (NativeModules.UDPDirectModule) {
  console.log('[Platform] Native UDP Direct Buffer module detected, initializing...');
  
  try {
    // Will throw immediately if requirements aren't met
    require('./udp-direct');
    console.log('[Platform] UDP Direct Buffer Module initialized successfully');
  } catch (error) {
    // Log the error for diagnostics but rethrow to ensure failures are visible
    console.error('[Platform] Critical error initializing UDP Direct Buffer Module:', error);
    throw error;
  }
} else {
  console.error('[Platform] UDP Direct Buffer module not available - some features will be disabled');
}

// Register app lifecycle event handlers for cleanup
import { AppState } from 'react-native';
import { resetUDPManager } from '../models/network/UDPSingleton';

// Handle app state changes for proper resource cleanup
AppState.addEventListener('change', async (nextAppState) => {
  if (nextAppState === 'background' || nextAppState === 'inactive') {
    console.log('[Platform] App going to background, cleaning up resources');
    
    // Clean up UDP resources
    try {
      await resetUDPManager();
      console.log('[Platform] UDP resources cleaned up successfully');
    } catch (error) {
      console.error('[Platform] Error cleaning up UDP resources:', error);
      // Don't rethrow because we're in a background callback
    }
    
    // Clean up DirectBuffer resources if available
    if (NativeModules.UDPDirectModule) {
      try {
        const directBufferModule = require('./udp-direct');
        if (directBufferModule.resetDirectBufferManager) {
          await directBufferModule.resetDirectBufferManager();
          console.log('[Platform] DirectBuffer resources cleaned up successfully');
        }
      } catch (error) {
        console.error('[Platform] Error cleaning up DirectBuffer resources:', error);
        // Don't rethrow because we're in a background callback
      }
    }
  }
});

// Export UDP implementation
export * from './udp';

// Export UDP direct buffer implementation if available
if (NativeModules.UDPDirectModule) {
  try {
    // Import once and export all
    const directBufferModule = require('./udp-direct');
    
    // Export all the exports from udp-direct
    Object.keys(directBufferModule).forEach((key) => {
      if (key !== 'default') {
        exports[key] = directBufferModule[key];
      }
    });
    
    // Export default as UDPDirectModule
    exports.UDPDirectModule = directBufferModule.default;
  } catch (error) {
    console.error('[Platform] Error exporting UDP Direct Buffer Module:', error);
    // This is a critical error since we've already validated module presence
    throw error;
  }
} 
/**
 * Debug Configuration for one.core
 * 
 * This file configures debug settings for one.core before it's loaded.
 * It must be imported before any one.core modules.
 */

// Make this a module
export {};

// Add types for the global object
declare global {
  var __ONE_CORE_DEBUG__: boolean;
  var __ONE_CORE_DEBUG_CONFIG__: {
    [key: string]: boolean;
  };
}

// Set this to false to disable all one.core debug logging
globalThis.__ONE_CORE_DEBUG__ = false;

// Configure specific debug namespaces if needed
globalThis.__ONE_CORE_DEBUG_CONFIG__ = {
  // Core operations
  'util/promise': false,      // Disable noisy promise serialization logs
  'util/serialize': false,    // Disable serialization logs
  'system/expo': false,       // Disable Expo platform logs
  
  // Only enable specific high-level operations
  'storage/write': true,      // Log storage write operations
  'storage/read': true,       // Log storage read operations
  'network/udp': true,        // Log UDP operations
  'network/quic': true,       // Log QUIC operations
}; 
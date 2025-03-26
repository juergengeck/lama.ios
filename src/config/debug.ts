/**
 * Debug Configuration
 * 
 * This file centralizes debug logging configuration for the application.
 * It allows enabling/disabling specific debug namespaces.
 */

import Debug from 'debug';

// Disable all debug logging by default
Debug.disable();

// Only enable specific, high-value debug namespaces
Debug.enable([
  // Topic debugging (main focus)
  'one:topic:create',     // Topic creation
  'one:topic:update',     // Topic updates
  'one:topic:delete',     // Topic deletion
  'one:topic:error',      // Topic errors
  
  // Channel operations (when needed)
  'one:channel:create',   // Channel creation
  'one:channel:update',   // Channel updates
  'one:channel:error',    // Channel errors

  // High-level storage operations
  'one:storage:error',    // Storage errors only
  
  // Discovery (when needed)
  'one:discovery:found',  // New device found
  'one:discovery:error'   // Discovery errors
].join(','));

// Export the debug instance for use in other files
export default Debug; 
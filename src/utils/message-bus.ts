/**
 * message-bus.ts
 * 
 * Provides monitoring of the message bus systems from one.core and one.models.
 * This enables debugging of internal state changes and events across the app.
 */

// CRITICAL: Enable one.core logging first - this is required to see any debug output
// one.core has a logger override system that blocks ALL MessageBus messages by default
import { setLogLevel, enableLogging } from '@refinio/one.core/lib/system/expo/logging-config.js';
import { startLogger } from '@refinio/one.core/lib/logger.js';

// STEP 1: Enable one.core logging system (REQUIRED)
try {
  setLogLevel('error'); // Changed from 'debug' to 'error' to reduce noise
  enableLogging();
  console.log('🚨 [ONE_CORE_LOGGING] Enabled one.core error-level logging');
} catch (error) {
  console.error('🚨 [ONE_CORE_LOGGING] Failed to enable one.core logging:', error);
}

// STEP 2: Start the one.core logger with minimal settings
try {
  startLogger({
    includeInstanceName: false, // Reduce noise
    includeTimestamp: false,    // Reduce noise
    types: ['error', 'alert']   // Only critical messages
  });
  console.log('🚨 [ONE_CORE_LOGGER] Started minimal one.core logger');
} catch (error) {
  console.error('🚨 [ONE_CORE_LOGGER] Failed to start one.core logger:', error);
}

// Disable most debugging to make logs readable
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
// DISABLE most debugging to make logs readable  
process.env.DEBUG = 'lama:error,lama:alert';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';
process.env.ONE_MODELS_DEBUG_LEVEL = 'error';
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.CHANNEL_MANAGER_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
process.env.ONE_NETWORK_DEBUG = 'false';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'error';

import { createMessageBus as createOneCoreBus } from '@refinio/one.core/lib/message-bus.js';
import Debug from 'debug';

// Define the MessageHandlerCb type to match the expected callback structure
type MessageHandlerCb = (source: string, ...messages: unknown[]) => void;

// Create a SINGLE message bus instance for monitoring
const messageBusMonitor = createOneCoreBus('lama-minimal-monitor');

// Enable only critical error logging
Debug.enable('lama:error,lama:alert');

// STEP 3: Set up minimal message interception (ERRORS ONLY)
console.log('🚨 [MESSAGE_MONITOR] Setting up minimal error-only monitoring');

// Subscribe to critical error messages only
['error', 'alert'].forEach(type => {
  messageBusMonitor.on(type, ((source: string, ...messages: unknown[]) => {
    // Only log truly critical errors
    if (source.includes('error') || source.includes('CRITICAL') || source.includes('FAILED')) {
      console.error(`🔍 [${type.toUpperCase()}] [${source}]:`, ...messages);
    }
  }) as any);
});

// Disable all the detailed monitoring functions
setupMinimalMonitoring();

// Format the message with minimal structure
const formatMessage = (type: string, source: string, ...args: unknown[]): string[] => {
  const prefix = `[${type}][${source}]`;
  return [prefix, ...args.map(arg => String(arg))];
};

// Should the message be logged based on minimal criteria
const shouldLog = (type: string, source?: string, ...args: unknown[]): boolean => {
  // Only allow critical errors
  if (type.toLowerCase().includes('error') || type.toLowerCase().includes('alert')) {
    return true;
  }
  return false;
};

/**
 * Minimal monitoring - only critical errors
 */
function setupMinimalMonitoring() {
  // Only critical errors
  ['error', 'alert'].forEach(type => {
    messageBusMonitor.on(type, ((source: string, ...args: unknown[]) => {
      if (shouldLog(type, source, ...args)) {
        console.error(...formatMessage(type, source, ...args));
      }
    }) as MessageHandlerCb);
  });
}

/**
 * Helper function to inject debug messages into the message bus
 * Now only accepts critical errors
 */
export function debugLog(type: string, source: string, message: string, ...args: unknown[]): void {
  // Only process critical errors
  if (!type.toLowerCase().includes('error') && !type.toLowerCase().includes('alert')) {
    return;
  }
  
  messageBusMonitor.send(type, source, message, ...args);
  console.error(...formatMessage(type, source, message, ...args));
}

// Disabled functions - no-ops for minimal mode
function setLocalLogLevel(level: string) {
  console.log(`Log level set to: ${level} (minimal mode)`);
}

function sendTestMessage() {
  console.log('Test message disabled in minimal mode');
}

// Export minimal utility functions
export default {
  debugLog,
  setLogLevel: setLocalLogLevel,
  sendTestMessage,
  
  // For advanced usage or testing
  messageBusMonitor
};
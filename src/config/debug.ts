/**
 * Debug Configuration
 * 
 * This file centralizes debug logging configuration for the application.
 * It enables debug output for core components including the message bus system.
 * 
 * See debug.md for full documentation of the debug system.
 */

// Import debug first
import Debug from 'debug';
import { initLoggingConfig, enableLogging } from '@refinio/one.core/lib/system/expo/logging-config.js';
import { createMessageBus } from '@refinio/one.core/lib/message-bus.js';

// Initialize one.core logging with 'debug' to show channel logs
initLoggingConfig('debug');
enableLogging();

// Create debug message bus
const debugBus = createMessageBus('DebugConfig');

// Enable message bus listeners for channel-related logs
debugBus.on('ChannelManager:debug', (src, ...messages) => {
  console.log(`[DEBUG] ${src}:`, ...messages);
});

debugBus.on('ChannelManager:log', (src, ...messages) => {
  console.log(`[LOG] ${src}:`, ...messages);
});

// Configure debug namespaces - include channel-related namespaces
const DEBUG_NAMESPACES: string[] = [
  // Message Bus Debug (one.models)
  'ChannelManager',           // Base message bus namespace
  'ChannelManager:debug',     // Debug level messages
  'ChannelManager:log',       // Log level messages
  'ChannelManager:*',         // All messages
  'one:models:channel*',      // one.models channel logs
  'one:*:channel*',           // Any channel-related logs
  '*channel*'                 // Any other channel logs
];

// Enable debug for configured namespaces
const debug = Debug('one');

// Configure environment for message bus debug - enable channel debug
process.env.DEBUG = DEBUG_NAMESPACES.join(',');
process.env.MESSAGE_BUS_DEBUG = 'true';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';

// Enable debug for all configured namespaces
Debug.enable(DEBUG_NAMESPACES.join(','));

export function configureDebugEnvironment() {
  // Initialize one.core logging with debug to enable channel logs
  initLoggingConfig('debug');
  enableLogging();
  
  // Set environment variables to enable channel debug
  process.env.DEBUG = DEBUG_NAMESPACES.join(',');
  process.env.MESSAGE_BUS_DEBUG = 'true';
  process.env.CHANNEL_MANAGER_DEBUG = 'true';
  process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
  
  // Enable debug for all configured namespaces
  Debug.enable(DEBUG_NAMESPACES.join(','));
  
  return debug;
}

export default debug; 
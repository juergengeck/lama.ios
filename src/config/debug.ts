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

// Initialize one.core logging with 'none' to disable channel logs
initLoggingConfig('none');
enableLogging();

// Create debug message bus
const debugBus = createMessageBus('DebugConfig');

// Disable message bus listeners for channel-related logs
// Commented out for reference, but these won't be used
/*
debugBus.on('ChannelManager:debug', (src, ...messages) => {
  console.log(`[DEBUG] ${src}:`, ...messages);
});

debugBus.on('ChannelManager:log', (src, ...messages) => {
  console.log(`[LOG] ${src}:`, ...messages);
});
*/

// Configure debug namespaces - exclude channel and topic related namespaces
const DEBUG_NAMESPACES: string[] = [
  // Message Bus Debug excluded to reduce noise
  // 'ChannelManager',
  // 'ChannelManager:debug',
  // 'ChannelManager:log',
  // 'ChannelManager:*',
  // 'one:models:channel*',
  // 'one:*:channel*',
  // '*channel*',
  
  // Don't include any channel or topic related logs
  '-*channel*',
  '-*topic*',
  '-one:models:channel*',
  '-one:*:channel*',
  '-one:*:topic*'
];

// Enable debug for configured namespaces
const debug = Debug('one');

// Configure environment for message bus debug - disable channel debug
process.env.DEBUG = DEBUG_NAMESPACES.join(',');
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.CHANNEL_MANAGER_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';
process.env.ONE_MODELS_DEBUG_LEVEL = 'none';

// Enable debug for all configured namespaces except channels and topics
Debug.enable(DEBUG_NAMESPACES.join(','));

export function configureDebugEnvironment() {
  // Initialize one.core logging but disable channel logs
  initLoggingConfig('none');
  enableLogging();
  
  // Set environment variables to disable channel debug
  process.env.DEBUG = DEBUG_NAMESPACES.join(',');
  process.env.MESSAGE_BUS_DEBUG = 'false';
  process.env.CHANNEL_MANAGER_DEBUG = 'false';
  process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
  process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';
  process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';
  process.env.ONE_MODELS_DEBUG_LEVEL = 'none';
  
  // Enable debug for all configured namespaces
  Debug.enable(DEBUG_NAMESPACES.join(','));
  
  return debug;
}

export default debug; 
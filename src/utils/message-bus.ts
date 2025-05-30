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
  setLogLevel('debug');
  enableLogging();
  console.log('🚨🚨🚨 [ONE_CORE_LOGGING] Successfully enabled one.core debug logging 🚨🚨🚨');
} catch (error) {
  console.error('🚨🚨🚨 [ONE_CORE_LOGGING] Failed to enable one.core logging:', error);
}

// STEP 2: Start the one.core logger with comprehensive settings
try {
  startLogger({
    includeInstanceName: true,
    includeTimestamp: true,
    types: ['debug', 'log', 'alert', 'error']
  });
  console.log('🚨🚨🚨 [ONE_CORE_LOGGER] Successfully started one.core logger 🚨🚨🚨');
} catch (error) {
  console.error('🚨🚨🚨 [ONE_CORE_LOGGER] Failed to start one.core logger:', error);
}

// Enable one.core debugging for troubleshooting while filtering noise
process.env.ONE_CORE_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
process.env.ONE_CORE_NETWORK_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = 'one:*,chum:*,websocket:*,connection:*,handshake:*,-*serialize*,-*lock*,-*promise*,-*version*';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
process.env.MESSAGE_BUS_DEBUG = 'true';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';

import { createMessageBus as createOneCoreBus } from '@refinio/one.core/lib/message-bus.js';
import Debug from 'debug';

// Define the MessageHandlerCb type to match the expected callback structure
type MessageHandlerCb = (source: string, ...messages: unknown[]) => void;

// Create a SINGLE message bus instance for monitoring
const messageBusMonitor = createOneCoreBus('lama-chum-monitor');

// Enable debug logging for troubleshooting
Debug.enable('one:*,chum:*,websocket:*,connection:*,handshake:*,-*serialize*,-*lock*,-*promise*,-*version*');

// STEP 3: Set up CHUM message interception
console.log('🚨🚨🚨 [CHUM_MONITOR] Setting up CHUM message interception 🚨🚨🚨');

// Subscribe to all CHUM-related debug messages
['debug', 'log', 'alert', 'error'].forEach(type => {
  messageBusMonitor.on(type, ((source: string, ...messages: unknown[]) => {
    // Filter for CHUM, WebSocket, and Connection related messages
    if (source.includes('chum') || 
        source.includes('websocket') || 
        source.includes('connection') ||
        source.includes('ConnectionSetup') ||
        source.includes('ConnectToInstanceProtocol') ||
        source.includes('ExchangeInstanceIds') ||
        source.includes('CommunicationInitiationProtocolMessages')) {
      
      const timestamp = new Date().toISOString();
      console.log(`🚨🚨🚨 [${timestamp}] [CHUM_${type.toUpperCase()}] [${source}] 🚨🚨🚨`, ...messages);
      
      // Special handling for specific CHUM message types
      messages.forEach((message, index) => {
        if (typeof message === 'object' && message !== null) {
          try {
            const messageStr = JSON.stringify(message, null, 2);
            if (messageStr.includes('command') || 
                messageStr.includes('instance_id_object') ||
                messageStr.includes('person_information') ||
                messageStr.includes('authentication_token')) {
              console.log(`🚨🚨🚨 [CHUM_MESSAGE_CONTENT] [${source}] Message ${index + 1}:`, messageStr);
            }
          } catch (e) {
            console.log(`🚨🚨🚨 [CHUM_MESSAGE_CONTENT] [${source}] Message ${index + 1}: [Non-serializable object]`);
          }
        }
      });
    }
  }) as MessageHandlerCb);
});

// Subscribe to WebSocket-specific messages for connection tracking
messageBusMonitor.on('debug', ((source: string, ...messages: unknown[]) => {
  if (source.includes('websocket') || source.includes('connection')) {
    const timestamp = new Date().toISOString();
    console.log(`🚨🚨🚨 [${timestamp}] [WEBSOCKET_DEBUG] [${source}] 🚨🚨🚨`, ...messages);
  }
}) as MessageHandlerCb);

// Monitor connection creation specifically
messageBusMonitor.on('log', ((source: string, ...messages: unknown[]) => {
  if (messages.some(msg => 
    typeof msg === 'string' && 
    (msg.includes('createWebSocket') || 
     msg.includes('connection') ||
     msg.includes('connectWithEncryption') ||
     msg.includes('connectUsingInvitation'))
  )) {
    const timestamp = new Date().toISOString();
    console.log(`🚨🚨🚨 [${timestamp}] [CONNECTION_EVENT] [${source}] 🚨🚨🚨`, ...messages);
  }
}) as MessageHandlerCb);

console.log('🚨🚨🚨 [CHUM_MONITOR] CHUM message interception setup complete 🚨🚨🚨');

// Initialize monitoring with minimal logging
setupMonitoring();

// Format the message with color and structure
const formatMessage = (type: string, source: string, ...args: unknown[]): string[] => {
  const timestamp = new Date().toISOString().substring(11, 23); // Just HH:MM:SS.mmm
  
  // Use our standard format
  const prefix = `[${timestamp}][${type}][${source}]`;
  
  return [
    prefix,
    ...args.map(arg => {
      if (arg === null) return 'null';
      if (arg === undefined) return 'undefined';
      if (typeof arg === 'object') {
        try {
          // Limit JSON stringification depth to reduce output size
          return JSON.stringify(arg, null, 0);
        } catch (e) {
          return `[Non-serializable object]`;
        }
      }
      return String(arg);
    })
  ];
};

// Should the message be logged based on current log level
const shouldLog = (type: string, source?: string, ...args: unknown[]): boolean => {
  // Always allow CHUM-related messages
  if (source && (source.includes('chum') || 
                 source.includes('websocket') || 
                 source.includes('connection'))) {
    return true;
  }
  
  // Reject channel and topic related logs
  if (type.toLowerCase().includes('channel') || 
      type.toLowerCase().includes('topic') ||
      (source && (source.toLowerCase().includes('channel') || source.toLowerCase().includes('topic'))) ||
      args.some(arg => typeof arg === 'string' && (arg.toLowerCase().includes('channel') || arg.toLowerCase().includes('topic')))) {
    return false;
  }
  
  // Convert all inputs to lowercase for consistent matching
  const lowerType = type.toLowerCase();
  const lowerSource = (source || '').toLowerCase();
  const lowerArgs = args.map(arg => 
    typeof arg === 'string' ? arg.toLowerCase() : ''
  );
  
  // Early reject for Expo/Promise messages
  if (source === 'Expo/Promise' || source?.startsWith('Expo/') || source?.includes('Promise')) {
    return false;
  }
  
  // Comprehensive list of patterns to filter
  const filterPatterns = [
    'serialize',
    'lock',
    'promise',
    'versionmap',
    'versionmerge',
    'util/promise',
    'one.core',
    'one.models',
    '[serialize:',
    'expo/promise',
    'reentrant',
    'acquiring',
    'released',
    'merge_version',
    'platform implementation',
    'versiontree',
    'debug',
    'util/',
    'using platform',
    'firstnodehash',
    'secondnodehash',
    'constructversiontree',
    'fully released',
    'acquiring lock',
    '[serialize:core]',
    '[serialize:expo]',
    'expo/promise debug',
    'util/promise debug',
    'using platform implementation',
    'acquiring lock versionmap',
    'fully released lock versionmap',
    'acquiring lock id',
    'fully released lock id'
  ];

  // Check type, source, and all arguments for filter patterns
  if (filterPatterns.some(pattern => 
      lowerType.includes(pattern) || 
      lowerSource.includes(pattern) ||
      lowerArgs.some(arg => arg.includes(pattern)))) {
    return false;
  }
  
  return true;
};

/**
 * Register handlers for all message types we want to monitor
 * Using a single monitoring instance to avoid duplication
 */
function setupMonitoring() {
  // Set up handlers for critical message types
  ['error', 'alert', 'warning'].forEach(type => {
    messageBusMonitor.on(type, ((source: string, ...args: unknown[]) => {
      if (shouldLog(type)) {
        console.log(...formatMessage(type, source, ...args));
      }
    }) as MessageHandlerCb);
  });

  // Only enable critical app events
  messageBusMonitor.on('AppModel', ((source: string, ...args: unknown[]) => {
    if (args.some(arg => 
      typeof arg === 'string' && 
      ((arg as string).includes('failed') || 
       (arg as string).includes('error') ||
       (arg as string).includes('critical')))) {
      console.log(...formatMessage('AppModel', source, ...args));
    }
  }) as MessageHandlerCb);
  
  // Only log topic errors by default
  messageBusMonitor.on('topic:error', ((source: string, topicId: unknown, error: unknown) => {
    console.error(...formatMessage('topic:error', source, 
      `Topic creation failed for ${String(topicId)}:`, error));
  }) as MessageHandlerCb);
}

/**
 * Helper function to inject debug messages into the message bus
 * This can be called from anywhere in the application to add debug logs
 * 
 * @param type The message type (e.g., 'TOPIC_EVENT', 'CHANNEL_EVENT', etc.)
 * @param source The source of the message (e.g., 'AppModel', 'TopicModel', etc.)
 * @param message The main message to log
 * @param args Additional arguments to include in the log
 */
export function debugLog(type: string, source: string, message: string, ...args: unknown[]): void {
  // Always allow channel-related logs to pass through
  const isChannelRelated = 
    type.toLowerCase().includes('channel') || 
    source.toLowerCase().includes('channel') ||
    message.toLowerCase().includes('channel') ||
    args.some(arg => typeof arg === 'string' && arg.toLowerCase().includes('channel'));
  
  if (isChannelRelated) {
    messageBusMonitor.send(type, source, message, ...args);
    console.log(...formatMessage(type, source, message, ...args));
    return;
  }
  
  // For non-channel-related logs, suppress them
  if (!shouldLog(type)) {
    return;
  }
  
  messageBusMonitor.send(type, source, message, ...args);
  
  // Also output directly to console with the right formatting to ensure visibility
  console.log(...formatMessage(type, source, message, ...args));
}

// Create placeholder functions that are no-ops when level is 'none'
function setLocalLogLevel(level: string) {
  console.log(`Log level set to: ${level}`);
}

function sendTestMessage() {
  messageBusMonitor.send('test', 'Message bus monitoring test');
}

function enableDetailedChannelLogging() {
  console.log('Detailed channel logging not implemented in minimal mode');
}

function enableDetailedTopicLogging() {
  console.log('Detailed topic logging not implemented in minimal mode');
}

function enableModelStateLogging() {
  console.log('Model state logging not implemented in minimal mode');
}

function monitorTopicCreation() {
  console.log('Topic creation monitoring not implemented in minimal mode');
}

function enableChannelEventDebug() {
  console.log('Channel event debugging not implemented in minimal mode');
}

// Export utility functions
export default {
  debugLog,
  setLogLevel: setLocalLogLevel,
  sendTestMessage,
  enableDetailedChannelLogging,
  enableDetailedTopicLogging,
  enableModelStateLogging,
  monitorTopicCreation,
  enableChannelEventDebug,
  
  // For advanced usage or testing
  messageBusMonitor
};
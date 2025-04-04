/**
 * message-bus.ts
 * 
 * Provides monitoring of the message bus systems from one.core and one.models.
 * This enables debugging of internal state changes and events across the app.
 */

// DISABLE ALL LOGGING EXCEPT CHANNEL-RELATED LOGGING
// Set environment variables as early as possible
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'false';  // Disable one.models debugging
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = '-*'; // Disable all debug namespaces
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';  // Enable colors for better readability
process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';  // Disable channel debugging
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';  // Disable verbose channel logging
process.env.ONE_MODELS_DEBUG_LEVEL = 'none';  // Set debug level to disable all logs
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.CHANNEL_MANAGER_DEBUG = 'false';  // Disable channel manager debugging
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';

import { createMessageBus as createOneCoreBus } from '@refinio/one.core/lib/message-bus.js';
import Debug from 'debug';

// Define the MessageHandlerCb type to match the expected callback structure
type MessageHandlerCb = (source: string, ...messages: unknown[]) => void;

// Define the log level filtering - use environment variable if available
const getLogLevelFromEnv = (): string => {
  // First check for LAMA_LOG_LEVEL environment variable
  if (process.env.LAMA_LOG_LEVEL) {
    return process.env.LAMA_LOG_LEVEL.toLowerCase();
  }
  // If not set, use 'none' to disable all logging
  return 'none';
};

// Define the log level filtering - use environment variable if available
let currentLogLevel = getLogLevelFromEnv();
const LOG_LEVELS: Record<string, number> = {
  none: 6,    // Special level to disable ALL logging
  error: 5,
  alert: 4,
  warning: 3,
  log: 2,
  info: 1,
  debug: 0
};

// Create a SINGLE message bus instance for monitoring
const messageBusMonitor = createOneCoreBus('lama-monitor');

// Disable all message buses early
Debug.disable();

// Configure debug logging based on log level
if (currentLogLevel === 'none') {
  // Ensure all debug logging is disabled
  Debug.disable();
  process.env.DEBUG = '-*';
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
  process.env.NODE_DEBUG = '';
} else if (currentLogLevel === 'debug') {
  // Enable only specific app namespaces with comprehensive exclusions
  Debug.enable([
    'one:app:*',
    '-one:core:*',
    '-one:models:*',
    '-one:*:serialize*',
    '-one:*:lock*',
    '-one:*:promise*',
    '-one:*:version*',
    '-*serialize*',
    '-*lock*',
    '-*promise*',
    '-*version*',
    '-expo:*',
    '-util:*'
  ].join(' '));
} else {
  // Enable only app-specific error logging
  Debug.enable('one:app:error');
}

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
  // For 'none' level, reject everything
  if (currentLogLevel === 'none') {
    return false;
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
  
  // Always reject these noisy message types regardless of log level
  if (lowerType.includes('serialize') || 
      lowerType.includes('lock') || 
      lowerType.includes('promise') ||
      lowerType.includes('versionmap') ||
      lowerType.includes('versionmerge') ||
      lowerType.includes('util/promise') ||
      lowerType.includes('one.core') ||
      lowerType.includes('one.models') ||
      lowerType.includes('[serialize:') ||
      lowerType.includes('expo/promise') ||
      lowerType.includes('versiontree') ||
      lowerType.includes('debug') ||
      lowerType.includes('util/') ||
      lowerType.includes('using platform') ||
      lowerType.includes('firstnodehash') ||
      lowerType.includes('secondnodehash') ||
      lowerType.includes('constructversiontree') ||
      lowerType.includes('fully released') ||
      lowerType.includes('acquiring lock')) {
    return false;
  }
  
  // Only allow critical errors and specific app model messages
  if (currentLogLevel === 'error' && !type.includes('error') && !type.includes('Alert')) {
    return false;
  }
  
  // For warning level, only allow warnings, errors, and specific app model messages
  if (currentLogLevel === 'warning' && 
      !type.includes('error') && 
      !type.includes('warning') && 
      !type.includes('Alert') &&
      !type.includes('AppModel') && 
      !type.includes('fail')) {
    return false;
  }
  
  // Special case: Always show ChannelManager logs
  if (type.includes('ChannelManager')) {
    return true;
  }
  
  const baseType = type.includes(':') ? type.split(':')[0] : type;
  const messageLevel = LOG_LEVELS[baseType] || 0;
  return messageLevel >= (LOG_LEVELS[currentLogLevel] || 0);
};

/**
 * Register handlers for all message types we want to monitor
 * Using a single monitoring instance to avoid duplication
 */
function setupMonitoring() {
  // If log level is set to 'none', don't set up any handlers
  if (currentLogLevel === 'none') {
    return;
  }
  
  // Set up handlers only for critical message types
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
function setLogLevel(level: string) {
  if (level in LOG_LEVELS) {
    currentLogLevel = level;
    console.log(`Log level set to: ${level}`);
  } else {
    console.error(`Invalid log level: ${level}. Valid levels are: ${Object.keys(LOG_LEVELS).join(', ')}`);
  }
}

function sendTestMessage() {
  if (currentLogLevel === 'none') return;
  messageBusMonitor.send('test', 'Message bus monitoring test');
}

function enableDetailedChannelLogging() {
  if (currentLogLevel === 'none') return;
  console.log('Detailed channel logging not implemented in minimal mode');
}

function enableDetailedTopicLogging() {
  if (currentLogLevel === 'none') return;
  console.log('Detailed topic logging not implemented in minimal mode');
}

function enableModelStateLogging() {
  if (currentLogLevel === 'none') return;
  console.log('Model state logging not implemented in minimal mode');
}

function monitorTopicCreation() {
  if (currentLogLevel === 'none') return;
  console.log('Topic creation monitoring not implemented in minimal mode');
}

function enableChannelEventDebug() {
  if (currentLogLevel === 'none') return;
  console.log('Channel event debugging not implemented in minimal mode');
}

// Export utility functions
export default {
  debugLog,
  setLogLevel,
  sendTestMessage,
  enableDetailedChannelLogging,
  enableDetailedTopicLogging,
  enableModelStateLogging,
  monitorTopicCreation,
  enableChannelEventDebug,
  
  // For advanced usage or testing
  messageBusMonitor
};
/**
 * message-bus.ts
 * 
 * Provides monitoring of the message bus systems from one.core and one.models.
 * This enables debugging of internal state changes and events across the app.
 */

import { createMessageBus as createOneCoreBus } from '@refinio/one.core/lib/message-bus.js';

// Define the MessageHandlerCb type to match the expected callback structure
type MessageHandlerCb = (source: string, ...messages: unknown[]) => void;

// Create a SINGLE message bus instance for monitoring
const messageBusMonitor = createOneCoreBus('lama-monitor');

// Common message types to monitor
const MESSAGE_TYPES = [
  'log',
  'info',
  'debug',
  'alert',
  'error',
  'warning',
  'storage:new-object',
  'storage:object-updated',
  'storage:new-version',
  'storage:object-change',
  'channel:update',
  'channel:new-message',
  'object:new-version',
  'object:change',
  'sync:started',
  'sync:completed',
  'sync:error',
  // Add one.models specific events
  'topic:create',
  'topic:enter',
  'topic:message',
  'topic:registry-update',
  'person:update',
  'profile:update',
  'channelManager:state',
  'channelManager:update',
  'channelManager:addChannel',
  'leute:update',
  'channel:create',
  'channel:registry',
  // Add event system debugging messages
  'ChannelManager.onUpdated',
  'TopicModel.onNewTopic',
  'OEvent'
];

// Define the log level filtering
let currentLogLevel = process.env.NODE_ENV === 'production' ? 'info' : 'debug';
const LOG_LEVELS: Record<string, number> = {
  debug: 0,
  info: 1,
  log: 2,
  warning: 3,
  alert: 4,
  error: 5
};

// Should the message be logged based on current log level
const shouldLog = (type: string): boolean => {
  const baseType = type.includes(':') ? type.split(':')[0] : type;
  const messageLevel = LOG_LEVELS[baseType] || 0;
  return messageLevel >= (LOG_LEVELS[currentLogLevel] || 0);
};

// Format the message with color and structure
const formatMessage = (type: string, source: string, ...args: unknown[]): string[] => {
  const timestamp = new Date().toISOString().substring(11, 23); // Just HH:MM:SS.mmm
  
  // Check if the message is a special debug message with a prefix
  const isChannelEventDebug = args.some(arg => typeof arg === 'string' && (arg as string).includes('[CHANNEL_EVENT]'));
  const isEventDebug = args.some(arg => typeof arg === 'string' && (arg as string).includes('[EVENT_DEBUG]'));
  const isTopicEventDebug = args.some(arg => typeof arg === 'string' && (arg as string).includes('[TOPIC_EVENT]'));
  
  // Use the specific prefix if it's a debug message, otherwise use our standard format
  const prefix = isChannelEventDebug ? '[CHANNEL_EVENT]' : 
                 isEventDebug ? '[EVENT_DEBUG]' : 
                 isTopicEventDebug ? '[TOPIC_EVENT]' : 
                 `[${timestamp}][${type}][${source}]`;
  
  return [
    prefix,
    ...args.map(arg => {
      if (arg === null) return 'null';
      if (arg === undefined) return 'undefined';
      if (typeof arg === 'object') {
        try {
          return JSON.stringify(arg, null, 2);
        } catch (e) {
          return `[Circular or non-serializable object: ${Object.keys(arg as object).join(', ')}]`;
        }
      }
      // Remove any prefix that might already be in the message
      if (typeof arg === 'string') {
        const str = arg as string;
        if (str.includes('[CHANNEL_EVENT]') || 
            str.includes('[EVENT_DEBUG]') || 
            str.includes('[TOPIC_EVENT]')) {
          return str.replace(/^\[(CHANNEL_EVENT|EVENT_DEBUG|TOPIC_EVENT)\]\s*/, '');
        }
      }
      return String(arg);
    })
  ];
};

/**
 * Register handlers for all message types we want to monitor
 * Using a single monitoring instance to avoid duplication
 */
function setupMonitoring() {
  // Set up handlers for all message types
  MESSAGE_TYPES.forEach(type => {
    messageBusMonitor.on(type, ((source: string, ...args: unknown[]) => {
      if (shouldLog(type)) {
        console.log(...formatMessage(type, source, ...args));
      }
    }) as MessageHandlerCb);
  });

  // Special handler for debug messages - these contain important diagnostic information
  messageBusMonitor.on('debug', ((source: string, ...args: unknown[]) => {
    // Always log debug messages regardless of log level when in development
    if (process.env.NODE_ENV !== 'production') {
      console.log(...formatMessage('debug', source, ...args));
    } else if (shouldLog('debug')) {
      console.log(...formatMessage('debug', source, ...args));
    }
  }) as MessageHandlerCb);

  // Special handlers for channel system debugging
  // These events are critical for diagnosing event propagation issues
  messageBusMonitor.on('CHANNEL_EVENT', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('CHANNEL_EVENT', source, ...args));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('EVENT_DEBUG', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('EVENT_DEBUG', source, ...args));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('TOPIC_EVENT', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TOPIC_EVENT', source, ...args));
  }) as MessageHandlerCb);

  // Special handler for storage events which are particularly important
  messageBusMonitor.on('storage:object-change', ((source: string, objectInfo: unknown) => {
    const info = objectInfo as { type?: string, id?: string } || {};
    console.log(...formatMessage('storage:change', source, 
      `Object changed: ${info.type || 'unknown'} - ${info.id || 'unknown'}`));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('channel:update', ((source: string, channelInfo: unknown) => {
    const info = channelInfo as { id?: string } || {};
    console.log(...formatMessage('channel:update', source,
      `Channel updated: ${info.id || 'unknown'}`));
  }) as MessageHandlerCb);
  
  // Listen for events about channel/person availability status
  messageBusMonitor.on('channel-status', ((source: string, ...args: unknown[]) => {
    const channelId = String(args[0] || 'unknown');
    const isAvailable = Boolean(args[1]);
    console.log(...formatMessage('channel-status', source,
      `Channel ${channelId} is now ${isAvailable ? 'available' : 'unavailable'}`));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('person-status', ((source: string, ...args: unknown[]) => {
    const personId = String(args[0] || 'unknown');
    const isAvailable = Boolean(args[1]);
    console.log(...formatMessage('person-status', source,
      `Person ${personId} is now ${isAvailable ? 'available' : 'unavailable'}`));
  }) as MessageHandlerCb);
}

/**
 * Set the current log level for filtering messages
 */
function setLogLevel(level: string) {
  if (level in LOG_LEVELS) {
    currentLogLevel = level;
    console.log(`Log level set to: ${level}`);
  } else {
    console.error(`Invalid log level: ${level}. Valid levels are: ${Object.keys(LOG_LEVELS).join(', ')}`);
  }
}

/**
 * Send a test message to verify the bus is working
 */
function sendTestMessage() {
  messageBusMonitor.send('test', 'Message bus monitoring test');
  console.log('Test message sent. If you see no other output, the message bus may not be properly connected.');
}

/**
 * Enable detailed channel message logging (high volume!)
 */
function enableDetailedChannelLogging() {
  messageBusMonitor.on('channel:message', ((source: string, ...args: unknown[]) => {
    const channelId = String(args[0] || 'unknown');
    const message = args[1];
    console.log(...formatMessage('channel:message', source,
      `Channel ${channelId} received message:`, message));
  }) as MessageHandlerCb);
  console.log('Detailed channel message logging enabled');
}

// Add detailed topic logging
function enableDetailedTopicLogging() {
  // Topic registry updates
  messageBusMonitor.on('TopicRegistry:update', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TopicRegistry:update', source, 'Topic registry updated:', ...args));
  }) as MessageHandlerCb);
  
  // Topic creation and operations
  messageBusMonitor.on('Topic:create', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('Topic:create', source, 'Topic created:', ...args));
  }) as MessageHandlerCb);
  
  console.log('Detailed topic logging enabled');
}

// Add model state change logging
function enableModelStateLogging() {
  messageBusMonitor.on('state:change', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('state:change', source, 'Model state changed:', ...args));
  }) as MessageHandlerCb);
  
  console.log('Model state change logging enabled');
}

// Add a specific function to monitor topic creation
function monitorTopicCreation() {
  // Listen for general debug messages related to topics
  messageBusMonitor.on('TopicModel:debug', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TopicModel:debug', source, ...args));
  }) as MessageHandlerCb);
  
  // Listen specifically for topic creation events
  messageBusMonitor.on('topic:create', ((source: string, topicId: unknown, channelId: unknown) => {
    console.log(...formatMessage('topic:create', source, 
      `Topic creation: ${String(topicId)} with channel ${String(channelId)}`));
  }) as MessageHandlerCb);
  
  // Listen specifically for EveryoneTopic creation attempts
  messageBusMonitor.on('topic:create:everyone', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `EveryoneTopic creation attempt`, ...args));
  }) as MessageHandlerCb);
  
  // Listen for topic creation steps
  messageBusMonitor.on('topic:creation:step', ((source: string, topicId: unknown, step: unknown, details: unknown) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `Topic creation step for ${String(topicId)}: ${String(step)}`, details));
  }) as MessageHandlerCb);
  
  // Listen for topic creation failures
  messageBusMonitor.on('topic:error', ((source: string, topicId: unknown, error: unknown) => {
    console.error(...formatMessage('topic:error', source, 
      `Topic creation failed for ${String(topicId)}:`, error));
  }) as MessageHandlerCb);
  
  console.log('Topic creation monitoring enabled');
}

// Add channel event system debug monitoring
function enableChannelEventDebug() {
  // Monitor ChannelManager events
  messageBusMonitor.on('ChannelManager.processNewVersion', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('CHANNEL_EVENT', source, 
      `ChannelManager.processNewVersion`, ...args));
  }) as MessageHandlerCb);
  
  // Monitor channel creation specifically
  messageBusMonitor.on('channel:create', ((source: string, channelId: unknown) => {
    console.log(...formatMessage('CHANNEL_EVENT', source, 
      `Channel creation: ${String(channelId)}`));
  }) as MessageHandlerCb);
  
  // Monitor channel updates
  messageBusMonitor.on('channel:update', ((source: string, channelInfoIdHash: unknown, channelId: unknown) => {
    console.log(...formatMessage('CHANNEL_EVENT', source, 
      `Channel updated: ${String(channelId)}, hash: ${String(channelInfoIdHash)}`));
  }) as MessageHandlerCb);
  
  // Monitor OEvent operations related to channel events
  messageBusMonitor.on('OEvent.listen', ((source: string, eventName: unknown, listenerCount: unknown) => {
    console.log(...formatMessage('EVENT_DEBUG', source, 
      `Listener added to ${eventName}, new count: ${listenerCount}`));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('OEvent.emit', ((source: string, eventName: unknown, listenerCount: unknown) => {
    console.log(...formatMessage('EVENT_DEBUG', source, 
      `Emitting event ${eventName} to ${listenerCount} listeners`));
  }) as MessageHandlerCb);
  
  // Add event listener for disconnect/removal events to debug listener loss
  messageBusMonitor.on('OEvent.disconnect', ((source: string, eventName: unknown, remainingCount: unknown) => {
    console.log(...formatMessage('EVENT_DEBUG', source, 
      `Listener removed from ${eventName}, remaining: ${remainingCount}`));
  }) as MessageHandlerCb);
  
  // Monitor for OEvent creation
  messageBusMonitor.on('OEvent.create', ((source: string, eventName: unknown) => {
    console.log(...formatMessage('EVENT_DEBUG', source, 
      `OEvent created: ${eventName}`));
  }) as MessageHandlerCb);
  
  // Monitor for channel event emission specifically
  messageBusMonitor.on('ChannelManager.onUpdated:emit', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('CHANNEL_EVENT', source, 
      `ChannelManager.onUpdated event emitted`, ...args));
  }) as MessageHandlerCb);
  
  // Monitor TopicModel events
  messageBusMonitor.on('TopicModel.init', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `TopicModel initialization`, ...args));
  }) as MessageHandlerCb);
  
  messageBusMonitor.on('TopicModel.addTopicToRegistry', ((source: string, topicId: unknown, channelId: unknown) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `addTopicToRegistry - Starting for topic id: ${topicId}, channel: ${channelId}`));
  }) as MessageHandlerCb);
  
  // Monitor TopicModel.createTopic specifically
  messageBusMonitor.on('TopicModel.createTopic', ((source: string, topicId: unknown, params: unknown) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `TopicModel.createTopic called for ${String(topicId)}`, params));
  }) as MessageHandlerCb);
  
  // Monitor TopicModel handling of channel events
  messageBusMonitor.on('TopicModel.handleChannelEvent', ((source: string, ...args: unknown[]) => {
    console.log(...formatMessage('TOPIC_EVENT', source, 
      `TopicModel handling channel event`, ...args));
  }) as MessageHandlerCb);
  
  console.log('Channel event system debugging enabled');
}

// Initialize the monitoring
setupMonitoring();
enableDetailedTopicLogging();
enableModelStateLogging();
monitorTopicCreation();
enableChannelEventDebug();
console.log('Message bus monitoring initialized');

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
  messageBusMonitor.send(type, source, message, ...args);
  
  // Also output directly to console with the right formatting to ensure visibility
  console.log(...formatMessage(type, source, message, ...args));
}

// Export utilities
export default {
  setLogLevel,
  sendTestMessage,
  enableDetailedChannelLogging,
  enableDetailedTopicLogging,
  enableModelStateLogging,
  monitorTopicCreation,
  enableChannelEventDebug,
  debugLog,
  
  // For advanced usage or testing
  messageBusMonitor
};
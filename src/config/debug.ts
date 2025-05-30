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

// Initialize one.core logging with 'debug' to enable comprehensive logging
initLoggingConfig('debug');

// Create debug message bus
const debugBus = createMessageBus('DebugConfig');

// Enable message bus listeners for comprehensive debugging
debugBus.on('ChannelManager:debug', (src, ...messages) => {
  console.log(`[DEBUG] ${src}:`, ...messages);
});

debugBus.on('ChannelManager:log', (src, ...messages) => {
  console.log(`[LOG] ${src}:`, ...messages);
});

// Configure debug namespaces - enable comprehensive debugging
const DEBUG_NAMESPACES: string[] = [
  // Enable comprehensive one.core debugging
  'one:*',
  'chum:*',
  'websocket:*',
  'connection:*',
  'handshake:*',
  'protocol:*',
  'sync:*',
  'network:*',
  'transport:*',
  
  // Message Bus Debug
  'ChannelManager',
  'ChannelManager:debug',
  'ChannelManager:log',
  'ChannelManager:*',
  'one:models:channel*',
  'one:*:channel*',
  '*channel*',
  
  // Exclude noisy debug output
  '-*serialize*',
  '-*lock*',
  '-*promise*',
  '-*version*'
];

// Enable debug for configured namespaces
const debug = Debug('one');

// Configure environment for comprehensive message bus debug
process.env.DEBUG = DEBUG_NAMESPACES.join(',');
process.env.MESSAGE_BUS_DEBUG = 'true';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';

// Enable debug for all configured namespaces
Debug.enable(DEBUG_NAMESPACES.join(','));

/**
 * Configure debug environment for enhanced pairing and connection debugging
 */
export function configureDebugEnvironment(): void {
  // Enable comprehensive pairing and connection debugging
  console.log('[Debug] Configuring enhanced pairing and connection debugging');
  
  // Enable one.core pairing and connection debug output
  process.env.ONE_CORE_DEBUG = 'true';
  process.env.ONE_CORE_PAIRING_DEBUG = 'true';
  process.env.ONE_CORE_CONNECTION_DEBUG = 'true';
  process.env.ONE_CORE_WEBSOCKET_DEBUG = 'true';
  process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
  process.env.ONE_CORE_NETWORK_DEBUG = 'true';
  
  // Enable one.models debugging for pairing and connections
  process.env.ONE_MODELS_DEBUG = 'true';
  process.env.ONE_MODELS_PAIRING_DEBUG = 'true';
  process.env.ONE_MODELS_CONNECTION_DEBUG = 'true';
  
  // Enable specific debug namespaces for pairing and connections
  const debugNamespaces = [
    // Core pairing and connection namespaces
    'one:pairing*',
    'one:connection*',
    'one:websocket*',
    'one:transport*',
    'one:network*',
    
    // Models debugging
    'one:models:pairing*',
    'one:models:connection*',
    'one:models:websocket*',
    
    // Channel debugging (keep existing)
    'one:models:channel*',
    'one:*:channel*',
    '*channel*',
    
    // Discovery and network
    'one:discovery*',
    'one:quic*',
    'one:udp*',
    
    // Platform debugging
    'one:platform*',
    
    // App-specific debugging
    'one:app:pairing*',
    'one:app:connection*',
    'one:app:websocket*'
  ];
  
  process.env.DEBUG = debugNamespaces.join(',');
  
  // Set debug levels for comprehensive output
  process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
  process.env.ONE_CORE_DEBUG_LEVEL = 'debug';
  
  // Enable verbose logging for critical components
  process.env.ONE_MODELS_PAIRING_VERBOSE = 'true';
  process.env.ONE_MODELS_CONNECTION_VERBOSE = 'true';
  process.env.ONE_CORE_PAIRING_VERBOSE = 'true';
  process.env.ONE_CORE_CONNECTION_VERBOSE = 'true';
  
  // Disable less critical debug output to reduce noise
  process.env.ONE_CORE_PROMISE_DEBUG = 'false';
  process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
  process.env.ONE_CORE_LOCK_DEBUG = 'false';
  process.env.ONE_CORE_VERSION_DEBUG = 'false';
  process.env.ONE_CORE_STORAGE_DEBUG = 'false';
  process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
  process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
  
  console.log('[Debug] Enhanced pairing and connection debugging enabled');
  console.log('[Debug] Debug namespaces:', debugNamespaces.join(', '));
}

/**
 * Configure debug for production builds
 */
export function configureProductionDebug(): void {
  // In production, only enable critical error logging
  process.env.ONE_MODELS_DEBUG_LEVEL = 'none';
  process.env.ONE_CORE_DEBUG = 'false';
  process.env.ONE_MODELS_DEBUG = 'false';
  
  // Only enable error-level debugging
  process.env.DEBUG = 'one:app:error*,one:models:error*,one:core:error*';
  
  debug('Production debug configuration applied');
}

/**
 * Configure debug for development builds
 */
export function configureDevelopmentDebug(): void {
  // In development, enable comprehensive debugging
  process.env.ONE_MODELS_DEBUG_LEVEL = 'none';
  process.env.ONE_CORE_DEBUG = 'false';
  process.env.ONE_MODELS_DEBUG = 'false';
  
  // Enable comprehensive debugging for development
  const devNamespaces = [
    'one:models:channel*',
    'one:*:channel*',
    '*channel*',
    'one:app:*',
    'one:pairing*',
    'one:connection*'
  ];
  
  process.env.DEBUG = devNamespaces.join(',');
  
  debug('Development debug configuration applied');
}

// Apply appropriate configuration based on environment
if (__DEV__) {
  configureDebugEnvironment();
} else {
  configureProductionDebug();
}

export default debug; 
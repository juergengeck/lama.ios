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

// Configure debug namespaces - minimal set focused on CommServer
const DEBUG_NAMESPACES: string[] = [
  'one:*',
  'CommunicationServerListener*',
  'CommunicationServerConnection_Client*', 
  'IncomingConnectionManager*',
  'ConnectionRouteManager*',
  'LeuteConnectionsModule*'
];

// Enable debug for configured namespaces
process.env.DEBUG = DEBUG_NAMESPACES.join(',');

// Enable debug for all configured namespaces
Debug.enabled = () => true;  // Force enable all debug
Debug.enable(DEBUG_NAMESPACES.join(','));

// Enable one.models message bus debugging
process.env.ONE_MODELS_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';

/**
 * Initialize one.core logging configuration (lazy loaded to avoid platform mismatch)
 */
export async function initOneCoreLogging(): Promise<void> {
  try {
    const { initLoggingConfig } = await import('@refinio/one.core/lib/system/expo/logging-config.js');
    // Initialize one.core logging with 'debug' to enable comprehensive logging
    initLoggingConfig('debug');
    console.log('[Debug] one.core logging initialized');
  } catch (error) {
    console.warn('[Debug] Could not initialize one.core logging:', error);
  }
}

/**
 * Configure debug environment for enhanced debugging
 */
export function configureDebugEnvironment(): void {
  console.log('[Debug] Enhanced debugging enabled for CommServer registration');
}

/**
 * Configure debug for development builds
 */
export function configureDevelopmentDebug(): void {
  // Enable comprehensive debugging for development
  const devNamespaces = [
    'one:*',
    'CommunicationServerListener*',
    'CommunicationServerConnection_Client*'
  ];
  
  process.env.DEBUG = devNamespaces.join(',');
  Debug.enable(devNamespaces.join(','));
}

// Apply appropriate configuration based on environment
if (__DEV__) {
  configureDebugEnvironment();
} else {
  configureDevelopmentDebug();
}

export default Debug('one'); 
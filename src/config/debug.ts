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
import { initLoggingConfig } from '@refinio/one.core/lib/system/expo/logging-config.js';

// Initialize one.core logging with 'debug' to enable comprehensive logging
initLoggingConfig('debug');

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
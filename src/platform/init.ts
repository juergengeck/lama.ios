import { debugCriticalModules } from '../utils/nativeModuleDebug';
import { initializeQuicTransport } from '../models/network/setup';
import { configureWebSocketForReactNative } from './webSocketConfig';
import { configureDebugEnvironment } from '../config/debug';
import { Platform } from 'react-native';

/**
 * Initialize the platform for the current system
 */
export async function initPlatform() {
  console.log('[Initialization] Starting platform initialization');
  
  // DISABLED: All debugging and monitoring that interferes with one.core
  console.log('[Initialization] ⚠️  All custom WebSocket enhancements DISABLED');
  console.log('[Initialization] ⚠️  Using one.core built-in connection handling ONLY');
  
  // Basic platform initialization only
  if (__DEV__) {
    const moduleResults = debugCriticalModules();
    console.log('[Initialization] Module debug results:', moduleResults.length, 'modules checked');
  }
  
  // Initialize QUIC transport but don't override WebSocket
  console.log('[Initialization] Starting QUIC transport initialization');
  await initializeQuicTransport();
  console.log('[Initialization] ✅ Platform initialization completed (minimal mode)');
}

/**
 * Platform initialization for React Native
 * 
 * This module sets up platform-specific configurations and services.
 */

/**
 * Initialize platform-specific configurations
 */
export async function initializePlatform(): Promise<void> {
  console.log('[Platform] Initializing platform for', Platform.OS);
  
  // ONLY do basic WebSocket configuration for React Native
  // Do NOT enable any monitoring or connection management
  configureWebSocketForReactNative();
  
  console.log('[Platform] ⚠️  Custom connection management DISABLED');
  console.log('[Platform] ⚠️  Using one.core built-in connection handling only');
  
  console.log('[Platform] Platform initialization completed (minimal mode)');
} 
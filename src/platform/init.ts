import { debugCriticalModules } from '../utils/nativeModuleDebug';
import { initializeQuicTransport } from '../models/network/setup';
import { configureDebugEnvironment } from '../config/debug';
import { Platform } from 'react-native';

/**
 * Initialize the platform for the current system
 */
export async function initPlatform() {
  console.log('[Initialization] Starting platform initialization');
  
  // Basic platform initialization only
  if (__DEV__) {
    const moduleResults = debugCriticalModules();
    console.log('[Initialization] Module debug results:', moduleResults.length, 'modules checked');
  }
  
  // Initialize QUIC transport
  console.log('[Initialization] Starting QUIC transport initialization');
  await initializeQuicTransport();
  console.log('[Initialization] ✅ Platform initialization completed');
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
  console.log('[Platform] Platform initialization completed');
} 
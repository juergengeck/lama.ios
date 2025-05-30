/**
 * WebSocket Configuration for React Native
 * 
 * Uses one.core's enhanced WebSocket implementation with keep-alive functionality
 * The WebSocket enhancement is now handled directly in one.core/src/system/expo/websocket.ts
 */

// Import React Native's WebSocket implementation
import { Platform } from 'react-native';

/**
 * Configure WebSocket for React Native - No longer needed since one.core handles everything
 * This function is kept for backward compatibility but does nothing
 */
export function configureWebSocketForReactNative() {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    console.log('[WebSocket Config] Using one.core enhanced WebSocket implementation');
    console.log('[WebSocket Config] Keep-alive functionality is built into one.core WebSocket factory');
  }
}

/**
 * Restore original WebSocket implementation - No longer needed
 * This function is kept for backward compatibility but does nothing
 */
export function restoreOriginalWebSocket() {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    console.log('[WebSocket Config] No need to restore - using standard one.core WebSocket');
  }
}

/**
 * Get WebSocket configuration
 */
export function getWebSocketConfig() {
  return {
    enhanced: true,
    pingInterval: 20000, // 20 seconds
    pongTimeout: 10000,  // 10 seconds  
    connectionTimeout: 30000, // 30 seconds
    implementation: 'one.core built-in'
  };
} 
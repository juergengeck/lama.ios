/**
 * Platform-specific code initialization
 * 
 * This file initializes all platform-specific implementations and integrates with one.core.
 * It follows the principle of using one.core implementations whenever available,
 * while providing custom implementations only when necessary.
 * 
 * Key architectural decisions:
 * 1. For QUIC transport: 
 *    - QUIC transport is initialized in the root index.js file
 *    - We don't handle QUIC transport in this file to avoid initialization issues
 * 
 * 2. For UDP: We import our custom implementation
 *    - This is primarily for development/testing
 *    - In production, the app should use one.core's UDPModule via the udp-module package
 *    - The udp-module package re-exports one.core's UDPModule for Expo/RN discoverability
 */

// Import UDP module implementation
import './udp';

console.log('[Platform] UDP module initialized');

// Export our UDP implementation
// Note: In production, code should import from '@lama/UDPModule' which
// re-exports one.core's implementation
export * from './udp'; 
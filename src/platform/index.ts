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
 * 2. For UDP: We import our Turbo Module implementation with fallback
 *    - Primarily uses native UDPModule for improved performance and reliability
 *    - Falls back to a mock implementation when native module is not available
 *    - This approach ensures the app can still load even without native UDP support
 */

// Import UDP module implementation
import './udp';

// Log UDP module initialization
console.log(`[Platform] UDP Module initialized`);

// Export our UDP implementation
// Note: In production, code should import from '@lama/UDPModule' which
// re-exports one.core's implementation
export * from './udp'; 
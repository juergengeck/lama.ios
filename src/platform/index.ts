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
 * 
 * 3. For UDP Direct Buffer: We import our Turbo Module implementation
 *    - Uses native UDPDirectModule for zero-copy buffer handling
 *    - Provides efficient memory management for UDP communication
 *    - Works alongside the standard UDP implementation
 */

// Import UDP module implementation
import './udp';

// Import UDP direct buffer module implementation
import './udp-direct';

// Log UDP module initialization
console.log(`[Platform] UDP Module initialized`);

// Log UDP direct buffer module initialization
console.log(`[Platform] UDP Direct Buffer Module initialized`);

// Export our UDP implementation
// Note: In production, code should import from '@lama/UDPModule' which
// re-exports one.core's implementation
export * from './udp';

// Export our UDP direct buffer implementation
// Note: In production, code should import from '@lama/UDPDirectModule' which
// re-exports one.core's implementation
export * from './udp-direct'; 
// Disable all debug output as early as possible - MUST be before any imports
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'false';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = '-*';  // Disable all debug output
process.env.NODE_DEBUG = ''; // Disable Node.js internal debug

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

// Log UDP module initialization without debug
console.log(`[Platform] UDP Module initialized`);
console.log(`[Platform] UDP Direct Buffer Module initialized`);

// Export our UDP implementation
// Note: In production, code should import from '@lama/UDPModule' which
// re-exports one.core's implementation
export * from './udp';

// Export our UDP direct buffer implementation
// Note: In production, code should import from '@lama/UDPDirectModule' which
// re-exports one.core's implementation
export * from './udp-direct'; 
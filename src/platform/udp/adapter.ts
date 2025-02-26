/**
 * UDPModule adapter for one.core
 * 
 * This adapter provides a compatible interface with one.core's UDPModule.
 * It serves as a bridge between our custom UDP implementation and the one.core system.
 * 
 * Purpose:
 * 1. Development and testing - Allows testing UDP functionality without modifying one.core
 * 2. Interface compatibility - Ensures our implementation matches one.core's interface
 * 3. Fallback mechanism - Can be used if the one.core implementation is unavailable
 * 
 * Note: In production, applications should use the one.core UDPModule via the udp-module package,
 * which re-exports the one.core implementation for Expo/React Native discoverability.
 * 
 * The adapter pattern used here allows for:
 * - Clean separation of concerns
 * - Easy switching between implementations
 * - Consistent interface for consumers
 */

import UDPModule, { UDPSocket, createSocket, RemoteInfo, UDPSocketOptions } from './index';

// Re-export everything from the UDPModule
// This ensures the adapter has the same interface as the one.core implementation
export { UDPSocket, createSocket, RemoteInfo, UDPSocketOptions };
export default UDPModule; 
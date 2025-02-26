/**
 * Modern UDP module for React Native
 * 
 * This module re-exports the UDPModule from one.core to make it discoverable by Expo/React Native.
 * 
 * Architectural purpose:
 * 1. Discoverability - Makes the one.core UDPModule discoverable by Expo/React Native build system
 * 2. Integration - Provides a clean integration point between one.core and the application
 * 3. Versioning - Allows for version control of the UDP module separate from one.core
 * 
 * This approach follows the principle of using one.core implementations whenever available,
 * rather than creating duplicate implementations. The package structure allows:
 * 
 * - Clean dependency management
 * - Proper module resolution in the React Native bundler
 * - Consistent interface across the application
 * - Future extensibility if needed
 * 
 * Usage:
 * ```
 * import UDPModule from '@lama/UDPModule';
 * const socket = UDPModule.createSocket({ type: 'udp4' });
 * ```
 * 
 * Note: This is the recommended way to access UDP functionality in production,
 * rather than using the custom implementation in src/platform/udp.
 */

// Re-export the UDPModule from one.core
import UDPModule from '@refinio/one.core/lib/system/UDPModule.js';

export default UDPModule; 
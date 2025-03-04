/**
 * Modern UDP Direct Buffer Module for React Native
 * 
 * This module re-exports the UDPDirectModule from one.core to make it discoverable by Expo/React Native.
 * 
 * Architectural purpose:
 * 1. Discoverability - Makes the one.core UDPDirectModule discoverable by Expo/React Native build system
 * 2. Integration - Provides a clean integration point between one.core and the application
 * 3. Versioning - Allows for version control of the UDP direct buffer module separate from one.core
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
 * import UDPDirectModule from '@lama/UDPDirectModule';
 * const buffer = UDPDirectModule.createBuffer(1500);
 * ```
 * 
 * Note: This is the recommended way to access UDP direct buffer functionality in production,
 * working alongside the standard UDPModule for core UDP functionality.
 */

// Re-export the UDPDirectModule from one.core
import UDPDirectModule from '@refinio/one.core/lib/system/UDPDirectModule.js';

export default UDPDirectModule; 
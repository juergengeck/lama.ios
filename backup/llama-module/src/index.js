/**
 * Modern LLM module for React Native
 * 
 * This module re-exports the LlamaModule from one.core to make it discoverable by Expo/React Native.
 * 
 * Architectural purpose:
 * 1. Discoverability - Makes the one.core LlamaModule discoverable by Expo/React Native build system
 * 2. Integration - Provides a clean integration point between one.core and the application
 * 3. Versioning - Allows for version control of the LLM module separate from one.core
 * 
 * This approach follows the principle of using one.core implementations whenever available,
 * rather than creating duplicate implementations. The package structure allows:
 * 
 * - Clean dependency management
 * - Proper module resolution in the React Native bundler
 * - Consistent interface across the application
 * - Future extensibility if needed (e.g., alternative LLM backends)
 * 
 * Usage:
 * ```
 * import LlamaModule from '@lama/LlamaModule';
 * const context = await LlamaModule.initLlama({ model: "path/to/model.gguf" });
 * ```
 * 
 * Note: This is the recommended way to access LLM functionality in production,
 * rather than using the direct llama.rn implementation.
 */

// Re-export the LlamaModule from one.core
import LlamaModule from '@refinio/one.core/lib/system/LlamaModule.js';

export default LlamaModule; 
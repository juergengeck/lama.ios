/**
 * LLM integration through one.core
 * 
 * This module re-exports the LlamaModule from one.core instead of directly using llama.rn.
 * This approach follows the same pattern as the UDP module integration:
 * 
 * 1. one.core defines platform-agnostic interfaces (LlamaModule.ts)
 * 2. one.core implements platform-specific adapters (llama-rn.ts for React Native)
 * 3. Applications use the platform-agnostic interface
 * 
 * Benefits:
 * - Clean separation of platform-specific implementation details
 * - Potential to swap implementations (e.g., llama.cpp instead of llama.rn in Node.js)
 * - Consistent interface across different platforms
 * - Better testability through clean abstractions
 * 
 * Usage:
 * ```
 * import LlamaModule from '@lama/llama-core';
 * const context = await LlamaModule.initLlama({ model: "path/to/model.gguf" });
 * ```
 */

// Re-export the LlamaModule from one.core
import LlamaModule from '@refinio/one.core/lib/system/LlamaModule.js';

export default LlamaModule; 
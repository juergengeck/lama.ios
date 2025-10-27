/**
 * @lama/mlx - Apple MLX Framework integration for on-device LLM inference
 *
 * Provides React Native bridge to Apple's MLX framework for privacy-first,
 * offline-capable LLM inference on iOS devices.
 */

export { MLXModule } from './MLXModule';
export { MLXLLMManager } from './MLXLLMManager';
export type {
  MLXMessage,
  MLXChatOptions,
  MLXModelInfo,
  MLXStreamEvent
} from './types';

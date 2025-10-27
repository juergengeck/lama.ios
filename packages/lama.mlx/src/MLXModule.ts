/**
 * MLXModule - React Native bridge to Apple MLX Framework
 *
 * Provides JavaScript interface to native MLX implementation for
 * on-device LLM inference on iOS.
 */

import { NativeEventEmitter, Platform, type EventSubscription } from 'react-native';
import type { TurboModule } from 'react-native';
import NativeMLX from './NativeMLX';
import type {
  MLXMessage,
  MLXChatOptions,
  MLXModelInfo,
  MLXLoadingProgress
} from './types';

// TurboModules implement the necessary event emitter interface
type EventEmittingTurboModule = TurboModule & {
  addListener: (eventType: string) => void;
  removeListeners: (count: number) => void;
};

// Get TurboModule instance (iOS only)
const MLXBridge = Platform.OS === 'ios' ? NativeMLX : null;

// Event emitter for streaming (TurboModules are event emitters)
const mlxEmitter =
  Platform.OS === 'ios' && MLXBridge
    ? new NativeEventEmitter(MLXBridge as EventEmittingTurboModule)
    : null;

/**
 * Available MLX model configurations
 */
const AVAILABLE_MODELS: MLXModelInfo[] = [
  {
    id: 'llama-3.2-3b',
    name: 'LLaMA 3.2 3B',
    provider: 'mlx',
    description: '4-bit quantized LLaMA 3.2 - Recommended for most use cases',
    size: 2_100_000_000, // ~2.1 GB
    minDevice: 'iPhone 12'
  },
  {
    id: 'phi-2',
    name: 'Phi-2',
    provider: 'mlx',
    description: '4-bit quantized Phi-2 - Fast and lightweight',
    size: 1_700_000_000, // ~1.7 GB
    minDevice: 'iPhone 11'
  },
  {
    id: 'qwen-2.5',
    name: 'Qwen 2.5',
    provider: 'mlx',
    description: '4-bit quantized Qwen 2.5 - Multilingual support',
    size: 2_000_000_000, // ~2.0 GB
    minDevice: 'iPhone 12'
  }
];

/**
 * MLXModule - Main interface for MLX operations
 */
export class MLXModule {
  private static activeStreamListeners: Set<any> = new Set();

  /**
   * Check if MLX is available on this platform
   */
  static isAvailable(): boolean {
    return Platform.OS === 'ios' && MLXBridge !== null;
  }

  /**
   * Load a specific model
   *
   * @param modelId - Model identifier (e.g., 'llama-3.2-3b')
   * @param onProgress - Optional callback for download progress
   * @param onModelLoaded - Optional callback with model cache path after loading
   * @returns Promise that resolves when model is loaded
   */
  static async loadModel(
    modelId: string = 'llama-3.2-3b',
    onProgress?: (progress: MLXLoadingProgress) => void,
    onModelLoaded?: (modelPath: string | null, modelId: string) => Promise<void>
  ): Promise<void> {
    if (!this.isAvailable()) {
      throw new Error('MLX is only available on iOS');
    }

    console.log(`[MLXModule] Loading model: ${modelId}`);

    // Listen for progress events if callback provided
    let progressListener: any = null;
    if (onProgress && mlxEmitter) {
      progressListener = mlxEmitter.addListener(
        'onMLXLoadingProgress',
        (event: MLXLoadingProgress) => {
          if (event.modelId === modelId) {
            onProgress(event);
          }
        }
      );
    }

    try {
      const result = await MLXBridge!.loadModel(modelId);
      if (!result.success) {
        throw new Error(`Failed to load model: ${modelId}`);
      }
      console.log(`[MLXModule] Model loaded successfully: ${modelId}`);

      // If we have a model path and callback, trigger auto-import
      if (result.modelPath && onModelLoaded) {
        console.log(`[MLXModule] Model cached at: ${result.modelPath}`);
        await onModelLoaded(result.modelPath, modelId);
      } else if (onModelLoaded) {
        await onModelLoaded(null, modelId);
      }
    } finally {
      progressListener?.remove();
    }
  }

  /**
   * Get the last loaded model's cache path
   */
  static async getLastLoadedModelPath(): Promise<string | null> {
    if (!this.isAvailable()) {
      return null;
    }

    const result = await MLXBridge!.getLastLoadedModelPath();
    return result.path ?? null;
  }

  /**
   * Chat with the model
   *
   * @param options - Chat options including messages and callbacks
   * @returns Promise resolving to the response text
   */
  static async chat(options: MLXChatOptions): Promise<string> {
    if (!this.isAvailable()) {
      throw new Error('MLX is only available on iOS');
    }

    const {
      messages,
      modelId = 'llama-3.2-3b',
      stream = false,
      temperature = 0.7,
      maxTokens = 1000,
      onChunk,
      onComplete,
      onError
    } = options;

    console.log(`[MLXModule] Chat request - Model: ${modelId}, Stream: ${stream}`);

    if (stream) {
      return this.chatStreaming(
        messages,
        modelId,
        temperature,
        maxTokens,
        onChunk,
        onComplete,
        onError
      );
    }

    // Non-streaming mode
    try {
      const result = await MLXBridge!.chat(
        messages as unknown as Array<{[key: string]: string}>,
        modelId,
        false,
        temperature,
        maxTokens
      );

      if (!result.success || !result.response) {
        throw new Error('Chat request failed');
      }

      return result.response;
    } catch (error) {
      console.error('[MLXModule] Chat error:', error);
      throw error;
    }
  }

  /**
   * Internal streaming chat implementation
   */
  private static async chatStreaming(
    messages: MLXMessage[],
    modelId: string,
    temperature: number,
    maxTokens: number,
    onChunk?: (chunk: string) => void,
    onComplete?: (response: string) => void,
    onError?: (error: Error) => void
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!mlxEmitter) {
        reject(new Error('Event emitter not available'));
        return;
      }

      let fullResponse = '';

      // Chunk listener
      const chunkListener = mlxEmitter.addListener(
        'onMLXStreamChunk',
        (event: { chunk: string; partial: string }) => {
          fullResponse = event.partial;
          onChunk?.(event.chunk);
        }
      );
      this.activeStreamListeners.add(chunkListener);

      // Complete listener
      const completeListener = mlxEmitter.addListener(
        'onMLXComplete',
        (event: { response: string }) => {
          this.cleanupListeners([chunkListener, completeListener, errorListener]);
          onComplete?.(event.response);
          resolve(event.response);
        }
      );
      this.activeStreamListeners.add(completeListener);

      // Error listener
      const errorListener = mlxEmitter.addListener(
        'onMLXError',
        (event: { message: string }) => {
          this.cleanupListeners([chunkListener, completeListener, errorListener]);
          const error = new Error(event.message);
          onError?.(error);
          reject(error);
        }
      );
      this.activeStreamListeners.add(errorListener);

      // Start streaming
      MLXBridge!.chat(
        messages as unknown as Array<{[key: string]: string}>,
        modelId,
        true,
        temperature,
        maxTokens
      ).catch((error) => {
        this.cleanupListeners([chunkListener, completeListener, errorListener]);
        reject(error);
      });
    });
  }

  /**
   * Get list of available models
   */
  static getAvailableModels(): MLXModelInfo[] {
    return AVAILABLE_MODELS;
  }

  /**
   * Get currently loaded model ID
   */
  static async getCurrentModel(): Promise<string | null> {
    if (!this.isAvailable()) {
      return null;
    }

    const result = await MLXBridge!.getCurrentModel();
    return result.modelId ?? null;
  }

  /**
   * Unload the current model to free memory
   */
  static async unloadModel(): Promise<void> {
    if (!this.isAvailable()) {
      return;
    }

    console.log('[MLXModule] Unloading current model');
    const result = await MLXBridge!.unloadModel();
    if (!result.success) {
      throw new Error('Failed to unload model');
    }
  }

  /**
   * Check if a specific model is loaded
   */
  static async isModelLoaded(modelId: string): Promise<boolean> {
    if (!this.isAvailable()) {
      return false;
    }

    const result = await MLXBridge!.isModelLoaded(modelId);
    return result.loaded;
  }

  /**
   * Clean up event listeners
   */
  private static cleanupListeners(listeners: any[]): void {
    listeners.forEach((listener) => {
      listener?.remove();
      this.activeStreamListeners.delete(listener);
    });
  }

  /**
   * Clean up all active listeners (call on unmount)
   */
  static cleanup(): void {
    this.activeStreamListeners.forEach((listener) => listener?.remove());
    this.activeStreamListeners.clear();
  }
}

/**
 * TurboModule spec for @lama/mlx
 *
 * This file defines the native interface for the MLX module using React Native's
 * new TurboModule system. The Codegen will automatically generate C++ JSI bindings.
 */

import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  /**
   * Load a specific MLX model
   */
  loadModel(modelId: string): Promise<{
    success: boolean;
    modelPath?: string;
  }>;

  /**
   * Chat with the loaded model
   */
  chat(
    messages: Array<{[key: string]: string}>,
    modelId: string,
    stream: boolean,
    temperature: number,
    maxTokens: number
  ): Promise<{
    success: boolean;
    response?: string;
  }>;

  /**
   * Get list of available models
   */
  getAvailableModels(): Promise<{
    models: Array<{
      id: string;
      name: string;
      provider: string;
      size: string;
      description: string;
    }>;
  }>;

  /**
   * Get currently loaded model ID
   */
  getCurrentModel(): Promise<{
    modelId?: string;
  }>;

  /**
   * Unload current model to free memory
   */
  unloadModel(): Promise<{
    success: boolean;
  }>;

  /**
   * Check if a model is loaded
   */
  isModelLoaded(modelId: string): Promise<{
    loaded: boolean;
  }>;

  /**
   * Get the last loaded model's cache path
   */
  getLastLoadedModelPath(): Promise<{
    path?: string;
  }>;

  /**
   * Add event listener
   */
  addListener(eventType: string): void;

  /**
   * Remove event listeners
   */
  removeListeners(count: number): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('MLXModule');

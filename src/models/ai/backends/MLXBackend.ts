/**
 * MLXBackend - Apple MLX Framework backend
 *
 * Provides on-device LLM inference using Apple's MLX Framework (iOS only).
 * Implements the LLMBackend interface for compatibility with lama.core handlers.
 */

import { Platform } from 'react-native';
import type { LLMBackend, ChatMessage, LLMModel, ChatResponse } from '../LLMBackend';
import { MLXModule, MLXLLMManager } from '@lama/mlx';
import type { LLMManager } from '../LLMManager';

export class MLXBackend implements LLMBackend {
  private mlxManager: MLXLLMManager;
  private llmManager?: LLMManager;
  public isInitialized: boolean = false;

  constructor(llmManager?: LLMManager) {
    // Check platform availability
    if (Platform.OS !== 'ios') {
      console.warn('[MLXBackend] MLX is only available on iOS');
    }

    this.mlxManager = new MLXLLMManager();
    this.llmManager = llmManager;

    // Connect to local model manager if provided
    if (llmManager) {
      this.mlxManager.setLocalModelManager({
        listModels: async () => {
          const models = await llmManager.listModels();
          return models.map(m => ({
            name: m.name,
            filename: m.filename || ''
          }));
        },
        getModelPath: async (filename: string) => {
          return llmManager.getModelPathByFilename(filename);
        },
        importFromMLXCache: async (mlxCachePath: string, modelId: string) => {
          return llmManager.importFromMLXCache(mlxCachePath, modelId);
        }
      });
      console.log('[MLXBackend] Connected to local model manager with auto-import support');
    }
  }

  // ===== Lifecycle =====

  async init(): Promise<void> {
    if (this.isInitialized) {
      console.log('[MLXBackend] Already initialized');
      return;
    }

    if (Platform.OS !== 'ios') {
      throw new Error('MLX is only available on iOS');
    }

    console.log('[MLXBackend] Initializing MLX...');

    try {
      await this.mlxManager.init();
      this.isInitialized = true;
      console.log('[MLXBackend] MLX initialized successfully');
    } catch (error) {
      console.error('[MLXBackend] Failed to initialize:', error);
      console.log('[MLXBackend] Backend will remain unavailable, but app can continue');
      // Don't throw - mark backend as unavailable but allow app to continue
      this.isInitialized = false;
    }
  }

  async cleanup(): Promise<void> {
    console.log('[MLXBackend] Cleaning up...');

    if (this.isInitialized) {
      await this.mlxManager.cleanup();
      this.isInitialized = false;
    }

    console.log('[MLXBackend] Cleanup complete');
  }

  // ===== Model Management =====

  async getAvailableModels(): Promise<LLMModel[]> {
    const models = await this.mlxManager.getAvailableModels();

    console.log('[MLXBackend] Available models:', models.length);

    return models.map(model => ({
      id: model.id,
      name: model.name,
      provider: model.provider,
      isLoaded: model.isLoaded,
      isDefault: model.isDefault
    }));
  }

  async getModel(modelId: string): Promise<LLMModel | undefined> {
    return this.mlxManager.getModel(modelId);
  }

  async getModels(): Promise<LLMModel[]> {
    return this.getAvailableModels();
  }

  async loadModel(modelId: string, onProgress?: (progress: number) => void): Promise<void> {
    console.log('[MLXBackend] Loading model:', modelId);

    await MLXModule.loadModel(modelId, (progressEvent) => {
      onProgress?.(progressEvent.progress);
    });

    console.log('[MLXBackend] Model loaded:', modelId);
  }

  async setDefaultModel(modelId: string): Promise<void> {
    console.log('[MLXBackend] Setting default model:', modelId);

    await this.mlxManager.setDefaultModel(modelId);

    console.log('[MLXBackend] Default model set:', modelId);
  }

  get defaultModelId(): string {
    return this.mlxManager.defaultModelId;
  }

  // ===== Generation =====

  async chat(messages: ChatMessage[], modelId?: string): Promise<string> {
    if (!this.isInitialized) {
      throw new Error('MLXBackend not initialized');
    }

    console.log('[MLXBackend] chat:', {
      messages: messages.length,
      modelId: modelId || this.defaultModelId
    });

    const response = await this.mlxManager.chat(messages, modelId);

    return response;
  }

  async chatWithAnalysis(
    messages: ChatMessage[],
    modelId?: string,
    options?: { onStream?: (chunk: string) => void }
  ): Promise<ChatResponse> {
    if (!this.isInitialized) {
      throw new Error('MLXBackend not initialized');
    }

    console.log('[MLXBackend] chatWithAnalysis:', {
      messages: messages.length,
      modelId: modelId || this.defaultModelId,
      streaming: !!options?.onStream
    });

    const result = await this.mlxManager.chatWithAnalysis(messages, modelId, options);

    return {
      response: result.response,
      analysis: result.analysis,
      modelId: modelId || this.defaultModelId
    };
  }

  // ===== API Key Management (Not applicable for MLX) =====

  async setApiKey(provider: string, apiKey: string): Promise<void> {
    console.warn('[MLXBackend] MLX does not use API keys');
  }

  async testClaudeApiKey(apiKey: string): Promise<boolean> {
    console.warn('[MLXBackend] MLX does not use API keys');
    return true;
  }

  async testOpenAIApiKey(apiKey: string): Promise<boolean> {
    console.warn('[MLXBackend] MLX does not use API keys');
    return true;
  }

  async discoverClaudeModels(apiKey: string): Promise<void> {
    console.warn('[MLXBackend] MLX does not support dynamic model discovery');
  }

  // ===== Debugging =====

  debugToolsState(): any {
    return this.mlxManager.debugToolsState();
  }
}

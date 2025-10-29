/**
 * MLXLLMManager - Adapter for lama.core handlers
 *
 * Implements the LLM Manager interface expected by lama.core handlers
 * (AIHandler, TopicAnalysisHandler) using MLX as the backend.
 *
 * Supports both Hugging Face model IDs and local file paths from
 * the lama.core import system.
 */

import { MLXModule } from './MLXModule';
import type { MLXMessage } from './types';

/**
 * Model information format expected by lama.core
 */
interface LLMModel {
  id: string;
  name: string;
  provider: string;
  isLoaded?: boolean;
  isDefault?: boolean;
  filename?: string; // Optional filename for local models
}

/**
 * Optional LLM Manager reference for accessing local models
 */
interface LocalModelManager {
  listModels(): Promise<Array<{ name: string; filename: string }>>;
  getModelPath(filename: string): Promise<string>;
  importFromMLXCache(mlxCachePath: string, modelId: string): Promise<any>;
}

/**
 * MLXLLMManager - Bridges MLX to lama.core handler interface
 */
export class MLXLLMManager {
  private currentModelId: string = 'llama-3.2-3b';
  public isInitialized: boolean = false;
  private initPromise: Promise<void> | null = null;
  private localModelManager?: LocalModelManager;

  // Map internal model IDs to Hugging Face model IDs
  private static readonly MODEL_ID_MAP: Record<string, string> = {
    'llama-3.2-3b': 'mlx-community/Llama-3.2-3B-Instruct-4bit',
  };

  /**
   * Set the local model manager for accessing imported models
   *
   * @param manager - LLM Manager instance with access to local storage
   */
  setLocalModelManager(manager: LocalModelManager): void {
    this.localModelManager = manager;
    console.log('[MLXLLMManager] Local model manager connected');
  }

  /**
   * Resolve a model ID to either a Hugging Face ID or a local file path
   *
   * @param modelId - Model ID (name or path)
   * @param options - Resolution options
   * @returns Full path if local model, otherwise the model ID
   * @throws Error if model is not found locally and autoDownload is false
   */
  private async resolveModelPath(
    modelId: string,
    options?: { autoDownload?: boolean }
  ): Promise<string> {
    // If already a path, return as-is
    if (modelId.startsWith('/') || modelId.startsWith('file://')) {
      return modelId;
    }

    // Try to find local model by name
    if (this.localModelManager) {
      try {
        const models = await this.localModelManager.listModels();
        const localModel = models.find(m => m.name === modelId);

        if (localModel) {
          const path = await this.localModelManager.getModelPath(localModel.filename);
          console.log(`[MLXLLMManager] Resolved ${modelId} to local path: ${path}`);
          return path;
        } else {
          console.warn(
            `[MLXLLMManager] Model "${modelId}" not found in local storage.`,
            'It will be auto-downloaded by MLX from Hugging Face.',
            'Note: Auto-downloaded models are stored in iOS system cache and won\'t appear in Settings.',
            'To manage models in Settings, import them via the Import button first.'
          );
        }
      } catch (error) {
        console.warn('[MLXLLMManager] Error resolving local model:', error);
      }
    }

    // Map internal ID to Hugging Face ID if available
    const hfModelId = MLXLLMManager.MODEL_ID_MAP[modelId] || modelId;

    // Return as Hugging Face ID
    // MLX will auto-download to system cache (not visible in Settings)
    console.log(`[MLXLLMManager] Using Hugging Face model ID: ${hfModelId}`);
    console.log(`[MLXLLMManager] This model will be auto-downloaded to iOS system cache`);
    return hfModelId;
  }

  /**
   * Initialize the manager and load default model
   */
  async init(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    // Prevent concurrent initialization
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.doInit();
    await this.initPromise;
    this.initPromise = null;
  }

  private async doInit(): Promise<void> {
    console.log('[MLXLLMManager] Initializing with model:', this.currentModelId);

    if (!MLXModule.isAvailable()) {
      console.warn('[MLXLLMManager] MLX not available on this platform');
      // Still mark as initialized but in degraded mode
      this.isInitialized = true;
      return;
    }

    try {
      // Resolve model ID to path if it's a local model
      const modelPath = await this.resolveModelPath(this.currentModelId);

      await MLXModule.loadModel(
        modelPath,
        (progress) => {
          console.log(
            `[MLXLLMManager] Loading ${progress.modelId}: ${(progress.progress * 100).toFixed(0)}%`
          );
        },
        // Auto-import callback
        async (cachePath, modelId) => {
          if (cachePath && this.localModelManager) {
            console.log(`[MLXLLMManager] Auto-importing model from cache: ${cachePath}`);
            try {
              await this.localModelManager.importFromMLXCache(cachePath, modelId);
              console.log(`[MLXLLMManager] Auto-import successful for ${modelId}`);
            } catch (error) {
              console.error(`[MLXLLMManager] Auto-import failed:`, error);
              // Don't throw - model is still loaded in MLX
            }
          }
        }
      );

      this.isInitialized = true;
      console.log('[MLXLLMManager] Initialized successfully');
    } catch (error) {
      console.error('[MLXLLMManager] Initialization failed:', error);
      console.log('[MLXLLMManager] Continuing in degraded mode - models can be loaded manually later');
      // Mark as initialized but without a loaded model
      // Users can load models manually when needed
      this.isInitialized = true;
    }
  }

  /**
   * Chat with the model (non-streaming)
   *
   * @param messages - Array of message objects
   * @param modelId - Optional model ID (defaults to current model)
   * @returns Response text
   */
  async chat(
    messages: Array<{ role: string; content: string }>,
    modelId?: string
  ): Promise<string> {
    await this.ensureInitialized();

    const targetModel = modelId || this.currentModelId;

    // Resolve to path if local model
    const modelPath = await this.resolveModelPath(targetModel);

    console.log(
      `[MLXLLMManager] Chat request - Model: ${targetModel}, Messages: ${messages.length}`
    );

    const response = await MLXModule.chat({
      messages: messages as MLXMessage[],
      modelId: modelPath,
      stream: false
    });

    return response;
  }

  /**
   * Chat with analysis support (used by lama.core handlers)
   *
   * @param messages - Array of message objects
   * @param modelId - Optional model ID
   * @param options - Optional streaming callback
   * @returns Response with optional analysis
   */
  async chatWithAnalysis(
    messages: Array<{ role: string; content: string }>,
    modelId?: string,
    options?: { onStream?: (chunk: string) => void }
  ): Promise<{ response: string; analysis?: any }> {
    await this.ensureInitialized();

    const targetModel = modelId || this.currentModelId;

    // Resolve to path if local model
    const modelPath = await this.resolveModelPath(targetModel);

    if (options?.onStream) {
      console.log('[MLXLLMManager] Chat with streaming');

      const response = await MLXModule.chat({
        messages: messages as MLXMessage[],
        modelId: modelPath,
        stream: true,
        onChunk: options.onStream
      });

      return { response };
    }

    console.log('[MLXLLMManager] Chat without streaming');
    const response = await this.chat(messages, modelId);
    return { response };
  }

  /**
   * Get available models (both Hugging Face and local)
   */
  async getAvailableModels(): Promise<LLMModel[]> {
    const mlxModels = MLXModule.getAvailableModels();
    const models: LLMModel[] = mlxModels.map((model) => ({
      id: model.id,
      name: model.name,
      provider: model.provider,
      isLoaded: model.id === this.currentModelId && this.isInitialized,
      isDefault: model.id === this.currentModelId
    }));

    // Add local models if manager available
    if (this.localModelManager) {
      try {
        const localModels = await this.localModelManager.listModels();

        for (const localModel of localModels) {
          // Don't duplicate if already in list
          if (!models.find(m => m.name === localModel.name)) {
            models.push({
              id: localModel.name,
              name: localModel.name,
              provider: 'mlx-local',
              filename: localModel.filename,
              isLoaded: localModel.name === this.currentModelId && this.isInitialized,
              isDefault: localModel.name === this.currentModelId
            });
          }
        }
      } catch (error) {
        console.warn('[MLXLLMManager] Error getting local models:', error);
      }
    }

    return models;
  }

  /**
   * Get a specific model by ID
   */
  async getModel(modelId: string): Promise<LLMModel | undefined> {
    const models = await this.getAvailableModels();
    return models.find((m) => m.id === modelId);
  }

  /**
   * Set default model and load it
   */
  async setDefaultModel(modelId: string): Promise<void> {
    console.log(`[MLXLLMManager] Setting default model to: ${modelId}`);

    const model = await this.getModel(modelId);
    if (!model) {
      throw new Error(`Model not found: ${modelId}`);
    }

    // Unload current model if different
    if (this.currentModelId !== modelId && this.isInitialized) {
      await MLXModule.unloadModel();
    }

    // Load new model (resolve path if local)
    this.currentModelId = modelId;
    const modelPath = await this.resolveModelPath(modelId);

    await MLXModule.loadModel(
      modelPath,
      (progress) => {
        console.log(
          `[MLXLLMManager] Loading ${progress.modelId}: ${(progress.progress * 100).toFixed(0)}%`
        );
      },
      // Auto-import callback
      async (cachePath, originalModelId) => {
        if (cachePath && this.localModelManager) {
          console.log(`[MLXLLMManager] Auto-importing model from cache: ${cachePath}`);
          try {
            await this.localModelManager.importFromMLXCache(cachePath, originalModelId);
            console.log(`[MLXLLMManager] Auto-import successful for ${originalModelId}`);
          } catch (error) {
            console.error(`[MLXLLMManager] Auto-import failed:`, error);
            // Don't throw - model is still loaded in MLX
          }
        }
      }
    );

    console.log(`[MLXLLMManager] Default model changed to: ${modelId}`);
  }

  /**
   * Get default model ID
   */
  get defaultModelId(): string {
    return this.currentModelId;
  }

  /**
   * Test API key (not applicable for MLX, always returns true)
   */
  async testClaudeApiKey(apiKey: string): Promise<boolean> {
    console.warn('[MLXLLMManager] MLX does not use API keys');
    return true;
  }

  /**
   * Test OpenAI API key (not applicable for MLX, always returns true)
   */
  async testOpenAIApiKey(apiKey: string): Promise<boolean> {
    console.warn('[MLXLLMManager] MLX does not use API keys');
    return true;
  }

  /**
   * Set API key (not applicable for MLX, no-op)
   */
  async setApiKey(provider: string, apiKey: string): Promise<void> {
    console.warn('[MLXLLMManager] MLX does not use API keys');
  }

  /**
   * Discover Claude models (not applicable for MLX, no-op)
   */
  async discoverClaudeModels(apiKey: string): Promise<void> {
    console.warn('[MLXLLMManager] MLX does not support dynamic model discovery');
  }

  /**
   * Get all models (alias for getAvailableModels)
   */
  async getModels(): Promise<LLMModel[]> {
    return this.getAvailableModels();
  }

  /**
   * Debug tools state (returns basic info)
   */
  debugToolsState(): any {
    return {
      initialized: this.isInitialized,
      currentModel: this.currentModelId,
      platform: 'mlx',
      available: MLXModule.isAvailable(),
      models: this.getAvailableModels()
    };
  }

  /**
   * Ensure manager is initialized
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.isInitialized) {
      await this.init();
    }
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    console.log('[MLXLLMManager] Cleaning up');

    if (this.isInitialized) {
      await MLXModule.unloadModel();
    }

    MLXModule.cleanup();
    this.isInitialized = false;
  }
}

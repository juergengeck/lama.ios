import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent, ModelInfo } from './types';
import { initLlama, LlamaContext, loadLlamaModelInfo, type ContextParams, type TokenData, type CompletionParams, type ModelInfo as LlamaModelInfo } from 'llama.rn';
import * as FileSystem from 'expo-file-system';

export interface LlamaRNModel {
  getModelInfo(): Promise<ModelInfo>;
  complete(params: GenerateParams): Promise<GenerateResult>;
  destroy(): Promise<void>;
}

/**
 * Clean implementation for local LLM inference using llama.rn
 * Provides high-level interface while maintaining direct access to native features
 */
export class LlamaModel implements LlamaRNModel {
  private modelPath: string;
  private model: LlamaContext | null = null;
  private state: ModelState = 'loading';
  private gpuEnabled: boolean = false;
  private gpuReason?: string;

  /**
   * Event emitted during text generation
   */
  public readonly onProgress = new OEvent<(event: GenerationProgressEvent) => void>();

  /**
   * Event emitted when model state changes
   */
  public readonly onStateChange = new OEvent<(event: ModelStateEvent) => void>();

  /**
   * Event emitted during model loading
   */
  public readonly onLoadProgress = new OEvent<(event: { progress: number }) => void>();

  constructor(modelPath: string) {
    this.modelPath = modelPath;
  }

  /**
   * Get current model path
   */
  get currentModelPath(): string {
    return this.modelPath;
  }

  /**
   * Get current model state
   */
  get currentState(): ModelState {
    return this.state;
  }

  /**
   * Get GPU acceleration status
   */
  get isGPUEnabled(): boolean {
    return this.gpuEnabled;
  }

  /**
   * Get reason why GPU is not available (if any)
   */
  get gpuDisabledReason(): string | undefined {
    return this.gpuReason;
  }

  /**
   * Initialize the model with optimal defaults
   */
  async initialize(): Promise<void> {
    if (this.model) {
      return;
    }

    try {
      this.setState('loading');
      
      // Check if file exists
      const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
      if (!fileInfo.exists) {
        throw new Error(`Model file not found: ${this.modelPath}`);
      }

      // Clean up path - handle both file:// and file: prefixes
      const cleanPath = this.modelPath.replace(/^file:\/\/|^file:/i, '');
      
      // Initialize with optimal defaults for TinyLlama
      const modelConfig: ContextParams = {
        model: cleanPath,
        n_threads: 4,
        n_ctx: 2048,  // Match TinyLlama's context size
        n_batch: 512,
        n_gpu_layers: 1  // Try with 1 GPU layer for acceleration
      };
      
      console.log('[LlamaModel] Creating model with config:', JSON.stringify(modelConfig, null, 2));
      this.model = await initLlama(modelConfig);
      
      // GPU status not directly available, but we can infer from config
      this.gpuEnabled = (modelConfig.n_gpu_layers ?? 0) > 0;
      
      if (this.gpuEnabled) {
        console.log('[LlamaModel] GPU acceleration enabled');
      }

      this.setState('ready');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LlamaModel] Initialization failed:', message);
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (this.model) {
      try {
        console.log('[LlamaModel] Cleaning up resources');
        await this.model.release();
        this.model = null;
        this.setState('loading');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[LlamaModel] Cleanup failed:', message);
        this.setState('error', message);
        throw error;
      }
    }
  }

  /**
   * Get comprehensive status information
   */
  getStatus(): {
    state: ModelState;
    isInitialized: boolean;
    modelPath: string;
    gpuEnabled: boolean;
    gpuReason?: string;
  } {
    return {
      state: this.state,
      isInitialized: this.model !== null,
      modelPath: this.modelPath,
      gpuEnabled: this.gpuEnabled,
      gpuReason: this.gpuReason
    };
  }

  /**
   * Get basic model information using loadLlamaModelInfo
   */
  async getModelInfo(): Promise<ModelInfo> {
    try {
      // Use the new loadLlamaModelInfo function from llama.rn 0.5.4
      const modelInfo = await loadLlamaModelInfo(this.modelPath);
      
      return {
        name: this.modelPath.split('/').pop() || '',
        path: this.modelPath,
        size: 0, // Not directly available
        architecture: modelInfo.architecture,
        contextLength: modelInfo.contextLength,
        parameters: modelInfo.parameters,
        quantization: modelInfo.quantization
      };
    } catch (error) {
      console.error('[LlamaModel] Failed to get model info:', error);
      // Return basic info if detailed info is not available
      return {
        name: this.modelPath.split('/').pop() || '',
        path: this.modelPath,
        size: 0
      };
    }
  }

  /**
   * Complete text using the model
   */
  async complete(params: GenerateParams): Promise<GenerateResult> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    const completionParams: CompletionParams = {
      prompt: params.input,
      n_predict: params.maxTokens,
      temperature: params.temperature,
      top_p: params.topP,
      stop: params.stopTokens
    };

    try {
      this.setState('generating');
      let fullText = '';
      let tokens: TokenData[] = [];
      const startTime = Date.now();

      // In 0.5.4, completion returns the generated text directly
      fullText = await this.model.completion(completionParams, (token: TokenData) => {
        tokens.push(token);
        
        this.onProgress.emit({
          generatedTokens: tokens.length,
          partialText: token.token,
          elapsedTime: Date.now() - startTime,
          tokensPerSecond: tokens.length / ((Date.now() - startTime) / 1000)
        });
      });

      const endTime = Date.now();
      const elapsed = endTime - startTime;
      const tokensPerSecond = tokens.length / (elapsed / 1000);

      this.setState('ready');
      
      return {
        text: fullText,
        tokens: tokens.length,
        timings: {
          start: startTime,
          end: endTime,
          elapsed,
          tokensPerSecond
        }
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LlamaModel] Generation failed:', message);
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Clean up resources (alias for cleanup)
   */
  async destroy(): Promise<void> {
    await this.cleanup();
  }

  private setState(state: ModelState, error?: string): void {
    this.state = state;
    this.onStateChange.emit({ state, error });
  }
} 
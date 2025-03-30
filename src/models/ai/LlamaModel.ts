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
      // Clean up path - handle both file:// and file: prefixes
      const cleanPath = this.modelPath.replace(/^file:\/\/|^file:/i, '');
      
      // Use the loadLlamaModelInfo function from llama.rn
      const modelInfo = await loadLlamaModelInfo(cleanPath);
      
      // Extract filename from path
      const filename = this.modelPath.split('/').pop() || '';
      
      // Get file size if available
      let fileSize = 0;
      try {
        const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
        if (fileInfo.exists && fileInfo.size) {
          fileSize = fileInfo.size;
        }
      } catch (e) {
        console.warn('[LlamaModel] Failed to get file size:', e);
      }
      
      // Parse quantization from filename if not available in modelInfo
      let quantization = modelInfo.quantization || 'unknown';
      if (quantization === 'unknown' && filename.includes('.')) {
        const parts = filename.split('.');
        for (const part of parts) {
          if (part.startsWith('Q') && (part.includes('_K_') || part.includes('_0'))) {
            quantization = part;
            break;
          }
        }
      }
      
      // Determine architecture if not properly detected
      let architecture = modelInfo.architecture;
      if (!architecture || architecture === 'unknown') {
        // Try to detect from filename
        const lowerName = filename.toLowerCase();
        if (lowerName.includes('llama')) {
          architecture = 'llama';
        } else if (lowerName.includes('mistral')) {
          architecture = 'mistral';
        } else if (lowerName.includes('deepseek')) {
          architecture = 'deepseek';
        } else if (lowerName.includes('qwen')) {
          architecture = 'qwen';
        } else {
          architecture = 'unknown';
        }
      }
      
      console.log('[LlamaModel] Model info loaded:', {
        name: filename,
        architecture,
        parameters: modelInfo.parameters,
        contextLength: modelInfo.contextLength,
        quantization,
        size: fileSize
      });
      
      return {
        name: filename,
        path: this.modelPath,
        size: fileSize,
        architecture: architecture,
        contextLength: modelInfo.contextLength,
        parameters: modelInfo.parameters,
        quantization: quantization
      };
    } catch (error) {
      console.error('[LlamaModel] Failed to get model info:', error);
      // Return basic info if detailed info is not available
      return {
        name: this.modelPath.split('/').pop() || '',
        path: this.modelPath,
        size: 0,
        architecture: 'unknown',
        contextLength: 2048,
        parameters: 0,
        quantization: 'unknown'
      };
    }
  }

  /**
   * Generate text using the model
   */
  async complete(params: GenerateParams): Promise<GenerateResult> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    try {
      // Set state to generating
      this.setState('generating');
      
      // Configure completion parameters
      const completionParams: CompletionParams = {
        prompt: params.input,
        n_predict: params.maxTokens ?? 1024,
        temperature: params.temperature ?? 0.7,
        top_p: params.topP ?? 1.0,
        stop: params.stopTokens,
      };
      
      // Track generation metrics
      let generatedText = '';
      let totalTokens = 0;
      const startTime = Date.now() / 1000; // in seconds
      
      // Generate with token callback for streaming
      generatedText = await this.model.completion(completionParams, (token: TokenData) => {
        totalTokens++;
        
        // Calculate current metrics
        const partialText = generatedText + token.token;
        const currentTime = Date.now() / 1000; // in seconds
        const elapsedTime = currentTime - startTime;
        const tokensPerSecond = totalTokens / elapsedTime;
        
        // Emit progress event
        this.onProgress.emit({
          generatedTokens: totalTokens,
          partialText,
          elapsedTime,
          tokensPerSecond
        });
        
        // Update generated text
        generatedText = partialText;
      });
      
      // Set state back to ready
      this.setState('ready');
      
      // Calculate final metrics
      const endTime = Date.now() / 1000;
      const elapsedTime = endTime - startTime;
      const tokensPerSecond = totalTokens / elapsedTime;
      
      // Return result with all necessary metadata
      return {
        text: generatedText,
        tokens: totalTokens,
        finishReason: 'stop',
        timing: {
          startTime,
          endTime,
          elapsedTime,
          tokensPerSecond
        },
        // For backward compatibility
        timings: {
          start: startTime,
          end: endTime,
          elapsed: elapsedTime,
          tokensPerSecond
        },
        usage: {
          promptTokens: params.input.split(/\s+/).length,
          completionTokens: totalTokens,
          totalTokens: params.input.split(/\s+/).length + totalTokens
        }
      };
    } catch (error) {
      // Set state to error and propagate
      const message = error instanceof Error ? error.message : String(error);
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
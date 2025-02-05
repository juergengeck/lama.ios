import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent } from './types';
import { LamaOneMLModel, type ModelInfo } from 'one.lama.ml';
import * as FileSystem from 'expo-file-system';

export interface LamaOneRNModel {
  getModelInfo(): Promise<ModelInfo>;
  generate(params: GenerateParams): Promise<GenerateResult>;
  destroy(): Promise<void>;
}

/**
 * Clean implementation for local LLM inference using lama.one.ml
 * Provides high-level interface while maintaining direct access to native features
 * Optimized for Apple Silicon with MLX acceleration
 */
export class LamaOneModel implements LamaOneRNModel {
  private modelPath: string;
  private model: LamaOneMLModel | null = null;
  private state: ModelState = 'loading';
  private mlxEnabled: boolean = false;
  private mlxReason?: string;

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
   * Get MLX acceleration status
   */
  get isMLXEnabled(): boolean {
    return this.mlxEnabled;
  }

  /**
   * Get reason why MLX is not available (if any)
   */
  get mlxDisabledReason(): string | undefined {
    return this.mlxReason;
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
      
      // Initialize with MLX backend by default
      this.model = new LamaOneMLModel(cleanPath, {
        contextSize: 2048,
        batchSize: 512,
        useGPU: true,
        memoryConfig: {
          // Let native code handle defaults based on device capabilities
          // Only override if needed for specific use cases
        }
      });
      
      await this.model.initialize();
      
      // Check MLX status
      const info = await this.model.getModelInfo();
      this.mlxEnabled = info.backend === 'mlx';
      
      if (this.mlxEnabled) {
        console.log('[LamaOneModel] MLX acceleration enabled');
        
        // Log memory configuration
        const memStats = await this.model.getMemoryStats();
        console.log('[LamaOneModel] Memory configuration:', {
          gpuCache: Math.round(memStats.gpuCache / (1024 * 1024)) + 'MB',
          gpuMemory: Math.round(memStats.gpuMemory / (1024 * 1024)) + 'MB',
          peakMemory: Math.round(memStats.peakMemory / (1024 * 1024)) + 'MB',
          gpuCacheLimit: Math.round(memStats.gpuCacheLimit / (1024 * 1024)) + 'MB',
          memoryLimit: Math.round(memStats.memoryLimit / (1024 * 1024)) + 'MB'
        });
      } else {
        this.mlxReason = 'MLX not available, falling back to CoreML';
        console.log('[LamaOneModel] MLX not available, using CoreML');
      }

      this.setState('ready');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Initialization failed:', message);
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
        console.log('[LamaOneModel] Cleaning up resources');
        await this.model.cleanup();
        this.model = null;
        this.setState('loading');
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[LamaOneModel] Cleanup failed:', message);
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
    metalEnabled: boolean;  // Map MLX to Metal for backward compatibility
    metalReason?: string;
  } {
    return {
      state: this.state,
      isInitialized: this.model !== null,
      modelPath: this.modelPath,
      metalEnabled: this.mlxEnabled,  // Map MLX to Metal for backward compatibility
      metalReason: this.mlxReason
    };
  }

  /**
   * Get model information including MLX status
   */
  async getModelInfo(): Promise<ModelInfo> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }
    const info = await this.model.getModelInfo();
    const memStats = await this.model.getMemoryStats();
    
    return {
      name: this.modelPath.split('/').pop() || '',
      path: this.modelPath,
      size: 0, // Size not available yet
      backend: info.backend,
      device: info.device,
      capabilities: info.capabilities,
      memoryStats: memStats
    };
  }

  /**
   * Complete text using the model with MLX acceleration
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    try {
      this.setState('generating');
      let fullText = '';
      let tokenCount = 0;
      const startTime = Date.now();

      const stream = await this.model.generateStream({
        prompt: params.input,
        maxTokens: params.maxTokens || 2048,  // Default to 2048 tokens
        temperature: params.temperature,
        topP: params.topP,
        stopTokens: params.stopTokens
      });

      for await (const token of stream) {
        tokenCount++;
        fullText += token.text;
        
        const elapsedTime = Date.now() - startTime;
        this.onProgress.emit({
          generatedTokens: tokenCount,
          partialText: token.text,
          elapsedTime,
          tokensPerSecond: (tokenCount / elapsedTime) * 1000
        });
      }

      const endTime = Date.now();
      const elapsed = endTime - startTime;

      this.setState('ready');
      
      return {
        text: fullText,
        tokens: tokenCount,
        timings: {
          start: startTime,
          end: endTime,
          elapsed,
          tokensPerSecond: (tokenCount / elapsed) * 1000
        }
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Generation failed:', message);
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
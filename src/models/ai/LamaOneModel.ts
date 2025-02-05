import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent } from './types';
import * as FileSystem from 'expo-file-system';
import { TurboModuleRegistry, TurboModule } from 'react-native';
import type { MLXModelConfig, MLXInferenceResult, GGUFMetadata } from 'one.lama.mlx/build/OneLamaMlx.types';

interface OneLamaMlxTurboModule extends TurboModule {
  loadModel(config: MLXModelConfig): Promise<boolean>;
  generate(input: string): Promise<{ text: string; timeTaken: number }>;
  getModelMetadata(): Promise<any>;
}

export interface ModelInfo {
  name?: string;
  path: string;
  size: number;
  backend: 'mlx' | 'coreml';
  device: string;
  capabilities: string[];
  memoryStats?: {
    gpuMemory: number;
    gpuCache: number;
    peakMemory: number;
    gpuCacheLimit: number;
    memoryLimit: number;
  };
}

export interface LamaOneRNModel {
  getModelInfo(): Promise<ModelInfo>;
  generate(params: GenerateParams): Promise<GenerateResult>;
  destroy(): Promise<void>;
}

/**
 * Clean implementation for local LLM inference using MLX
 * Provides high-level interface while maintaining direct access to native features
 * Optimized for Apple Silicon with MLX acceleration
 */
export class LamaOneModel implements LamaOneRNModel {
  private modelPath: string;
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
      const config: MLXModelConfig = {
        modelPath: cleanPath,
        maxTokens: 2048,
        temperature: 0.7,
        loadMetadata: true
      };
      
      const OneLamaMlx = TurboModuleRegistry.get<OneLamaMlxTurboModule>('OneLamaMlx');

      if (!OneLamaMlx) {
        throw new Error('OneLamaMlx module not found');
      }
      
      const success = await OneLamaMlx.loadModel(config);
      if (!success) {
        throw new Error('Failed to load model');
      }
      
      // Check MLX status
      const metadata = await OneLamaMlx.getModelMetadata();
      this.mlxEnabled = metadata?.architecture === 'mlx';
      
      if (this.mlxEnabled) {
        console.log('[LamaOneModel] MLX acceleration enabled');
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
    try {
      console.log('[LamaOneModel] Cleaning up resources');
      // No explicit cleanup needed for OneLamaMlx
      this.setState('loading');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Cleanup failed:', message);
      this.setState('error', message);
      throw error;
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
      isInitialized: this.state === 'ready',
      modelPath: this.modelPath,
      metalEnabled: this.mlxEnabled,  // Map MLX to Metal for backward compatibility
      metalReason: this.mlxReason
    };
  }

  /**
   * Get model information including MLX status
   */
  async getModelInfo(): Promise<ModelInfo> {
    const OneLamaMlx = TurboModuleRegistry.get<OneLamaMlxTurboModule>('OneLamaMlx');

    if (!OneLamaMlx) {
      throw new Error('OneLamaMlx module not found');
    }

    const metadata = await OneLamaMlx.getModelMetadata();
    if (!metadata) {
      throw new Error('Model metadata not available');
    }
    
    return {
      name: metadata.name,
      path: this.modelPath,
      size: 0, // Size not available from metadata
      backend: this.mlxEnabled ? 'mlx' : 'coreml',
      device: 'apple-silicon',
      capabilities: ['chat', 'inference'],
      // Memory stats not available from OneLamaMlx
    };
  }

  /**
   * Complete text using the model with MLX acceleration
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    try {
      this.setState('generating');
      const startTime = Date.now();

      const OneLamaMlx = TurboModuleRegistry.get<OneLamaMlxTurboModule>('OneLamaMlx');

      if (!OneLamaMlx) {
        throw new Error('OneLamaMlx module not found');
      }

      const result = await OneLamaMlx.generate(params.input);
      
      const endTime = Date.now();
      const elapsed = endTime - startTime;

      this.setState('ready');
      
      return {
        text: result.text,
        tokens: Math.floor(result.timeTaken * 10), // Rough estimate of tokens
        timings: {
          start: startTime,
          end: endTime,
          elapsed,
          tokensPerSecond: Math.floor((result.timeTaken * 10) / elapsed * 1000)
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
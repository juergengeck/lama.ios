import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent } from './types';
import * as FileSystem from 'expo-file-system';
import { TurboModuleRegistry, TurboModule, NativeModules } from 'react-native';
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
    console.log('[LamaOneModel] Constructor called with path:', modelPath);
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
      console.log('[LamaOneModel] Starting initialization');
      this.setState('loading');
      
      // Check if file exists
      const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
      if (!fileInfo.exists) {
        console.error('[LamaOneModel] Model file not found:', this.modelPath);
        throw new Error(`Model file not found: ${this.modelPath}`);
      }

      console.log('[LamaOneModel] File exists:', this.modelPath);

      // Clean up path - handle both file:// and file: prefixes
      const cleanPath = this.modelPath.replace(/^file:\/\/|^file:/i, '');
      console.log('[LamaOneModel] Cleaned path:', cleanPath);
      
      // Initialize with MLX backend by default
      const config: MLXModelConfig = {
        modelPath: cleanPath,
        maxTokens: 2048,
        temperature: 0.7,
        loadMetadata: true
      };
      
      // Try to get OneLamaMlx module
      console.log('[LamaOneModel] Attempting to get OneLamaMlx module');
      const OneLamaMlx = TurboModuleRegistry.getEnforcing<OneLamaMlxTurboModule>('OneLamaMlx');
      
      if (!OneLamaMlx) {
        console.error('[LamaOneModel] OneLamaMlx module not found');
        console.log('[LamaOneModel] Available modules:', Object.keys(NativeModules));
        throw new Error('OneLamaMlx module not found. This could be because:\n- The native module is not properly linked\n- The TurboModule is not properly registered\n- The app needs to be rebuilt');
      }
      
      console.log('[LamaOneModel] OneLamaMlx module found, attempting to load model');
      const success = await OneLamaMlx.loadModel(config);
      console.log('[LamaOneModel] Model load result:', success);
      
      if (!success) {
        throw new Error('Failed to load model');
      }
      
      // Check MLX status
      console.log('[LamaOneModel] Getting model metadata');
      const metadata = await OneLamaMlx.getModelMetadata();
      console.log('[LamaOneModel] Model metadata:', metadata);
      
      this.mlxEnabled = metadata?.architecture === 'mlx';
      
      if (this.mlxEnabled) {
        console.log('[LamaOneModel] MLX acceleration enabled');
      } else {
        this.mlxReason = metadata?.backend === 'coreml' 
          ? 'MLX not available, using CoreML backend'
          : 'MLX not available, no hardware acceleration';
        console.log('[LamaOneModel] MLX status:', this.mlxReason);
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
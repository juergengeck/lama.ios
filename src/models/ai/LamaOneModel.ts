import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent } from './types';
import * as FileSystem from 'expo-file-system';
import type { MLXModelConfig, MLXInferenceResult } from '@refinio/one.lama.mlx';
import { TurboModuleRegistry, TurboModule } from 'react-native';

interface OneLamaMlxTurboModule extends TurboModule {
  loadModel(config: MLXModelConfig): Promise<boolean>;
  generate(prompt: string): Promise<MLXInferenceResult>;
  getModelMetadata(): Promise<any>;
  getMemoryStats(): Promise<{
    gpuMemory: number;
    gpuCache: number;
    peakMemory: number;
    gpuCacheLimit: number;
    memoryLimit: number;
  }>;
  cleanup(): Promise<void>;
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

/**
 * Clean implementation for local LLM inference using one.lama.mlx
 * Provides high-level interface while maintaining direct access to native features
 */
export class LamaOneModel {
  private modelPath: string;
  private state: ModelState = 'loading';
  private initialized: boolean = false;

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

  private setState(state: ModelState, error?: string) {
    this.state = state;
    this.onStateChange.emit({ state, error });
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
      
      // Get TurboModule
      const OneLamaMlx = TurboModuleRegistry.getEnforcing<OneLamaMlxTurboModule>('OneLamaMlx');
      
      // Initialize with optimal defaults
      const config: MLXModelConfig = {
        modelPath: cleanPath,
        maxTokens: 2048,
        temperature: 0.7,
        loadMetadata: true
      };
      
      // Initialize model
      const success = await OneLamaMlx.loadModel(config);
      if (!success) {
        throw new Error('Failed to load model');
      }
      
      this.initialized = true;
      this.setState('ready');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Initialization failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state
      });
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
      if (this.initialized) {
        const OneLamaMlx = TurboModuleRegistry.getEnforcing<OneLamaMlxTurboModule>('OneLamaMlx');
        await OneLamaMlx.cleanup();
        this.initialized = false;
      }
      this.setState('loading');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Cleanup failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state
      });
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ModelInfo> {
    if (!this.initialized) {
      throw new Error('Model not initialized');
    }

    const OneLamaMlx = TurboModuleRegistry.getEnforcing<OneLamaMlxTurboModule>('OneLamaMlx');
    const metadata = await OneLamaMlx.getModelMetadata();
    const memoryStats = await OneLamaMlx.getMemoryStats();

    return {
      name: metadata.name,
      path: this.modelPath,
      size: metadata.size || 0,
      backend: metadata.backend || 'mlx',
      device: metadata.device || 'apple-silicon',
      capabilities: metadata.capabilities || ['chat', 'inference'],
      memoryStats
    };
  }

  /**
   * Complete text using the model
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    try {
      if (!this.initialized) {
        throw new Error('Model not initialized');
      }

      this.setState('generating');
      const startTime = Date.now();

      const OneLamaMlx = TurboModuleRegistry.getEnforcing<OneLamaMlxTurboModule>('OneLamaMlx');
      const result = await OneLamaMlx.generate(params.prompt);

      const timeTaken = Date.now() - startTime;

      this.setState('ready');
      return {
        text: result.text,
        timeTaken: timeTaken / 1000, // Convert to seconds
        tokens: 0, // Token count not available
        stopReason: 'length'
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Generation failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state,
        prompt: params.prompt.substring(0, 100) + '...' // Log first 100 chars of prompt
      });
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
} 
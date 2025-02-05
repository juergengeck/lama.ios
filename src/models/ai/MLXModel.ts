import { NativeModules } from 'react-native';
import type { LocalAISettings } from '../../types/llm';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerationProgressEvent, ModelLoadEvent, ModelStateEvent, ModelState, GenerateParams, GenerateResult, AICapability, AIProvider } from './types';

const { LamaOneML } = NativeModules;

export interface MLXConfig {
  contextSize?: number;
  batchSize?: number;
  useGPU?: boolean;
  gpuCacheLimit?: number;
}

export interface MLXMemoryStats {
  gpuMemory: number;
  gpuCacheLimit: number;
}

/**
 * MLX-based provider for local LLM inference
 */
export class MLXModel implements AIProvider {
  private modelPath: string;
  private config: MLXConfig;
  private isInitialized: boolean = false;
  private topic?: Topic;

  public readonly name = 'MLX';
  public readonly capabilities: AICapability = {
    isAvailable: true,
    requiresNetwork: false,
    maxContextSize: 2048,
    supportsStreaming: true
  };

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
  public readonly onLoadProgress = new OEvent<(event: ModelLoadEvent) => void>();

  constructor(modelPath: string, config: MLXConfig = {}) {
    this.modelPath = modelPath;
    this.config = {
      contextSize: 2048,
      batchSize: 512,
      useGPU: true,
      gpuCacheLimit: 512 * 1024 * 1024,
      ...config
    };
  }

  async initialize(): Promise<void> {
    try {
      await LamaOneML.initializeWithPath(this.modelPath);
      await LamaOneML.setConfig(this.config);
      this.isInitialized = true;
      this.onStateChange.emit({ state: 'ready' });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('Failed to initialize MLX model:', errorMessage);
      this.onStateChange.emit({ state: 'error', error: errorMessage });
      throw error;
    }
  }

  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized) {
      throw new Error('Model not initialized');
    }

    try {
      const startTime = Date.now() / 1000;
      const result = await LamaOneML.generate(
        params.input,
        params.maxTokens ?? 100,
        params.temperature ?? 0.7,
        params.topP ?? 0.9
      );

      const endTime = Date.now() / 1000;
      const elapsed = endTime - startTime;

      return {
        text: result,
        tokens: result.split(/\s+/).length, // Rough estimate
        timings: {
          start: startTime,
          end: endTime,
          elapsed,
          tokensPerSecond: result.split(/\s+/).length / elapsed
        }
      };
    } catch (error) {
      console.error('Generation failed:', error);
      throw error;
    }
  }

  async loadSession(sessionPath: string): Promise<void> {
    // Not implemented for MLX
  }

  async saveSession(sessionPath: string): Promise<void> {
    // Not implemented for MLX
  }

  async getMemoryStats(): Promise<MLXMemoryStats> {
    if (!this.isInitialized) {
      throw new Error('Model not initialized');
    }

    return await LamaOneML.getMemoryStats();
  }

  setTopic(topic: Topic): void {
    this.topic = topic;
  }

  async cleanup(): Promise<void> {
    if (this.isInitialized) {
      await LamaOneML.cleanup();
      this.isInitialized = false;
      this.onStateChange.emit({ state: 'ready' });
    }
  }
} 
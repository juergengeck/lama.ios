import { requireNativeModule } from 'expo-modules-core';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';

import { FullmoonError, FullmoonErrorCode } from './errors/FullmoonError';
import type { GenerationProgressEvent, ModelStateEvent, ModelLoadEvent } from './types';

const ExpoFullmoonModule = requireNativeModule('ExpoFullmoon');

/**
 * Model initialization configuration
 */
export interface FullmoonConfig {
  /** Path to the model file in one.core's blob storage */
  modelPath: string;
  /** Number of GPU layers to offload (0 for CPU-only) */
  nGpuLayers?: number;
  /** Number of threads for CPU inference */
  threads?: number;
  /** Batch size for processing */
  batchSize?: number;
}

/**
 * Text generation parameters
 */
export interface GenerateParams {
  /** Input text/prompt */
  input: string;
  /** Maximum number of tokens to generate */
  maxTokens?: number;
  /** Temperature for sampling (0.0-1.0) */
  temperature?: number;
  /** Top-p sampling threshold (0.0-1.0) */
  topP?: number;
  /** List of strings that stop generation when encountered */
  stopTokens?: string[];
  /** Whether to stream tokens as they're generated */
  stream?: boolean;
}

/**
 * Generation result
 */
export interface GenerateResult {
  /** Generated text */
  text: string;
  /** Number of tokens generated */
  tokens: number;
  /** Timing information */
  timings: {
    /** Start timestamp (seconds) */
    start: number;
    /** End timestamp (seconds) */
    end: number;
    /** Total elapsed time (seconds) */
    elapsed: number;
    /** Generation speed (tokens/second) */
    tokensPerSecond: number;
  };
}

/**
 * Native module for local LLM inference using MLX
 */
export class ExpoFullmoon {
  private readonly module = ExpoFullmoonModule;
  private isInitialized = false;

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

  constructor() {
    // Register event listeners
    this.module.addListener('progress', (event: GenerationProgressEvent) => {
      this.onProgress.emit(event);
    });

    this.module.addListener('stateChange', (event: ModelStateEvent) => {
      this.onStateChange.emit(event);
    });

    this.module.addListener('loadProgress', (event: ModelLoadEvent) => {
      this.onLoadProgress.emit(event);
    });
  }

  /**
   * Initialize the model from one.core's blob storage
   * @param config Configuration including path to model file in blob storage
   * @throws {FullmoonError} If initialization fails
   */
  async initialize(config: FullmoonConfig): Promise<void> {
    try {
      await this.module.initialize({
        modelPath: config.modelPath,
        nGpuLayers: config.nGpuLayers ?? 0,
        threads: config.threads ?? 4,
        batchSize: config.batchSize ?? 512
      });
      this.isInitialized = true;
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Generate text based on input parameters
   * @param params Generation parameters
   * @throws {FullmoonError} If generation fails or model not initialized
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized) {
      throw new FullmoonError(
        FullmoonErrorCode.INVALID_STATE,
        'Model not initialized'
      );
    }

    try {
      return await this.module.generate({
        input: params.input,
        maxTokens: params.maxTokens ?? 128,
        temperature: params.temperature ?? 0.8,
        topP: params.topP ?? 0.95,
        stopTokens: params.stopTokens ?? [],
        stream: params.stream ?? false
      });
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Tokenize text into token IDs
   * @throws {FullmoonError} If tokenization fails
   */
  async tokenize(text: string): Promise<number[]> {
    try {
      return await this.module.tokenize(text);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Convert token IDs back to text
   * @throws {FullmoonError} If detokenization fails
   */
  async detokenize(tokens: number[]): Promise<string> {
    try {
      return await this.module.detokenize(tokens);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Load model state from file
   * @throws {FullmoonError} If loading fails
   */
  async loadState(path: string): Promise<boolean> {
    try {
      return await this.module.loadState(path);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Save model state to file
   * @throws {FullmoonError} If saving fails
   */
  async saveState(path: string): Promise<void> {
    try {
      await this.module.saveState(path);
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Stop ongoing text generation
   */
  stopGeneration(): void {
    if (this.isInitialized) {
      this.module.stopGeneration();
    }
  }

  /**
   * Clean up resources
   */
  cleanup(): void {
    if (this.isInitialized) {
      this.module.cleanup();
      this.isInitialized = false;
    }
  }

  /**
   * Purge model cache to free memory
   */
  purgeCache(): void {
    if (this.isInitialized) {
      this.module.purgeCache();
    }
  }

  /**
   * Check if Metal acceleration is supported
   * @throws {FullmoonError} If check fails
   */
  async checkMetalSupport(): Promise<boolean> {
    try {
      return await this.module.checkMetalSupport();
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }
} 
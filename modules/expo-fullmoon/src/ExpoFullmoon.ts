import { requireNativeModule, EventEmitter, Subscription } from 'expo-modules-core';
import { FullmoonError } from './errors/FullmoonError';

/**
 * Model initialization configuration
 */
export interface FullmoonConfig {
  /** Path to the model file */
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
 * Progress event data
 */
export interface ProgressEvent {
  /** Current token text */
  token: string;
  /** Number of tokens generated so far */
  count: number;
  /** Current generation speed (tokens/second) */
  speed: number;
}

/**
 * Main ExpoFullmoon module class
 */
export class ExpoFullmoon extends EventEmitter {
  private readonly module = requireNativeModule('ExpoFullmoon');

  /**
   * Initialize the model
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
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Generate text based on input parameters
   * @throws {FullmoonError} If generation fails
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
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
    this.module.stopGeneration();
  }

  /**
   * Clean up resources
   */
  cleanup(): void {
    this.module.cleanup();
  }

  /**
   * Purge model cache to free memory
   */
  purgeCache(): void {
    this.module.purgeCache();
  }

  /**
   * Check if Metal acceleration is supported
   */
  async checkMetalSupport(): Promise<boolean> {
    try {
      return await this.module.checkMetalSupport();
    } catch (error) {
      throw FullmoonError.fromNativeError(error);
    }
  }

  /**
   * Add a listener for generation progress events
   * @returns Subscription that can be used to remove the listener
   */
  addProgressListener(listener: (event: ProgressEvent) => void): Subscription {
    return this.addListener<ProgressEvent>('onProgress', listener);
  }
} 
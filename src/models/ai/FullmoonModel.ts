import { OEvent } from '@refinio/one.models/lib/misc/OEvent';

import { ExpoFullmoon, type FullmoonConfig, type GenerateParams, type GenerateResult, type GenerationProgressEvent, type ModelStateEvent, type ModelLoadEvent } from 'expo-fullmoon';

import type { AICapability, AIProvider } from './AIModel';

/**
 * Model for managing local LLM inference using ExpoFullmoon
 */
export class FullmoonModel implements AIProvider {
  private fullmoon: ExpoFullmoon;
  private isInitialized = false;
  private config?: FullmoonConfig;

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
    this.fullmoon = new ExpoFullmoon();
    
    // Forward events
    this.fullmoon.onProgress.listen((event) => {
      this.onProgress.emit(event);
    });

    this.fullmoon.onStateChange.listen((event) => {
      this.onStateChange.emit(event);
    });

    this.fullmoon.onLoadProgress.listen((event) => {
      this.onLoadProgress.emit(event);
    });
  }

  get name(): string {
    return 'fullmoon';
  }

  get capabilities(): AICapability {
    return {
      isAvailable: true,
      requiresNetwork: false,
      maxContextSize: 4096,
      supportsStreaming: true
    };
  }

  /**
   * Initialize the model
   */
  async initialize(): Promise<void> {
    if (this.isInitialized || !this.config) {
      return;
    }

    await this.fullmoon.initialize(this.config);
    this.isInitialized = true;
  }

  /**
   * Set model configuration
   */
  setConfig(config: FullmoonConfig): void {
    this.config = config;
  }

  /**
   * Get current model configuration
   */
  getConfig(): FullmoonConfig {
    if (!this.config) {
      throw new Error('Model not configured');
    }
    return this.config;
  }

  /**
   * Generate text based on input parameters
   * @param params Generation parameters
   * @returns Generated text and metadata
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized) {
      throw new Error('Model not initialized');
    }

    return await this.fullmoon.generate(params);
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (this.isInitialized) {
      this.fullmoon.cleanup();
      this.isInitialized = false;
    }
  }

  /**
   * Check if Metal acceleration is supported
   */
  async checkMetalSupport(): Promise<boolean> {
    return await this.fullmoon.checkMetalSupport();
  }

  /**
   * Purge model cache to free memory
   */
  purgeCache(): void {
    if (this.isInitialized) {
      this.fullmoon.purgeCache();
    }
  }
} 
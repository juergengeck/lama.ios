import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, GenerationProgressEvent, ModelStateEvent, ModelLoadEvent } from './types';
import { LLMRecipe } from '../../recipes/llm';

/**
 * Provider capabilities
 */
export interface LLMCapability {
  /** Whether the provider is available */
  isAvailable: boolean;
  /** Whether the provider requires network access */
  requiresNetwork: boolean;
  /** Maximum context size in tokens */
  maxContextSize?: number;
  /** Whether the provider supports streaming */
  supportsStreaming: boolean;
}

/**
 * Provider interface that all LLM providers must implement
 */
export interface LLMProvider {
  /** Provider name */
  name: string;
  /** Provider capabilities */
  capabilities: LLMCapability;
  /** Event emitted during text generation */
  onProgress: OEvent<(event: GenerationProgressEvent) => void>;
  /** Event emitted when model state changes */
  onStateChange: OEvent<(event: ModelStateEvent) => void>;
  /** Event emitted during model loading */
  onLoadProgress: OEvent<(event: ModelLoadEvent) => void>;
  /** Initialize the provider */
  initialize(): Promise<void>;
  /** Generate text */
  generate(params: GenerateParams): Promise<GenerateResult>;
  /** Clean up resources */
  cleanup(): Promise<void>;
}

/**
 * Main LLM model that coordinates between different providers
 * and can be stored in channels
 */
export class LLM {
  private providers: Map<string, LLMProvider> = new Map();
  private activeProvider?: LLMProvider;
  private _localModel?: { path: string; loaded: boolean };

  /**
   * Event emitted when generation progress updates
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

  /**
   * Event emitted when provider availability changes
   */
  public readonly onProviderChange = new OEvent<() => void>();

  /**
   * Get the path to the model file
   */
  get modelPath(): string | undefined {
    return this._localModel?.path;
  }

  /**
   * Set the path to the model file
   */
  set modelPath(path: string | undefined) {
    if (!this._localModel) {
      this._localModel = { path: path || '', loaded: false };
    } else {
      this._localModel.path = path || '';
    }
  }

  /**
   * Get whether the model is loaded
   */
  get loaded(): boolean {
    return this._localModel?.loaded || false;
  }

  /**
   * Set whether the model is loaded
   */
  set loaded(value: boolean) {
    if (!this._localModel) {
      this._localModel = { path: '', loaded: value };
    } else {
      this._localModel.loaded = value;
    }
  }

  /**
   * Register a provider with the model
   */
  registerProvider(provider: LLMProvider): void {
    // Forward provider events
    provider.onProgress.listen((event) => this.onProgress.emit(event));
    provider.onStateChange.listen((event) => this.onStateChange.emit(event));
    provider.onLoadProgress.listen((event) => this.onLoadProgress.emit(event));

    this.providers.set(provider.name, provider);
    this.onProviderChange.emit();
  }

  /**
   * Get all registered providers
   */
  getProviders(): LLMProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Get a provider by name
   */
  getProvider(name: string): LLMProvider | undefined {
    return this.providers.get(name);
  }

  /**
   * Set the active provider
   */
  async setActiveProvider(name: string): Promise<void> {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new Error(`Provider ${name} not found`);
    }
    this.activeProvider = provider;
  }

  /**
   * Get the active provider
   */
  getActiveProvider(): LLMProvider | undefined {
    return this.activeProvider;
  }

  /**
   * Generate text using the active provider
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.activeProvider) {
      throw new Error('No active provider set');
    }
    return await this.activeProvider.generate(params);
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    for (const provider of this.providers.values()) {
      await provider.cleanup();
    }
  }
} 
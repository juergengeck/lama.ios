import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, GenerationProgressEvent, ModelStateEvent, ModelLoadEvent } from 'expo-fullmoon';

/**
 * Provider capabilities
 */
export interface AICapability {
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
 * Provider interface that all AI providers must implement
 */
export interface AIProvider {
  /** Provider name */
  name: string;
  /** Provider capabilities */
  capabilities: AICapability;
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
 * Main AI model that coordinates between different providers
 */
export class AIModel {
  private providers: Map<string, AIProvider> = new Map();
  private activeProvider?: AIProvider;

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
   * Register a provider with the model
   */
  registerProvider(provider: AIProvider): void {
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
  getProviders(): AIProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Get a provider by name
   */
  getProvider(name: string): AIProvider | undefined {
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

    if (!provider.capabilities.isAvailable) {
      throw new Error(`Provider ${name} is not available`);
    }

    // Clean up old provider if exists
    if (this.activeProvider) {
      await this.activeProvider.cleanup();
    }

    // Initialize new provider
    await provider.initialize();
    this.activeProvider = provider;
  }

  /**
   * Get the active provider
   */
  getActiveProvider(): AIProvider | undefined {
    return this.activeProvider;
  }

  /**
   * Generate text using the active provider
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.activeProvider) {
      throw new Error('No active provider');
    }

    return await this.activeProvider.generate(params);
  }

  /**
   * Clean up resources
   */
  async shutdown(): Promise<void> {
    if (this.activeProvider) {
      await this.activeProvider.cleanup();
      this.activeProvider = undefined;
    }

    // Clean up all providers
    for (const provider of this.providers.values()) {
      await provider.cleanup();
    }

    this.providers.clear();
  }
} 
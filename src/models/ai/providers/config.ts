import type { LLMProviderConfig, LLMCapability } from '@src/recipes/llm-types';

/**
 * Provider configuration interface
 */
export interface ProviderConfiguration {
  id: string;
  name: string;
  capabilities: LLMCapability[];
  defaultSettings: {
    model: string;
    temperature: number;
    maxTokens: number;
    [key: string]: any;
  };
}

/**
 * Provider registry to manage available providers
 */
export class ProviderRegistry {
  private static instance: ProviderRegistry;
  private providers: Map<string, ProviderConfiguration> = new Map();

  private constructor() {}

  public static getInstance(): ProviderRegistry {
    if (!ProviderRegistry.instance) {
      ProviderRegistry.instance = new ProviderRegistry();
    }
    return ProviderRegistry.instance;
  }

  /**
   * Register a new provider
   */
  public registerProvider(config: ProviderConfiguration): void {
    this.providers.set(config.id, config);
  }

  /**
   * Get provider configuration
   */
  public getProvider(id: string): ProviderConfiguration | undefined {
    return this.providers.get(id);
  }

  /**
   * Get all registered providers
   */
  public getProviders(): ProviderConfiguration[] {
    return Array.from(this.providers.values());
  }

  /**
   * Create default provider config
   */
  public createDefaultConfig(id: string): LLMProviderConfig | undefined {
    const provider = this.getProvider(id);
    if (!provider) return undefined;

    return {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      name: `${id}-provider`,
      modelName: provider.name,
      type: id as LLMProviderConfig['type'],
      enabled: false,
      capabilities: provider.capabilities,
      lastUpdated: Date.now(),
      temperature: provider.defaultSettings.temperature,
      maxTokens: provider.defaultSettings.maxTokens,
      settings: {
        ...provider.defaultSettings
      }
    };
  }

  /**
   * Initialize default providers
   */
  public initializeDefaultProviders(): void {
    // Register OpenAI provider
    this.registerProvider({
      id: 'openai',
      name: 'OpenAI',
      capabilities: ['chat', 'inference'],
      defaultSettings: {
        model: 'gpt-4',
        temperature: 0.7,
        maxTokens: 4096,
        apiKey: ''
      }
    });

    // Register Anthropic provider
    this.registerProvider({
      id: 'anthropic',
      name: 'Anthropic',
      capabilities: ['chat', 'inference'],
      defaultSettings: {
        model: 'claude-3-sonnet',
        temperature: 0.7,
        maxTokens: 4096,
        apiKey: '',
        email: 'anthropic@ai.local'
      }
    });

    // Register HuggingFace provider
    this.registerProvider({
      id: 'huggingface',
      name: 'HuggingFace',
      capabilities: ['chat', 'inference'],
      defaultSettings: {
        model: 'default',
        temperature: 0.7,
        maxTokens: 4096,
        apiKey: '',
        endpoint: ''
      }
    });
  }
} 
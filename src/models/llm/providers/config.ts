import type { LLMSettings } from '../../../types/llm';
import type { LLMCapability } from '../../../types/llm';
import { Recipe } from '@refinio/one.core/lib/recipes.js';
import { LLMSettingsRecipe } from '../../../types/llm';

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
 * Provider Registry
 * Manages LLM provider configurations and capabilities
 * Single source of truth for provider ordering and default settings
 */
export class ProviderRegistry {
  private static instance: ProviderRegistry | null = null;

  /**
   * Ordered list of provider types
   * This defines the display order in the UI
   */
  public static readonly PROVIDER_ORDER: readonly LLMSettings['type'][] = [
    'anthropic',
    'openai',
    'huggingface',
    'cloud',
    'local'
  ] as const;

  private readonly defaultSettings: Record<LLMSettings['type'], LLMSettings> = {
    anthropic: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'claude-3-sonnet-20240229',
      type: 'anthropic',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      model: 'claude-3-sonnet-20240229',
      capabilities: ['chat', 'completion', 'summary'],
      lastUpdated: Date.now()
    },
    openai: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'gpt-4-turbo-preview',
      type: 'openai',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      model: 'gpt-4-turbo-preview',
      capabilities: ['chat', 'completion', 'summary'],
      lastUpdated: Date.now()
    },
    huggingface: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'mistral-7b-instruct',
      type: 'huggingface',
      enabled: false,
      temperature: 0.7,
      maxTokens: 2048,
      model: 'mistral-7b-instruct',
      capabilities: ['chat', 'completion'],
      lastUpdated: Date.now()
    },
    cloud: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'cloud-default',
      type: 'cloud',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      model: 'cloud-default',
      capabilities: ['chat', 'completion'],
      lastUpdated: Date.now()
    },
    local: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'local-default',
      type: 'local',
      enabled: false,
      temperature: 0.7,
      maxTokens: 2048,
      model: 'local-default',
      capabilities: ['chat', 'completion'],
      lastUpdated: Date.now(),
      threads: 4,
      batchSize: 512
    }
  };

  private constructor() {
    // Private constructor to enforce singleton
  }

  /**
   * Get singleton instance
   */
  public static getInstance(): ProviderRegistry {
    if (!ProviderRegistry.instance) {
      console.log('[ProviderRegistry] Creating new instance');
      ProviderRegistry.instance = new ProviderRegistry();
    }
    return ProviderRegistry.instance;
  }

  /**
   * Get ordered list of provider types
   */
  public getProviderOrder(): readonly LLMSettings['type'][] {
    return ProviderRegistry.PROVIDER_ORDER;
  }

  /**
   * Get capabilities for a provider type
   */
  public getProviderCapabilities(type: LLMSettings['type']): LLMCapability[] {
    switch (type) {
      case 'anthropic':
      case 'openai':
        return ['chat', 'inference', 'tool_calling', 'code'];
      case 'huggingface':
      case 'cloud':
      case 'local':
        return ['chat', 'inference'];
      default:
        return ['chat'];
    }
  }

  /**
   * Creates default configuration for a provider type
   */
  public getDefaultConfig(type: LLMSettings['type']): LLMSettings {
    const baseConfig = {
      $type$: 'LLMSettings' as const,
      $version$: 1,
      name: type,
      type,
      enabled: false,  // All providers start disabled by default
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      capabilities: this.getProviderCapabilities(type)
    };

    // Since providers start disabled, we provide minimal default settings
    // that won't trigger validation errors. Full settings are only required
    // when the provider is enabled.
    switch (type) {
      case 'anthropic':
        return {
          ...baseConfig,
          modelName: 'claude-3-sonnet-20240229',
          model: 'claude-3-sonnet-20240229',
          apiKey: '',  // Empty string won't trigger validation when disabled
          email: ''
        };
      case 'openai':
        return {
          ...baseConfig,
          modelName: 'gpt-4-turbo-preview',
          model: 'gpt-4-turbo-preview',
          apiKey: '',
          organization: ''
        };
      case 'huggingface':
        return {
          ...baseConfig,
          modelName: 'mistral-7b-instruct',
          model: 'mistral-7b-instruct',
          apiKey: '',
          endpoint: ''
        };
      case 'cloud':
        return {
          ...baseConfig,
          modelName: 'cloud-default',
          model: 'cloud-default',
          apiKey: '',
          endpoint: ''
        };
      case 'local':
        return {
          ...baseConfig,
          modelName: 'local-default',
          model: 'local-default',
          backend: 'llama',
          modelPath: '',
          threads: 4,
          batchSize: 512
        };
      default:
        throw new Error(`Unknown provider type: ${type}`);
    }
  }

  /**
   * Get ordered list of default settings for all providers
   */
  public getOrderedDefaultSettings(): LLMSettings[] {
    return ProviderRegistry.PROVIDER_ORDER.map(type => this.getDefaultConfig(type));
  }

  /**
   * Sort providers according to the defined order
   */
  public sortProviders(providers: LLMSettings[]): LLMSettings[] {
    const orderMap = new Map(ProviderRegistry.PROVIDER_ORDER.map((type, index) => [type, index]));
    return [...providers].sort((a, b) => {
      const orderA = orderMap.get(a.type) ?? Number.MAX_SAFE_INTEGER;
      const orderB = orderMap.get(b.type) ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    });
  }
}

export default ProviderRegistry; 
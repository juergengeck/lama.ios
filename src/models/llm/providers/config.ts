import type { LLMSettings } from '../../../recipes/llm';
import type { LLMCapability } from '../../../recipes/llm';
import { Recipe } from '@refinio/one.core/lib/recipes.js';
import { LLMSettingsRecipe } from '../../../recipes/llm';

/**
 * Provider configuration interface
 */
export interface ProviderConfig {
  type: 'local' | 'cloud' | 'anthropic' | 'openai';
  llmName: string;
  temperature: number;
  maxTokens: number;
  capabilities: LLMCapability[];
  enabled: boolean;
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
    'cloud',
    'local'
  ] as const;

  private readonly defaultSettings: Record<LLMSettings['type'], LLMSettings> = {
    anthropic: {
      $type$: 'LLMSettings',
      type: 'anthropic',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'opus-20240229',
      capabilities: ['chat', 'completion', 'tool_calling', 'code'],
      lastUpdated: Date.now(),
      email: '',
      apiKeyOwner: '',
      organization: '',
      endpoint: '',
      modelPath: ''
    },
    openai: {
      $type$: 'LLMSettings',
      type: 'openai',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'gpt-4-turbo',
      capabilities: ['chat', 'completion', 'tool_calling'],
      lastUpdated: Date.now(),
      organization: '',
      apiKeyOwner: '',
      email: '',
      endpoint: '',
      modelPath: ''
    },
    cloud: {
      $type$: 'LLMSettings',
      type: 'cloud',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'mixtral-8x7b',
      capabilities: ['chat', 'completion'],
      lastUpdated: Date.now(),
      endpoint: '',
      apiKeyOwner: '',
      email: '',
      organization: '',
      modelPath: ''
    },
    local: {
      $type$: 'LLMSettings',
      type: 'local',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'llama-2-7b-chat',
      capabilities: ['chat', 'completion'],
      lastUpdated: Date.now(),
      threads: 4,
      batchSize: 512,
      backend: 'llama',
      modelPath: '',
      apiKeyOwner: '',
      email: '',
      organization: '',
      endpoint: ''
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
        return ['chat', 'completion', 'tool_calling', 'code'];
      case 'cloud':
      case 'local':
        return ['chat', 'completion'];
      default:
        return ['chat'];
    }
  }

  /**
   * Get default configuration for a provider type
   */
  public getDefaultConfig(type: LLMSettings['type']): LLMSettings {
    const now = Date.now();
    switch (type) {
      case 'anthropic':
        return {
          $type$: 'LLMSettings',
          type: 'anthropic',
          enabled: false,
          llmName: 'opus-20240229',
          temperature: 0.7,
          maxTokens: 4096,
          capabilities: ['chat', 'completion', 'tool_calling', 'code'],
          lastUpdated: now,
          apiKeyOwner: '',
          email: '',
          organization: '',
          endpoint: '',
          modelPath: ''
        };
      case 'openai':
        return {
          $type$: 'LLMSettings',
          type: 'openai',
          enabled: false,
          temperature: 0.7,
          maxTokens: 4096,
          llmName: 'gpt-4-turbo',
          capabilities: ['chat', 'completion', 'tool_calling'],
          lastUpdated: now,
          apiKeyOwner: '',
          email: '',
          organization: '',
          endpoint: '',
          modelPath: ''
        };
      case 'cloud':
        return {
          $type$: 'LLMSettings',
          type: 'cloud',
          enabled: false,
          temperature: 0.7,
          maxTokens: 4096,
          llmName: 'mixtral-8x7b',
          capabilities: ['chat', 'completion'],
          lastUpdated: now,
          apiKeyOwner: '',
          email: '',
          organization: '',
          endpoint: '',
          modelPath: ''
        };
      case 'local':
        return {
          $type$: 'LLMSettings',
          type: 'local',
          enabled: false,
          llmName: 'llama-2-7b-chat',
          temperature: 0.7,
          maxTokens: 4096,
          capabilities: ['chat', 'completion'],
          lastUpdated: now,
          apiKeyOwner: '',
          email: '',
          organization: '',
          endpoint: '',
          modelPath: '',
          threads: 4,
          batchSize: 512,
          backend: 'llama'
        };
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
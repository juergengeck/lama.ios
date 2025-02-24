import type { LLMSettings } from '../../../recipes/llm';
import type { LLMCapability } from '../../../recipes/llm';
import { Recipe } from '@refinio/one.core/lib/recipes.js';
import { LLMSettingsRecipe } from '../../../recipes/llm';

/**
 * Base settings type for all providers
 */
type BaseProviderSettings = {
  $type$: 'LLMSettings';
  type: LLMSettings['type'];
  enabled: boolean;
  llmName: string;
  temperature: number;
  maxTokens: number;
  lastUpdated: number;
  apiKeyOwner: string;
  hasApiKey: boolean;
  capabilities: LLMCapability[];
};

/**
 * Provider configuration interface
 */
export interface ProviderConfig {
  type: 'local' | 'huggingface' | 'anthropic' | 'openai';
  llmName: string;
  temperature: number;
  maxTokens: number;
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
    'huggingface',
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
      lastUpdated: Date.now(),
      apiKeyOwner: '',
      organization: '',
      endpoint: '',
      modelPath: '',
      hasApiKey: false,
      capabilities: ['chat', 'completion', 'tool_calling', 'code']
    },
    openai: {
      $type$: 'LLMSettings',
      type: 'openai',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'gpt-4-turbo',
      lastUpdated: Date.now(),
      organization: '',
      apiKeyOwner: '',
      endpoint: '',
      modelPath: '',
      hasApiKey: false,
      capabilities: ['chat', 'completion', 'tool_calling', 'code']
    },
    huggingface: {
      $type$: 'LLMSettings',
      type: 'huggingface',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'mistralai/Mixtral-8x7B-Instruct-v0.1',
      lastUpdated: Date.now(),
      endpoint: '',
      apiKeyOwner: '',
      organization: '',
      modelPath: '',
      hasApiKey: false,
      capabilities: ['chat', 'completion']
    },
    local: {
      $type$: 'LLMSettings',
      type: 'local',
      enabled: false,
      temperature: 0.7,
      maxTokens: 4096,
      llmName: 'llama-2-7b-chat',
      lastUpdated: Date.now(),
      threads: 4,
      batchSize: 512,
      backend: 'llama',
      modelPath: '',
      apiKeyOwner: '',
      organization: '',
      endpoint: '',
      hasApiKey: false,
      capabilities: ['chat', 'completion']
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
   * Note: This is used for LLM objects, not LLMSettings
   */
  public getProviderCapabilities(type: LLMSettings['type']): LLMCapability[] {
    switch (type) {
      case 'anthropic':
      case 'openai':
        return ['chat', 'completion', 'tool_calling', 'code'];
      case 'huggingface':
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
    const baseSettings: BaseProviderSettings = {
      $type$: 'LLMSettings',
      type,
      enabled: false,
      llmName: '',
      temperature: 0.7,
      maxTokens: 4096,
      lastUpdated: now,
      apiKeyOwner: '',
      hasApiKey: false,
      capabilities: this.getProviderCapabilities(type)
    };

    switch (type) {
      case 'anthropic':
        return {
          ...baseSettings,
          llmName: 'opus-20240229',
          organization: ''
        };
      case 'openai':
        return {
          ...baseSettings,
          llmName: 'gpt-4-turbo',
          organization: ''
        };
      case 'huggingface':
        return {
          ...baseSettings,
          llmName: 'mistralai/Mixtral-8x7B-Instruct-v0.1',
          endpoint: ''
        };
      case 'local':
        return {
          ...baseSettings,
          llmName: 'llama-2-7b-chat',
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
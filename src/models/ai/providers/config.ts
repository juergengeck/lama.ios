import type { LLMSettings } from '@src/recipes/llm-types';
import type { LLMCapability } from '@src/types/llm';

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
  private static instance: ProviderRegistry;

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

  private static readonly defaultSettings: Record<LLMSettings['type'], LLMSettings> = {
    anthropic: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'anthropic',
      type: 'anthropic',
      enabled: false,
      capabilities: ['chat', 'inference', 'tool_calling', 'code'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 4096,
      model: 'claude-3-opus-20240229',
      apiKey: '',
      email: ''
    },
    openai: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'openai',
      type: 'openai',
      enabled: false,
      capabilities: ['chat', 'inference', 'tool_calling', 'code'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      model: 'gpt-4',
      apiKey: '',
      organization: ''
    },
    huggingface: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'huggingface',
      type: 'huggingface',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      model: 'mistral-7b',
      apiKey: '',
      endpoint: 'https://api-inference.huggingface.co/models/'
    },
    cloud: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'cloud',
      type: 'cloud',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      model: 'cloud-default',
      apiKey: '',
      endpoint: ''
    },
    local: {
      $type$: 'LLMSettings',
      $version$: 1,
      name: 'local',
      type: 'local',
      enabled: false,
      capabilities: ['chat', 'inference'],
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 2048,
      model: 'local-default',
      modelPath: '',
      modelName: '',
      threads: 4,
      batchSize: 512
    }
  };

  private constructor() {}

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
   * Create default settings for a provider type
   */
  public createDefaultSettings(type: LLMSettings['type']): LLMSettings {
    console.log('[ProviderRegistry] Creating default settings for:', type);
    const settings = { ...ProviderRegistry.defaultSettings[type] };
    console.log('[ProviderRegistry] Created settings:', settings);
    return settings;
  }

  /**
   * Get all default provider settings in display order
   */
  public getOrderedDefaultSettings(): LLMSettings[] {
    return ProviderRegistry.PROVIDER_ORDER.map(type => this.createDefaultSettings(type));
  }

  /**
   * Sort providers according to defined order
   */
  public sortProviders<T extends { type: LLMSettings['type'] }>(providers: T[]): T[] {
    console.log('[ProviderRegistry] Sorting providers:', providers.map(p => p.type));
    const sorted = [...providers].sort((a, b) => 
      ProviderRegistry.PROVIDER_ORDER.indexOf(a.type) - 
      ProviderRegistry.PROVIDER_ORDER.indexOf(b.type)
    );
    console.log('[ProviderRegistry] Sorted order:', sorted.map(p => p.type));
    return sorted;
  }

  /**
   * Get capabilities for a provider type
   */
  public getProviderCapabilities(type: LLMSettings['type']): LLMCapability[] {
    return ProviderRegistry.defaultSettings[type].capabilities;
  }
}

export default ProviderRegistry; 
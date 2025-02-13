import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { 
  LLMProviderConfig, 
  OpenAISettings,
  AnthropicSettings,
  HuggingFaceSettings,
  CloudLLMSettings,
  LocalLLMSettings
} from '@src/recipes/llm-types';
import { LLMProviderModel } from './LLMProviderModel';
import { OpenAIProviderModel } from './providers/OpenAIProviderModel';
import { AnthropicProviderModel } from './providers/AnthropicProviderModel';
import { HuggingFaceProviderModel } from './providers/HuggingFaceProviderModel';
import type { Settings } from '@src/settings/types';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * Manages LLM provider models and their settings
 * Supports multiple instances of each provider type
 */
export class LLMSettingsModel extends Model {
  // Events
  public readonly onProviderUpdated = new OEvent<(providerId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  private providers: Map<string, LLMProviderModel> = new Map();

  constructor(
    private readonly settingsManager: SettingsManager
  ) {
    super();
  }

  /**
   * Initialize provider models from settings
   */
  public async initialize(): Promise<void> {
    try {
      // Get AI settings
      const ai = await this.settingsManager.getValue('ai');
      if (!ai?.providers) {
        console.warn('[LLMSettingsModel] No provider configurations found');
        return;
      }

      // Initialize providers from settings
      for (const [type, config] of Object.entries(ai.providers)) {
        if (!config) continue;
        
        const provider = await this.createProvider(type, config);
        if (provider) {
          this.providers.set(type, provider);
          
          // Set up event listeners
          provider.onSettingsUpdated.listen(async () => {
            // Get current settings from provider
            const settings = provider.getSettings();
            const enabled = provider.isEnabled();
            
            // Update config with latest settings
            const updatedConfig = {
              ...config,
              enabled,
              lastUpdated: Date.now(),
              settings
            };

            // Save to settings manager
            const currentAi = await this.settingsManager.getValue('ai');
            if (currentAi) {
              await this.settingsManager.setValue('ai', {
                ...currentAi,
                providers: {
                  ...currentAi.providers,
                  [type]: updatedConfig
                }
              });
            }

            this.onProviderUpdated.emit(type);
          });

          provider.onError.listen((err) => {
            this.onError.emit(err);
          });

          // Initialize if enabled
          if (config.enabled) {
            try {
              await provider.initialize();
            } catch (err) {
              console.error(`[LLMSettingsModel] Failed to initialize provider ${type}:`, err);
              this.onError.emit(err instanceof Error ? err : new Error(`Failed to initialize provider ${type}`));
            }
          }
        }
      }

      // Set initial state
      this.state.triggerEvent('init');

    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to initialize LLM settings');
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Get a provider model by type and name
   */
  public getProvider(type: string, name?: string): LLMProviderModel | undefined {
    if (name) {
      // Find provider by type and name
      for (const provider of this.providers.values()) {
        if (provider.getType() === type && provider.getName() === name) {
          return provider;
        }
      }
      return undefined;
    }
    // Return first provider of type if no name specified
    return Array.from(this.providers.values()).find(p => p.getType() === type);
  }

  /**
   * Get all provider models of a specific type
   */
  public getProvidersByType(type: string): LLMProviderModel[] {
    return Array.from(this.providers.values()).filter(p => p.getType() === type);
  }

  /**
   * Get all provider models
   */
  public getProviders(): Map<string, LLMProviderModel> {
    return new Map(this.providers);
  }

  /**
   * Create a provider model from config
   */
  private async createProvider(
    type: string, 
    config: LLMProviderConfig
  ): Promise<LLMProviderModel | undefined> {
    try {
      switch (type) {
        case 'openai':
          if (config.type !== 'openai') return undefined;
          return new OpenAIProviderModel(
            config.name,
            config.modelName,
            config.settings as OpenAISettings,
            config.enabled
          );
        case 'anthropic':
          if (config.type !== 'anthropic') return undefined;
          return new AnthropicProviderModel(
            config.name,
            config.modelName,
            config.settings as AnthropicSettings,
            config.enabled
          );
        case 'huggingface':
          if (config.type !== 'huggingface') return undefined;
          return new HuggingFaceProviderModel(
            config.name,
            config.modelName,
            config.settings as HuggingFaceSettings,
            config.enabled
          );
        // Add other provider types here
        default:
          console.warn(`[LLMSettingsModel] Unknown provider type: ${type}`);
          return undefined;
      }
    } catch (error) {
      console.error(`[LLMSettingsModel] Failed to create provider ${type}:`, error);
      return undefined;
    }
  }

  /**
   * Enable/disable a provider
   */
  public async enableProvider(type: LLMProviderConfig['type'], enabled: boolean): Promise<void> {
    const provider = this.getProvider(type);
    if (!provider) {
      throw new Error(`Provider ${type} not found`);
    }

    try {
      if (enabled) {
        await provider.initialize();
      } else {
        await provider.shutdown();
      }

      // Update settings after state change
      const settings = provider.getSettings();
      const currentAi = await this.settingsManager.getValue('ai');
      if (currentAi) {
        const updatedConfig = {
          ...currentAi.providers[type],
          enabled,
          lastUpdated: Date.now(),
          settings
        };

        await this.settingsManager.setValue('ai', {
          ...currentAi,
          providers: {
            ...currentAi.providers,
            [type]: updatedConfig
          }
        });
      }

      this.onProviderUpdated.emit(type);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to ${enabled ? 'enable' : 'disable'} provider ${type}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Clean up resources
   */
  public async shutdown(): Promise<void> {
    try {
      // Shutdown all providers
      for (const provider of this.providers.values()) {
        await provider.shutdown();
      }
      this.providers.clear();

      // Set final state
      this.state.triggerEvent('shutdown');

    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to shutdown LLM settings');
      this.onError.emit(err);
      throw err;
    }
  }
} 
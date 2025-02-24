import { LLMProviderModel } from './LLMProviderModel';
import type { LLMCapability } from '@src/recipes/llm';
import type { LLMSettings } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * OpenAI provider implementation
 * Handles GPT models and API integration
 */
export class OpenAIProviderModel extends LLMProviderModel {
  protected readonly type: LLMSettings['type'] = 'openai';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling', 'code'];

  constructor(config: LLMSettings, settingsManager: SettingsManager) {
    if (config.type !== 'openai') {
      throw new Error('Invalid provider type for OpenAI provider');
    }
    super(config, settingsManager);
  }

  public async validateConfig(config?: LLMSettings): Promise<boolean> {
    const settingsToValidate = config || this.config;
    
    // First check base validation (includes enabled check)
    if (!this.validateBaseConfig(settingsToValidate)) {
      return true; // Pass validation if disabled
    }

    // Only validate required fields if enabled
    if (settingsToValidate.enabled) {
      try {
        // Get API key from secure settings
        const security = await this.settingsManager?.getValue('security');
        const storedApiKey = security?.apiKeys?.openai?.key;

        if (!storedApiKey) {
          this.onError.emit(new Error('API key is required'));
          return false;
        }
        if (!settingsToValidate.llmName) {
          this.onError.emit(new Error('Model name is required'));
          return false;
        }
      } catch (error) {
        console.error('[OpenAIProvider] Error accessing settings:', error);
        this.onError.emit(new Error('Failed to validate configuration'));
        return false;
      }
    }
    
    return true;
  }

  protected async doInitialize(): Promise<void> {
    try {
      console.log(`[OpenAIProvider] Starting initialization`, {
        model: this.config.llmName,
        enabled: this.config.enabled
      });
      
      if (this.config.enabled) {
        // Validate configuration before proceeding
        if (!await this.validateConfig()) {
          throw new Error('Invalid configuration');
        }
        
        // Initialize OpenAI-specific resources here
        console.log('[OpenAIProvider] Successfully initialized');
      } else {
        console.log('[OpenAIProvider] Provider is disabled, skipping initialization');
      }
    } catch (error) {
      console.error('[OpenAIProvider] Initialization failed:', error);
      throw error;
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any OpenAI-specific resources
    console.log('[OpenAIProvider] Shutting down');
  }

  /**
   * Store API key in secure settings
   * @param apiKey API key to store
   */
  public async storeApiKey(apiKey: string): Promise<void> {
    if (!this.settingsManager) {
      throw new Error('Settings manager not available');
    }

    try {
      // Use centralized API key storage
      await this.settingsManager.storeProviderApiKey(this.type, apiKey, this.config.apiKeyOwner || '');

      // Update local config to reflect new state
      this.config = {
        ...this.config,
        lastUpdated: Date.now()
      };

      this.onSettingsUpdated.emit();
    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to store API key');
      this.onError.emit(err);
      throw err;
    }
  }
} 
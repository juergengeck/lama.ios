import { LLMProviderModel } from './LLMProviderModel';
import type { LLMCapability } from '@src/recipes/llm';
import type { LLMSettings } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * OpenAI provider implementation
 * Handles GPT models and API integration
 */
export class OpenAIProviderModel extends LLMProviderModel {
  protected readonly type = 'openai';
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
        const storedApiKey = security?.apiKeys?.openai;

        // Use stored API key if available
        const effectiveApiKey = settingsToValidate.apiKey || storedApiKey;

        if (!effectiveApiKey) {
          this.onError.emit(new Error('API key is required'));
          return false;
        }
        if (!settingsToValidate.llmName) {
          this.onError.emit(new Error('Model name is required'));
          return false;
        }

        // Store the API key if it's new
        if (settingsToValidate.apiKey && (!security?.apiKeys?.openai || security.apiKeys.openai !== settingsToValidate.apiKey)) {
          await this.settingsManager?.setValue('security', {
            ...security,
            apiKeys: {
              ...security?.apiKeys,
              openai: settingsToValidate.apiKey
            },
            version: 1
          });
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
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey
      });
      
      if (this.config.enabled) {
        // Get API key from secure settings
        const security = await this.settingsManager?.getValue('security');
        const storedApiKey = security?.apiKeys?.openai;

        // Use stored API key if available
        if (storedApiKey && !this.config.apiKey) {
          this.config = {
            ...this.config,
            apiKey: storedApiKey
          };
        }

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
      // Get current security settings
      const security = await this.settingsManager.getValue('security') || {
        apiKeys: {},
        version: 1
      };

      // Update OpenAI API key
      await this.settingsManager.setValue('security', {
        ...security,
        apiKeys: {
          ...security.apiKeys,
          openai: apiKey
        }
      });

      // Update current config
      this.config = {
        ...this.config,
        apiKey
      };

      console.log('[OpenAIProvider] API key stored successfully');
    } catch (error) {
      console.error('[OpenAIProvider] Failed to store API key:', error);
      throw error;
    }
  }
} 
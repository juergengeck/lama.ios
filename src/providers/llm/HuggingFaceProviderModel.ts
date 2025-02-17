import { LLMProviderModel } from './LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { LLMSettings } from '@src/types/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * HuggingFace provider implementation
 * Handles HuggingFace models and API integration
 */
export class HuggingFaceProviderModel extends LLMProviderModel {
  protected readonly type = 'huggingface';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference'];

  constructor(config: LLMSettings, settingsManager: SettingsManager) {
    if (config.type !== 'huggingface') {
      throw new Error('Invalid provider type for HuggingFace provider');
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
        const storedApiKey = security?.apiKeys?.huggingface;

        // Use stored API key if available
        const effectiveApiKey = settingsToValidate.apiKey || storedApiKey;

        if (!effectiveApiKey) {
          this.onError.emit(new Error('API key is required'));
          return false;
        }
        if (!settingsToValidate.modelName) {
          this.onError.emit(new Error('Model name is required'));
          return false;
        }

        // Store the API key if it's new
        if (settingsToValidate.apiKey && (!security?.apiKeys?.huggingface || security.apiKeys.huggingface !== settingsToValidate.apiKey)) {
          await this.settingsManager?.setValue('security', {
            ...security,
            apiKeys: {
              ...security?.apiKeys,
              huggingface: settingsToValidate.apiKey
            },
            version: 1
          });
        }
      } catch (error) {
        console.error('[HuggingFaceProvider] Error accessing settings:', error);
        this.onError.emit(new Error('Failed to validate configuration'));
        return false;
      }
    }
    
    return true;
  }

  protected async doInitialize(): Promise<void> {
    try {
      console.log(`[HuggingFaceProvider] Starting initialization`, {
        model: this.config.modelName,
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey
      });
      
      if (this.config.enabled) {
        // Get API key from secure settings
        const security = await this.settingsManager?.getValue('security');
        const storedApiKey = security?.apiKeys?.huggingface;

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
        
        // Initialize HuggingFace-specific resources here
        console.log('[HuggingFaceProvider] Successfully initialized');
      } else {
        console.log('[HuggingFaceProvider] Provider is disabled, skipping initialization');
      }
    } catch (error) {
      console.error('[HuggingFaceProvider] Initialization failed:', error);
      throw error;
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any HuggingFace-specific resources
    console.log('[HuggingFaceProvider] Shutting down');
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

      // Update HuggingFace API key
      await this.settingsManager.setValue('security', {
        ...security,
        apiKeys: {
          ...security.apiKeys,
          huggingface: apiKey
        }
      });

      // Update current config
      this.config = {
        ...this.config,
        apiKey
      };

      console.log('[HuggingFaceProvider] API key stored successfully');
    } catch (error) {
      console.error('[HuggingFaceProvider] Failed to store API key:', error);
      throw error;
    }
  }
} 
import { LLMProviderModel } from './LLMProviderModel';
import type { LLMCapability } from '@src/recipes/llm';
import type { LLMSettings } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * Cloud provider implementation
 * Handles cloud-based models and API integration
 */
export class CloudProviderModel extends LLMProviderModel {
  protected readonly type = 'cloud';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference'];

  constructor(config: LLMSettings, settingsManager: SettingsManager) {
    if (config.type !== 'cloud') {
      throw new Error('Invalid provider type for Cloud provider');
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
        const storedApiKey = security?.apiKeys?.cloud;

        // Use stored API key if available
        const effectiveApiKey = settingsToValidate.apiKey || storedApiKey;

        if (!effectiveApiKey) {
          this.onError.emit(new Error('API key is required'));
          return false;
        }
        if (!settingsToValidate.endpoint) {
          this.onError.emit(new Error('Endpoint URL is required'));
          return false;
        }
        if (!settingsToValidate.llmName) {
          this.onError.emit(new Error('Model name is required'));
          return false;
        }

        // Store the API key if it's new
        if (settingsToValidate.apiKey && (!security?.apiKeys?.cloud || security.apiKeys.cloud !== settingsToValidate.apiKey)) {
          await this.settingsManager?.setValue('security', {
            ...security,
            apiKeys: {
              ...security?.apiKeys,
              cloud: settingsToValidate.apiKey
            },
            version: 1
          });
        }

        // Validate endpoint URL
        try {
          new URL(settingsToValidate.endpoint);
        } catch (error) {
          this.onError.emit(new Error('Invalid endpoint URL'));
          return false;
        }
      } catch (error) {
        console.error('[CloudProvider] Error accessing settings:', error);
        this.onError.emit(new Error('Failed to validate configuration'));
        return false;
      }
    }
    
    return true;
  }

  protected async doInitialize(): Promise<void> {
    try {
      console.log(`[CloudProvider] Starting initialization`, {
        model: this.config.llmName,
        enabled: this.config.enabled,
        hasApiKey: !!this.config.apiKey
      });
      
      if (this.config.enabled) {
        // Get API key from secure settings
        const security = await this.settingsManager?.getValue('security');
        const storedApiKey = security?.apiKeys?.cloud;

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
        
        // Initialize cloud-specific resources here
        console.log('[CloudProvider] Successfully initialized');
      } else {
        console.log('[CloudProvider] Provider is disabled, skipping initialization');
      }
    } catch (error) {
      console.error('[CloudProvider] Initialization failed:', error);
      throw error;
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any cloud-specific resources
    console.log('[CloudProvider] Shutting down');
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

      // Update Cloud API key
      await this.settingsManager.setValue('security', {
        ...security,
        apiKeys: {
          ...security.apiKeys,
          cloud: apiKey
        }
      });

      // Update current config
      this.config = {
        ...this.config,
        apiKey
      };

      console.log('[CloudProvider] API key stored successfully');
    } catch (error) {
      console.error('[CloudProvider] Failed to store API key:', error);
      throw error;
    }
  }
} 
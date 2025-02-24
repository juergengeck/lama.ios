import { LLMProviderModel } from '@src/providers/llm/LLMProviderModel';
import type { LLMCapability, LLMSettings } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

/**
 * HuggingFace provider implementation
 * Handles HuggingFace models and API integration
 */
export class HuggingFaceProviderModel extends LLMProviderModel {
  protected readonly type = 'huggingface' as const;
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference'];
  protected config: LLMSettings;

  constructor(config: LLMSettings, settingsManager: SettingsManager) {
    if (config.type !== 'huggingface') {
      throw new Error('Invalid provider type for HuggingFace provider');
    }
    super(config, settingsManager);
    this.config = config;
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
        const apiKey = await this.getStoredApiKey();
        if (!apiKey) {
          this.onError.emit(new Error('API key is required'));
          return false;
        }

        if (!settingsToValidate.llmName) {
          this.onError.emit(new Error('Model name is required'));
          return false;
        }

        // If endpoint is provided, validate URL
        if (settingsToValidate.endpoint) {
          try {
            new URL(settingsToValidate.endpoint);
          } catch (error) {
            this.onError.emit(new Error('Invalid endpoint URL'));
            return false;
          }
        }
      } catch (error) {
        console.error('[HuggingFaceProvider] Error validating config:', error);
        this.onError.emit(error instanceof Error ? error : new Error('Failed to validate configuration'));
        return false;
      }
    }
    
    return true;
  }

  protected async doInitialize(): Promise<void> {
    try {
      console.log(`[HuggingFaceProvider] Starting initialization`, {
        model: this.config.llmName,
        enabled: this.config.enabled
      });
      
      if (this.config.enabled) {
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
} 
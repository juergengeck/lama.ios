import { LLMProviderModel } from '../LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { LLMSettings } from '@src/recipes/llm-types';

/**
 * HuggingFace provider implementation
 * Handles HuggingFace models and API integration
 */
export class HuggingFaceProviderModel extends LLMProviderModel {
  protected readonly type = 'huggingface';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference'];

  constructor(
    name: string,
    modelName: string,
    private settings: LLMSettings
  ) {
    super(name, modelName);
  }

  public getSettings(): LLMSettings {
    return { ...this.settings };
  }

  public async updateSettings(settings: Partial<LLMSettings>): Promise<void> {
    this.settings = {
      ...this.settings,
      ...settings
    };
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }

  public async validateSettings(): Promise<boolean> {
    if (!this.settings.apiKey) {
      this.onError.emit(new Error('API key is required'));
      return false;
    }
    if (!this.settings.endpoint) {
      this.onError.emit(new Error('Endpoint URL is required'));
      return false;
    }
    if (!this.settings.model) {
      this.onError.emit(new Error('Model name is required'));
      return false;
    }
    return true;
  }

  protected async doInitialize(): Promise<void> {
    // Initialize HuggingFace-specific resources
    console.log(`[HuggingFaceProvider] Initializing with model ${this.settings.model}`);
    
    // Validate model name
    if (!this.settings.model.includes('/')) {
      throw new Error('Invalid model name. Must be in format "owner/model"');
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any HuggingFace-specific resources
    console.log('[HuggingFaceProvider] Shutting down');
  }
} 
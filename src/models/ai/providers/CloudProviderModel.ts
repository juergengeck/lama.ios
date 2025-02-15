import { LLMProviderModel } from '../LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { LLMSettings } from '@src/recipes/llm-types';

/**
 * Cloud provider implementation
 * Handles cloud-based LLM models
 */
export class CloudProviderModel extends LLMProviderModel {
  protected readonly type = 'cloud';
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
    // Initialize cloud-specific resources
    console.log(`[CloudProvider] Initializing with model ${this.settings.model}`);
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any cloud-specific resources
    console.log('[CloudProvider] Shutting down');
  }
} 
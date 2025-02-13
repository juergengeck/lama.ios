import { LLMProviderModel } from '../LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { HuggingFaceSettings } from '@src/recipes/llm-types';

/**
 * HuggingFace provider implementation
 * Handles HuggingFace inference endpoints and models
 */
export class HuggingFaceProviderModel extends LLMProviderModel {
  protected readonly type = 'huggingface';
  protected readonly capabilities: LLMCapability[] = ['inference'];

  constructor(
    name: string,
    modelName: string,
    private settings: HuggingFaceSettings,
    enabled: boolean = false
  ) {
    super(name, modelName, enabled);
  }

  public getSettings(): HuggingFaceSettings {
    return { ...this.settings };
  }

  public async updateSettings(settings: Partial<HuggingFaceSettings>): Promise<void> {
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
    if (!this.settings.model) {
      this.onError.emit(new Error('Model name is required'));
      return false;
    }
    if (!this.settings.endpoint) {
      this.onError.emit(new Error('Endpoint URL is required'));
      return false;
    }
    return true;
  }

  protected async doInitialize(): Promise<void> {
    // Initialize HuggingFace-specific resources
    console.log(`[HuggingFaceProvider] Initializing with model ${this.settings.model}`);
    
    // Validate model name
    const validModels = [
      'mistralai/Mixtral-8x7B-Instruct-v0.1',
      'mistralai/Mistral-7B-Instruct-v0.2',
      'meta-llama/Llama-2-70b-chat-hf',
      'meta-llama/Llama-2-13b-chat-hf',
      'meta-llama/Llama-2-7b-chat-hf'
    ];
    
    if (!validModels.includes(this.settings.model)) {
      throw new Error(`Invalid model name. Must be one of: ${validModels.join(', ')}`);
    }

    // Validate endpoint URL
    try {
      new URL(this.settings.endpoint);
    } catch {
      throw new Error('Invalid endpoint URL');
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any HuggingFace-specific resources
    console.log('[HuggingFaceProvider] Shutting down');
  }
} 
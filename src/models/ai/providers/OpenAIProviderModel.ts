import { LLMProviderModel } from '../LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { OpenAISettings } from '@src/recipes/llm-types';

/**
 * OpenAI provider implementation
 * Handles GPT models and API integration
 */
export class OpenAIProviderModel extends LLMProviderModel {
  protected readonly type = 'openai';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling', 'code'];

  constructor(
    name: string,
    modelName: string,
    private settings: OpenAISettings,
    enabled: boolean = false
  ) {
    super(name, modelName, enabled);
  }

  public getSettings(): OpenAISettings {
    return { ...this.settings };
  }

  public async updateSettings(settings: Partial<OpenAISettings>): Promise<void> {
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
    return true;
  }

  protected async doInitialize(): Promise<void> {
    // Initialize OpenAI-specific resources
    console.log(`[OpenAIProvider] Initializing with model ${this.settings.model}`);
    
    // Validate model name
    const validModels = [
      'gpt-4-turbo-preview',
      'gpt-4',
      'gpt-4-32k',
      'gpt-3.5-turbo',
      'gpt-3.5-turbo-16k'
    ];
    
    if (!validModels.includes(this.settings.model)) {
      throw new Error(`Invalid model name. Must be one of: ${validModels.join(', ')}`);
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any OpenAI-specific resources
    console.log('[OpenAIProvider] Shutting down');
  }
} 
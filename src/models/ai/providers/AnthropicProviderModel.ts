import { LLMProviderModel } from '../LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { AnthropicSettings } from '@src/recipes/llm-types';

/**
 * Anthropic provider implementation
 * Handles Claude and other Anthropic models
 */
export class AnthropicProviderModel extends LLMProviderModel {
  protected readonly type = 'anthropic';
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling', 'code'];

  constructor(
    name: string,
    modelName: string,
    private settings: AnthropicSettings,
    enabled: boolean = false
  ) {
    super(name, modelName, enabled);
  }

  public getSettings(): AnthropicSettings {
    return { ...this.settings };
  }

  public async updateSettings(settings: Partial<AnthropicSettings>): Promise<void> {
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
    // Initialize Anthropic-specific resources
    // This could include setting up API clients, validating model availability, etc.
    console.log(`[AnthropicProvider] Initializing with model ${this.settings.model}`);
    
    // Validate model name
    const validModels = ['claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku', 'claude-2.1', 'claude-2', 'claude-instant-1.2'];
    if (!validModels.includes(this.settings.model)) {
      throw new Error(`Invalid model name. Must be one of: ${validModels.join(', ')}`);
    }
  }

  protected async doShutdown(): Promise<void> {
    // Clean up any Anthropic-specific resources
    console.log('[AnthropicProvider] Shutting down');
  }
} 
import { LLMCapability, LLMSettings } from '@src/recipes/llm';
import { BaseProviderModel } from './BaseProviderModel';

/**
 * Anthropic Claude provider implementation
 * Supports Claude 3 models with enhanced capabilities
 */
export class AnthropicProviderModel extends BaseProviderModel {
  protected readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling', 'code'];

  constructor(settings: LLMSettings) {
    if (settings.type !== 'anthropic') {
      throw new Error('Invalid settings type for Anthropic provider');
    }
    super(settings);
  }

  /**
   * Initialize provider with settings
   */
  public async initialize(): Promise<void> {
    // Validate API key and model availability
    if (!this.settings.apiKey) {
      throw new Error('Anthropic API key not configured');
    }
  }

  /**
   * Clean up provider resources
   */
  public async shutdown(): Promise<void> {
    // No cleanup needed for Anthropic provider
  }
} 
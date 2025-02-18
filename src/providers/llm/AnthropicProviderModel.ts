import { LLMProviderModel } from './LLMProviderModel';
import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

export type AnthropicModel = 
    | 'opus-20240229'
    | 'sonnet-20240229'
    | 'haiku-20240307'
    | '2.1'
    | '2.0'
    | 'instant-1.2';

export const ANTHROPIC_MODELS: readonly AnthropicModel[] = [
    'opus-20240229',
    'sonnet-20240229',
    'haiku-20240307',
    '2.1',
    '2.0',
    'instant-1.2'
] as const;

/**
 * Anthropic Provider Model
 * Handles Claude API integration
 */
export class AnthropicProviderModel extends LLMProviderModel {
    protected readonly type = 'anthropic' as const;
    protected readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling'];
    protected readonly validModels: readonly AnthropicModel[] = ANTHROPIC_MODELS;

    constructor(config: LLMSettings, settingsManager?: SettingsManager) {
        super(config, settingsManager);
    }

    protected async doInitialize(): Promise<void> {
        if (!this.config.enabled) {
            console.log('[AnthropicProvider] Provider is disabled, skipping initialization');
            return;
        }

        if (!await this.validateConfig()) {
            throw new Error('Invalid configuration');
        }

        console.log('[AnthropicProvider] Successfully initialized');
    }

    protected async doShutdown(): Promise<void> {
        console.log('[AnthropicProvider] Shutting down');
    }

    public async validateConfig(configToValidate?: LLMSettings): Promise<boolean> {
        const config = configToValidate || this.config;
        
        if (!config.llmName || !this.validModels.includes(config.llmName as AnthropicModel)) {
            this.onError.emit(new Error(`Invalid model. Must be one of: ${this.validModels.join(', ')}`));
            return false;
        }
        return true;
    }
}
import { LLMProviderModel } from './LLMProviderModel';
import type { LLMSettings, LLMCapability, GenerateParams, GenerateResult } from '@src/types/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';

type ClaudeModel = 
    | 'claude-3-opus-20240229'
    | 'claude-3-sonnet-20240229'
    | 'claude-3-haiku-20240307'
    | 'claude-2.1'
    | 'claude-2.0'
    | 'claude-instant-1.2';

/**
 * Anthropic provider implementation
 * Handles Claude models and API integration
 */
export class AnthropicProviderModel extends LLMProviderModel {
    protected readonly type: LLMSettings['type'] = 'anthropic';
    protected readonly capabilities: LLMCapability[] = [
        'chat',
        'inference',
        'tool_calling',
        'code'
    ];

    protected readonly validModels: readonly ClaudeModel[] = [
        'claude-3-opus-20240229',
        'claude-3-sonnet-20240229',
        'claude-3-haiku-20240307',
        'claude-2.1',
        'claude-2.0',
        'claude-instant-1.2'
    ] as const;

    constructor(config: LLMSettings, settingsManager?: SettingsManager) {
        if (config.type !== 'anthropic') {
            throw new Error('Invalid provider type for Anthropic provider');
        }

        super(config, settingsManager);

        // Set default model if none specified or invalid
        if (!config.model || !this.validModels.includes(config.model as ClaudeModel)) {
            this.config.model = this.validModels[0];
        }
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

    public async validateConfig(config?: LLMSettings): Promise<boolean> {
        const configToValidate = config || this.config;
        
        // First check base validation
        if (!this.validateBaseConfig(configToValidate)) {
            return false;
        }

        // Only validate required fields if enabled
        if (!configToValidate.enabled) {
            return true;
        }

        // Check for API key in config or stored settings
        if (!configToValidate.apiKey) {
            const storedKey = await this.getStoredApiKey();
            if (!storedKey) {
                this.onError.emit(new Error('API key is required'));
                return false;
            }
            
            // Update config with stored key
            await this.updateConfig({
                apiKey: storedKey
            });
        }

        // Validate model
        if (!configToValidate.model || !this.validModels.includes(configToValidate.model as ClaudeModel)) {
            this.onError.emit(new Error(`Invalid model. Must be one of: ${this.validModels.join(', ')}`));
            return false;
        }

        return true;
    }

    public async generate(params: GenerateParams): Promise<GenerateResult> {
        if (!this.config.enabled) {
            throw new Error('Provider is not enabled');
        }

        if (!this.config.apiKey) {
            throw new Error('API key is not configured');
        }

        const startTime = Date.now();
        
        try {
            // TODO: Implement real Anthropic API call
            // For now, return mock response
            const mockResponse = {
                text: "This is a mock response from Claude. Real implementation pending.",
                tokens: 0,
                processingTime: Date.now() - startTime
            };

            // Emit error to notify that this is not implemented
            this.onError.emit(new Error('Anthropic API integration not yet implemented'));
            
            return mockResponse;
        } catch (error) {
            const err = error instanceof Error ? error : new Error('Unknown error during generation');
            this.onError.emit(err);
            throw err;
        }
    }

    public async cleanup(): Promise<void> {
        try {
            await this.doShutdown();
        } catch (error) {
            console.error('[AnthropicProvider] Cleanup failed:', error);
            throw error;
        }
    }
} 
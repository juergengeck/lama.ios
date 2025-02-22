import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { LLMCapability } from '@src/recipes/llm';
import type { LLMSettings } from '@src/recipes/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';

export type LLMProviderState = 'idle' | 'initializing' | 'ready' | 'error' | 'shutting_down';

/**
 * Base model for all LLM providers
 * Handles common functionality and state management
 */
export abstract class LLMProviderModel extends Model {
    // Events
    public readonly onSettingsUpdated = new OEvent<() => void>();
    public readonly onStateChange = new OEvent<(state: LLMProviderState) => void>();
    public readonly onError = new OEvent<(error: Error) => void>();

    // Provider properties
    protected abstract readonly type: LLMSettings['type'];
    protected abstract readonly capabilities: LLMCapability[];
    protected config: LLMSettings;
    protected readonly settingsManager?: SettingsManager;
    
    // Abstract methods that providers must implement
    protected abstract doInitialize(): Promise<void>;
    protected abstract doShutdown(): Promise<void>;
    public abstract validateConfig(config?: LLMSettings): Promise<boolean>;

    // State management
    protected currentState: LLMProviderState = 'idle';
    protected lastError?: Error;

    constructor(config: LLMSettings, settingsManager?: SettingsManager) {
        super();
        this.config = config;
        this.settingsManager = settingsManager;
    }

    // Common settings methods
    public getConfig(): LLMSettings {
        return this.config;
    }

    public async updateConfig(config: Partial<LLMSettings>): Promise<void> {
        console.log('[LLMProviderModel] updateConfig:', {
            type: this.type,
            currentConfig: this.config,
            update: config
        });
        this.config = {
            ...this.config,
            ...config
        };
        const isValid = await this.validateConfig();
        console.log('[LLMProviderModel] Config validation result:', {
            type: this.type,
            isValid
        });
        if (!isValid) {
            throw new Error('Invalid provider configuration');
        }
    }

    public async initialize(): Promise<void> {
        try {
            await this.doInitialize();
        } catch (error) {
            this.onError.emit(error instanceof Error ? error : new Error('Failed to initialize provider'));
            throw error;
        }
    }

    public async shutdown(): Promise<void> {
        try {
            await this.doShutdown();
        } catch (error) {
            this.onError.emit(error instanceof Error ? error : new Error('Failed to shutdown provider'));
            throw error;
        }
    }

    protected setState(state: LLMProviderState, error?: Error): void {
        this.currentState = state;
        this.lastError = error;
        this.onStateChange.emit(state);
        if (error) {
            this.onError.emit(error);
        }
    }

    // Getters
    public getName(): string {
        return this.config.llmName;
    }

    public getModelName(): string {
        return this.config.llmName;
    }

    public getType(): LLMSettings['type'] {
        return this.type;
    }

    public getCapabilities(): LLMCapability[] {
        return [...this.capabilities];
    }

    public isEnabled(): boolean {
        return this.config.enabled;
    }

    public getState(): { status: LLMProviderState; error?: Error } {
        return {
            status: this.currentState,
            error: this.lastError
        };
    }

    // Common settings methods
    public async setEnabled(enabled: boolean): Promise<void> {
        console.log('[LLMProviderModel] setEnabled:', {
            type: this.type,
            enabled,
            currentConfig: this.config
        });
        await this.updateConfig({ enabled });
    }

    public async setTemperature(temperature: number): Promise<void> {
        await this.updateConfig({ temperature });
    }

    public async setMaxTokens(maxTokens: number): Promise<void> {
        await this.updateConfig({ maxTokens });
    }

    /**
     * Base validation that all providers must pass
     * @param config Config to validate
     * @returns True if basic validation passes
     */
    protected validateBaseConfig(config: LLMSettings): boolean {
        console.log(`[${this.type}Provider] validateBaseConfig:`, {
            config: this.redactConfig(config),
            enabled: config.enabled,
            llmName: config.llmName,
            type: config.type
        });

        // Skip full validation if provider is disabled
        if (!config.enabled) {
            console.log(`[${this.type}Provider] Provider is disabled, skipping detailed validation`);
            return true;
        }

        // Validate required base fields
        if (!config.type || !config.llmName) {
            console.error(`[${this.type}Provider] Missing required fields:`, {
                hasType: !!config.type,
                hasLLMName: !!config.llmName
            });
            return false;
        }

        return true;
    }

    protected redactConfig(config: Partial<LLMSettings>): Partial<LLMSettings> {
        return {
            ...config,
            email: config.email ? '[REDACTED]' : undefined,
            apiKeyOwner: config.apiKeyOwner ? '[REDACTED]' : undefined
        };
    }

    /**
     * Get stored API key from LLM settings
     */
    protected async getStoredApiKey(): Promise<string | null> {
        if (!this.settingsManager) {
            return null;
        }

        try {
            const llmSettings = await this.settingsManager.getValue('llm');
            return llmSettings?.apiKeys?.[this.type] || null;
        } catch (error) {
            console.error(`[${this.type}Provider] Failed to get stored API key:`, error);
            return null;
        }
    }

    /**
     * Store API key securely in LLM settings
     */
    public async storeApiKey(apiKey: string): Promise<void> {
        if (!this.settingsManager) {
            throw new Error('Settings manager not available');
        }

        try {
            // Get current LLM settings
            const llmSettings = await this.settingsManager.getValue('llm') || {
                $type$: 'Settings.llm',
                providers: {},
                apiKeys: {},
                summaryConfig: { enabled: false, maxLength: 500 }
            };
            
            // Update API keys
            await this.settingsManager.setValue('llm', {
                ...llmSettings,
                apiKeys: {
                    ...llmSettings.apiKeys,
                    [this.type]: apiKey
                }
            });
            
            // Update config timestamp only
            await this.updateConfig({
                lastUpdated: Date.now()
            });
            
            this.onSettingsUpdated.emit();
        } catch (error) {
            const err = error instanceof Error ? error : new Error('Failed to store API key');
            this.onError.emit(err);
            throw err;
        }
    }
} 
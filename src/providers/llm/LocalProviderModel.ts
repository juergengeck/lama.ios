import { LLMProviderModel } from './LLMProviderModel';
import type { LLMCapability } from '@src/types/llm';
import type { LLMSettings } from '@src/types/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { LamaOneModel } from '../LamaOneModel';

/**
 * Local provider implementation
 * Handles local models and inference
 */
export class LocalProviderModel extends LLMProviderModel {
    protected readonly type = 'local';
    protected readonly capabilities: LLMCapability[] = ['chat', 'inference'];

    // Additional events for local model specifics
    public readonly onModelLoading = new OEvent<(progress: number) => void>();
    public readonly onResourcesChanged = new OEvent<(usage: ResourceUsage) => void>();

    private modelLoaded = false;
    private resourceUsage: ResourceUsage = {
        memory: 0,
        threads: 0
    };

    private model?: LamaOneModel;

    constructor(config: LLMSettings, settingsManager: SettingsManager) {
        if (config.type !== 'local') {
            throw new Error('Invalid provider type for Local provider');
        }
        super(config, settingsManager);
    }

    public async validateConfig(config?: LLMSettings): Promise<boolean> {
        const settingsToValidate = config || this.config;
        
        // First check base validation (includes enabled check)
        if (!this.validateBaseConfig(settingsToValidate)) {
            return true; // Pass validation if disabled
        }

        // Only validate required fields if enabled
        if (settingsToValidate.enabled) {
            if (!settingsToValidate.modelPath) {
                this.onError.emit(new Error('Model path is required'));
                return false;
            }
            if (!settingsToValidate.modelName) {
                this.onError.emit(new Error('Model name is required'));
                return false;
            }
            if (!settingsToValidate.threads || settingsToValidate.threads < 1) {
                this.onError.emit(new Error('Invalid thread count'));
                return false;
            }
            if (!settingsToValidate.batchSize || settingsToValidate.batchSize < 1) {
                this.onError.emit(new Error('Invalid batch size'));
                return false;
            }
        }
        
        return true;
    }

    protected async doInitialize(): Promise<void> {
        try {
            console.log(`[LocalProvider] Starting initialization`, {
                model: this.config.modelName,
                enabled: this.config.enabled,
                modelPath: this.config.modelPath
            });
            
            if (this.config.enabled) {
                // Validate configuration before proceeding
                if (!await this.validateConfig()) {
                    throw new Error('Invalid configuration');
                }
                
                // Initialize local model resources here
                console.log('[LocalProvider] Successfully initialized');
            } else {
                console.log('[LocalProvider] Provider is disabled, skipping initialization');
            }
        } catch (error) {
            console.error('[LocalProvider] Initialization failed:', error);
            throw error;
        }
    }

    protected async doShutdown(): Promise<void> {
        // Clean up any local model resources
        console.log('[LocalProvider] Shutting down');
    }

    private updateResourceUsage(usage: ResourceUsage): void {
        this.resourceUsage = {
            memory: usage.memory ?? 0,
            threads: usage.threads ?? 0
        };
        this.onResourcesChanged.emit(this.resourceUsage);
    }
}

interface ResourceUsage {
    memory: number;  // Memory usage in MB
    threads: number; // Number of threads in use
} 
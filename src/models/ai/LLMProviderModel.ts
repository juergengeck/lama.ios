import { Model } from '@refinio/one.models/lib/models/Model.js';
import type { LLMCapability } from '@src/types/llm';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { BaseLLMSettings } from '@src/recipes/llm-types';

export type LLMProviderState = 'idle' | 'initializing' | 'ready' | 'error';

/**
 * Base model for all LLM providers
 * Handles common functionality and state management
 */
export abstract class LLMProviderModel extends Model {
  // Events
  public readonly onSettingsUpdated = new OEvent<() => void>();
  public readonly onStateChange = new OEvent<(state: LLMProviderState) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // Required provider properties
  protected abstract readonly type: string;
  protected abstract readonly capabilities: LLMCapability[];
  
  // State management
  protected currentState: LLMProviderState = 'idle';
  protected lastError?: Error;
  private initTimeout?: ReturnType<typeof setTimeout>;

  constructor(
    protected readonly name: string,
    protected readonly modelName: string,
    protected enabled: boolean = false,
    protected temperature: number = 0.7,
    protected maxTokens: number = 4096,
    protected lastUpdated: number = Date.now()
  ) {
    super();
  }

  // Getters
  public getName(): string {
    return this.name;
  }

  public getModelName(): string {
    return this.modelName;
  }

  public getType(): string {
    return this.type;
  }

  public getCapabilities(): LLMCapability[] {
    return [...this.capabilities];
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getState(): { status: LLMProviderState; error?: Error } {
    return {
      status: this.currentState,
      error: this.lastError
    };
  }

  // State management
  protected setState(status: LLMProviderState, error?: Error) {
    this.currentState = status;
    this.lastError = error;
    this.onStateChange.emit(status);
    
    if (error) {
      this.onError.emit(error);
    }
  }

  // Provider lifecycle with timeout
  public async initialize(timeoutMs: number = 30000): Promise<void> {
    if (this.currentState === 'initializing') {
      console.warn(`[${this.type}] Provider already initializing`);
      return;
    }

    if (this.currentState === 'ready') {
      console.warn(`[${this.type}] Provider already initialized`);
      return;
    }

    return new Promise((resolve, reject) => {
      this.initTimeout = setTimeout(() => {
        this.setState('error', new Error('Provider initialization timed out'));
        reject(new Error('Provider initialization timed out'));
      }, timeoutMs);

      this.initializeProvider()
        .then(resolve)
        .catch(reject)
        .finally(() => {
          if (this.initTimeout) {
            clearTimeout(this.initTimeout);
            this.initTimeout = undefined;
          }
        });
    });
  }

  protected async initializeProvider(): Promise<void> {
    try {
      this.setState('initializing');
      
      // Validate settings
      if (!await this.validateSettings()) {
        throw new Error('Invalid provider settings');
      }

      // Initialize provider-specific resources
      await this.doInitialize();
      
      // Update state
      this.enabled = true;
      this.setState('ready');
      
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to initialize ${this.type} provider`);
      this.setState('error', err);
      throw err;
    }
  }

  public async shutdown(): Promise<void> {
    try {
      await this.doShutdown();
      this.enabled = false;
      this.setState('idle');
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to shutdown ${this.type} provider`);
      this.setState('error', err);
      throw err;
    }
  }

  // Common settings methods
  public async setEnabled(enabled: boolean): Promise<void> {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }

  public async setTemperature(temperature: number): Promise<void> {
    if (this.temperature === temperature) return;
    this.temperature = temperature;
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }

  public async setMaxTokens(maxTokens: number): Promise<void> {
    if (this.maxTokens === maxTokens) return;
    this.maxTokens = maxTokens;
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }

  // Abstract methods that providers must implement
  protected abstract doInitialize(): Promise<void>;
  protected abstract doShutdown(): Promise<void>;
  public abstract getSettings(): BaseLLMSettings;
  public abstract updateSettings(settings: Partial<BaseLLMSettings>): Promise<void>;
  public abstract validateSettings(): Promise<boolean>;
} 
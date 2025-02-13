import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { LLMCapability } from '@src/types/llm';

/**
 * Base model for LLM providers
 * Handles provider lifecycle, settings management and capabilities
 */
export abstract class LLMProviderModel extends Model {
  // Events
  public readonly onSettingsUpdated = new OEvent<() => void>();
  public readonly onStateChange = new OEvent<(state: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // Provider properties
  protected abstract readonly type: string;
  protected abstract readonly capabilities: LLMCapability[];
  protected enabled: boolean;
  protected lastUpdated: number;

  constructor(
    protected readonly name: string,
    protected readonly modelName: string,
    enabled: boolean = false
  ) {
    super();
    this.enabled = enabled;
    this.lastUpdated = Date.now();
  }

  // Provider type and capabilities
  public getType(): string {
    return this.type;
  }

  public getCapabilities(): LLMCapability[] {
    return [...this.capabilities];
  }

  // Provider status
  public isEnabled(): boolean {
    return this.enabled;
  }

  public getLastUpdated(): number {
    return this.lastUpdated;
  }

  public getName(): string {
    return this.name;
  }

  public getModelName(): string {
    return this.modelName;
  }

  // Settings management
  public abstract getSettings(): unknown;
  public abstract updateSettings(settings: unknown): Promise<void>;
  public abstract validateSettings(): Promise<boolean>;

  // Provider lifecycle
  public abstract initialize(): Promise<void>;
  public abstract shutdown(): Promise<void>;

  protected async setEnabled(enabled: boolean): Promise<void> {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.lastUpdated = Date.now();
    this.onStateChange.emit(enabled ? 'enabled' : 'disabled');
  }

  protected async setTemperature(temperature: number): Promise<void> {
    if (temperature < 0 || temperature > 1) {
      throw new Error('Temperature must be between 0 and 1');
    }
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }

  protected async setMaxTokens(maxTokens: number): Promise<void> {
    if (maxTokens < 1) {
      throw new Error('Max tokens must be greater than 0');
    }
    this.lastUpdated = Date.now();
    this.onSettingsUpdated.emit();
  }
} 
import { LLMCapability, LLMSettings } from '@src/recipes/llm';
import { Model } from '@refinio/one.models/lib/models/Model.js';

/**
 * Base class for LLM provider models
 * Handles common provider functionality and defines interface
 */
export abstract class BaseProviderModel extends Model {
  protected abstract readonly capabilities: LLMCapability[];
  
  constructor(protected readonly settings: LLMSettings) {
    super();
  }

  public getCapabilities(): LLMCapability[] {
    return this.capabilities;
  }

  public getSettings(): LLMSettings {
    return this.settings;
  }
} 
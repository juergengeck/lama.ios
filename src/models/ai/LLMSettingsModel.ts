import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { LLMSettings } from '@src/recipes/llm-types';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { ProviderRegistry } from './providers/config';

/**
 * Model for managing LLM provider settings
 * Uses ProviderRegistry as the single source of truth for provider configuration
 */
export class LLMSettingsModel extends Model {
  private readonly settingsManager: SettingsManager;
  private readonly registry: ProviderRegistry;
  public readonly onError = new OEvent<(error: Error) => void>();

  constructor(settingsManager: SettingsManager) {
    super();
    this.settingsManager = settingsManager;
    this.registry = ProviderRegistry.getInstance();
  }

  /**
   * Get all provider settings in display order
   */
  public async getProviderSettings(): Promise<LLMSettings[]> {
    const ai = await this.settingsManager.getValue('ai');
    if (!ai?.providers) {
      // Return default settings if none stored
      return this.registry.getOrderedDefaultSettings();
    }
    
    // Get stored settings and sort them
    const providers = Object.values(ai.providers);
    return this.registry.sortProviders(providers);
  }

  /**
   * Update provider settings
   */
  public async updateProvider(type: LLMSettings['type'], update: Partial<LLMSettings>): Promise<void> {
    try {
      const ai = await this.settingsManager.getValue('ai');
      const currentSettings = ai?.providers?.[type];
      
      // If no current settings, start with defaults
      const baseSettings = currentSettings || this.registry.createDefaultSettings(type);
      
      // Create updated settings
      const updatedSettings: LLMSettings = {
        ...baseSettings,
        ...update,
        lastUpdated: Date.now()
      };

      // Store updated settings
      await this.settingsManager.setValue('ai', {
        ...ai,
        providers: {
          ...ai?.providers,
          [type]: updatedSettings
        },
        version: ai?.version || 1
      });

    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to update provider settings');
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Enable/disable a provider
   */
  public async enableProvider(type: LLMSettings['type'], enabled: boolean): Promise<void> {
    await this.updateProvider(type, { enabled });
  }

  /**
   * Reset a provider to default settings
   */
  public async resetProvider(type: LLMSettings['type']): Promise<void> {
    const defaultSettings = this.registry.createDefaultSettings(type);
    await this.updateProvider(type, defaultSettings);
  }

  /**
   * Initialize providers with default settings if none exist
   */
  public async initializeProviders(): Promise<void> {
    const ai = await this.settingsManager.getValue('ai');
    if (!ai?.providers) {
      const defaultSettings = this.registry.getOrderedDefaultSettings();
      await this.settingsManager.setValue('ai', {
        providers: defaultSettings.reduce((acc, settings) => ({
          ...acc,
          [settings.type]: settings
        }), {}),
        summaryConfig: {
          enabled: false,
          maxTokens: 4096,
          temperature: 0.7,
          topP: 1,
          frequencyPenalty: 0,
          presencePenalty: 0
        },
        version: 1
      });
    }
  }

  /**
   * Clean up resources
   */
  public async shutdown(): Promise<void> {
    try {
      // Set final state
      this.state.triggerEvent('shutdown');
    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to shutdown LLM settings');
      this.onError.emit(err);
      throw err;
    }
  }
} 
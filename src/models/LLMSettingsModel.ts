import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { LLMSettings } from '@src/types/llm';
import type { SettingsManager } from '@src/settings/SettingsManager';
import { ProviderRegistry } from './llm/providers/config';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';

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
    try {
      // Get all provider settings
      const providers = await Promise.all(
        ProviderRegistry.PROVIDER_ORDER.map(async (type) => {
          const config = await this.settingsManager.getProviderConfig(type);
          return config || this.registry.getDefaultConfig(type);
        })
      );
      
      // Sort providers according to registry order
      return this.registry.sortProviders(providers);
    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to get provider settings');
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Update provider settings
   */
  public async updateProvider(type: LLMSettings['type'], update: Partial<LLMSettings>): Promise<void> {
    try {
      // Get current settings or defaults
      const currentSettings = await this.settingsManager.getProviderConfig(type) || 
                            this.registry.getDefaultConfig(type);
      
      // Create updated settings
      const updatedSettings: LLMSettings = {
        ...currentSettings,
        ...update,
        lastUpdated: Date.now()
      };

      // Store updated settings
      await this.settingsManager.storeProviderConfig(type, updatedSettings);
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
    const defaultSettings = this.registry.getDefaultConfig(type);
    await this.settingsManager.storeProviderConfig(type, defaultSettings);
  }

  /**
   * Initialize providers with default settings if none exist
   */
  public async initializeProviders(): Promise<void> {
    try {
      // Initialize each provider with default settings if not present
      const initPromises = ProviderRegistry.PROVIDER_ORDER.map(async (type) => {
        const config = await this.settingsManager.getProviderConfig(type);
        if (!config) {
          const defaultSettings = this.registry.getDefaultConfig(type);
          await this.settingsManager.storeProviderConfig(type, defaultSettings);
        }
      });

      await Promise.all(initPromises);
    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to initialize providers');
      this.onError.emit(err);
      throw err;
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
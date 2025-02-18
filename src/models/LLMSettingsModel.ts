import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SettingsManager } from '@src/settings/SettingsManager';
import type { LLMSettings } from '@src/recipes/llm';
import { ProviderRegistry } from './llm/providers/config';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { Recipe } from '@refinio/one.core/lib/recipes.js';
import { LLMSettingsRecipe } from '../recipes/llm';
import type { OneIdObjectInterfaces } from '@OneObjectInterfaces';

/**
 * Model for managing LLM provider settings
 * 
 * Architecture:
 * - Settings/PropertyTree: Used for all provider settings
 * - Versioned Objects: Only used after activation for audit trail
 */
export class LLMSettingsModel extends Model {
  private readonly settingsManager: SettingsManager;
  private readonly channelManager: ChannelManager;
  private readonly registry: ProviderRegistry;
  public readonly onError = new OEvent<(error: Error) => void>();
  public onSettingsUpdated = new OEvent<(providerId: string) => void>();

  constructor(settingsManager: SettingsManager, channelManager: ChannelManager) {
    super();
    this.settingsManager = settingsManager;
    this.channelManager = channelManager;
    this.registry = ProviderRegistry.getInstance();
  }

  /**
   * Initialize the model
   */
  public async init(): Promise<void> {
    // No special initialization needed yet
  }

  /**
   * Shutdown the model
   */
  public async shutdown(): Promise<void> {
    // No special shutdown needed yet
  }

  /**
   * Get provider settings
   */
  public async getSettings(type: LLMSettings['type']): Promise<LLMSettings | undefined> {
    const settings = await this.settingsManager.getValue('llm');
    const providerSettings = settings?.providers?.[type];
    if (!providerSettings) return undefined;
    
    // Ensure required fields are set
    return {
      ...providerSettings,
      capabilities: providerSettings.capabilities || ['chat', 'inference'],
      apiKeyOwner: providerSettings.apiKeyOwner || providerSettings.email || ''
    } as LLMSettings;
  }

  /**
   * Update provider settings
   */
  public async updateSettings(type: LLMSettings['type'], updates: Partial<LLMSettings>): Promise<void> {
    try {
      const settings = await this.settingsManager.getValue('llm') || {
        $type$: 'Settings.llm' as const,
        providers: {},
        summaryConfig: {
          enabled: false,
          maxLength: 500
        }
      };
      const currentConfig = settings.providers[type] || this.registry.getDefaultConfig(type);

      // Ensure all required properties are defined
      const updatedConfig: LLMSettings = {
        ...currentConfig,
        ...updates,
        $type$: 'LLMSettings' as const,
        type,
        llmName: updates.llmName || currentConfig.llmName,
        enabled: updates.enabled ?? currentConfig.enabled ?? false,
        capabilities: updates.capabilities || currentConfig.capabilities || ['chat', 'inference'],
        maxTokens: updates.maxTokens ?? currentConfig.maxTokens ?? 2048,
        temperature: updates.temperature ?? currentConfig.temperature ?? 0.7,
        email: updates.email || currentConfig.email || '',
        apiKeyOwner: updates.apiKeyOwner || currentConfig.apiKeyOwner || updates.email || currentConfig.email || '',
        lastUpdated: Date.now()
      };

      // Create a properly typed providers record
      const updatedProviders: Record<string, LLMSettings> = {
        ...settings.providers,
        [type]: updatedConfig
      };

      await this.settingsManager.setValue('llm', {
        ...settings,
        providers: updatedProviders
      });

      this.onSettingsUpdated.emit(type);
    } catch (error) {
      const err = error instanceof Error ? error : new Error('Failed to update settings');
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Enable/disable a provider
   */
  public async setEnabled(type: LLMSettings['type'], enabled: boolean): Promise<void> {
    await this.updateSettings(type, { enabled });

    // Store in versioned objects only when enabling for audit
    if (enabled) {
      const settings = await this.getSettings(type);
      if (!settings) throw new Error(`No settings found for provider ${type}`);

      const llmName = `${type}:${settings.llmName || type}`;
      await storeVersionedObject({
        ...settings,
        llmName,
        capabilities: settings.capabilities || ['chat', 'inference'],
        apiKeyOwner: settings.apiKeyOwner || settings.email || ''
      } as LLMSettings);

      await this.channelManager.postToChannel('journal', {
        $type$: 'JournalEntry',
        name: llmName,
        timestamp: Date.now(),
        type: 'llm-provider-settings-updated',
        data: {
          providerId: type,
          llmName,
          hasApiKey: !!settings.apiKey,
          hasEmail: !!settings.email,
          lastUpdated: settings.lastUpdated
        }
      });
    }
  }

  /**
   * Validate provider settings
   */
  public async validateSettings(type: LLMSettings['type']): Promise<{ valid: boolean; missing: string[] }> {
    const settings = await this.getSettings(type);
    if (!settings) return { valid: false, missing: ['No settings found'] };

    const missing: string[] = [];
    
    if (!settings.llmName) missing.push('Model name');

    switch (type) {
      case 'anthropic':
      case 'openai':
        if (!settings.apiKey) missing.push('API key');
        break;
      case 'cloud':
        if (!settings.apiKey) missing.push('API key');
        if (!settings.endpoint) missing.push('Endpoint');
        break;
      case 'local':
        if (!settings.modelPath) missing.push('Model path');
        break;
    }

    return {
      valid: missing.length === 0,
      missing
    };
  }

  /**
   * Initialize default settings state
   */
  public async initialize(): Promise<void> {
    const settings = await this.settingsManager.getSettings('llm');
    if (!settings?.providers || Object.keys(settings.providers).length === 0) {
      const providers: Record<string, LLMSettings> = {};
      await this.settingsManager.updateSettings('llm', { providers });
      return;
    }

    // For each enabled provider, try to read back the versioned object data
    for (const [type, config] of Object.entries(settings.providers)) {
      const providerConfig = config as LLMSettings;
      if (providerConfig.enabled) {
        try {
          const llmName = `${type}:${providerConfig.llmName || type}`;
          const storedData = await getObjectByIdObj<LLMSettings>({ 
            $type$: 'LLMSettings',
            type: type as LLMSettings['type'],
            llmName,
            enabled: true,
            temperature: providerConfig.temperature,
            maxTokens: providerConfig.maxTokens,
            capabilities: providerConfig.capabilities || ['chat', 'inference'],
            apiKeyOwner: providerConfig.apiKeyOwner || providerConfig.email || ''
          });
          
          if (storedData?.obj) {
            const storedConfig = storedData.obj as LLMSettings;
            // Update settings with stored data, preserving current enabled state and API key
            await this.updateSettings(type as LLMSettings['type'], {
              ...storedData.obj,
              enabled: providerConfig.enabled,
              apiKey: providerConfig.apiKey,
              capabilities: storedConfig.capabilities || ['chat', 'inference'],
              email: storedConfig.apiKeyOwner || providerConfig.email || ''
            });
          }
        } catch (error) {
          console.warn(`[LLMSettingsModel] Failed to read stored data for provider ${type}:`, error);
        }
      }
    }
  }

  /**
   * Reset provider to default settings
   */
  public async resetProvider(type: LLMSettings['type']): Promise<void> {
    const defaultSettings = this.registry.getDefaultConfig(type);
    await this.updateSettings(type, defaultSettings);
  }

  /**
   * Get all provider settings
   */
  public async getAllProviderSettings(): Promise<LLMSettings[]> {
    const settings = await this.settingsManager.getValue('llm');
    if (!settings?.providers) return [];
    return this.registry.sortProviders(Object.values(settings.providers).map(provider => ({
      ...provider,
      capabilities: provider.capabilities || ['chat', 'inference'],
      apiKeyOwner: provider.apiKeyOwner || provider.email || ''
    } as LLMSettings)));
  }
} 
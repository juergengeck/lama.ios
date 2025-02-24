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
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { SecuritySettings, Settings } from '@src/settings/types';

/**
 * Model for managing LLM provider settings
 * 
 * Architecture:
 * - Versioned Objects: Source of truth for all settings
 * - PropertyTree: Secure storage for API keys
 */
export class LLMSettingsModel extends Model {
  private readonly settingsManager: SettingsManager;
  private readonly channelManager: ChannelManager;
  private readonly registry: ProviderRegistry;
  private readonly ownerPersonId: SHA256IdHash<Person>;
  public readonly onError = new OEvent<(error: Error) => void>();
  public onSettingsUpdated = new OEvent<(providerId: string) => void>();

  constructor(settingsManager: SettingsManager, channelManager: ChannelManager, ownerPersonId: SHA256IdHash<Person>) {
    super();
    this.settingsManager = settingsManager;
    this.channelManager = channelManager;
    this.registry = ProviderRegistry.getInstance();
    this.ownerPersonId = ownerPersonId;
  }

  /**
   * Determine if a provider has an API key
   */
  public async hasApiKeyForProvider(type: LLMSettings['type']): Promise<boolean> {
    if (type === 'local') return false;
    const security = await this.settingsManager.getValue('security');
    return !!security?.apiKeys?.[type]?.key;
  }

  /**
   * Initialize settings state
   * Only sets up basic structure without storing settings
   * No versioned storage until explicitly enabled
   */
  public async initialize(): Promise<void> {
    // Get existing settings from PropertyTree first
    const existingSettings = await this.settingsManager.getValue('llm');
    
    // Get all provider types from registry
    const defaultConfigs = this.registry.getOrderedDefaultSettings();
    const providers: Record<string, LLMSettings> = {};
    
    // For each provider type, only set up basic structure
    for (const config of defaultConfigs) {
      const type = config.type;
      
      try {
        // Get existing provider settings
        const existingProvider = existingSettings?.providers?.[type];
        
        if (existingProvider?.enabled) {
          // Only keep settings for previously enabled providers
          const hasApiKey = await this.hasApiKeyForProvider(type);
          providers[type] = {
            ...existingProvider,
            $type$: 'LLMSettings' as const,
            type,
            lastUpdated: Date.now(),
            hasApiKey: hasApiKey
          };
        } else {
          // For new or disabled providers, just set up minimal structure
          const baseSettings = {
            $type$: 'LLMSettings' as const,
            type,
            enabled: false,
            llmName: config.llmName,
            temperature: 0.7,
            maxTokens: 4096,
            lastUpdated: Date.now(),
            apiKeyOwner: '',
            hasApiKey: false,
            capabilities: config.capabilities || []
          };

          // Add provider-specific fields only if needed
          switch (type) {
            case 'anthropic':
            case 'openai':
              providers[type] = {
                ...baseSettings,
                organization: '',
                capabilities: ['chat', 'completion', 'tool_calling', 'code']
              };
              break;
            case 'huggingface':
              providers[type] = {
                ...baseSettings,
                endpoint: '',
                capabilities: ['chat', 'completion']
              };
              break;
            case 'local':
              providers[type] = {
                ...baseSettings,
                modelPath: '',
                threads: 4,
                batchSize: 512,
                backend: 'llama',
                capabilities: ['chat', 'completion']
              };
              break;
            default:
              providers[type] = baseSettings;
          }
        }
      } catch (error) {
        console.error(`[LLMSettingsModel] Failed to initialize provider ${type}:`, error);
        // Continue with next provider
      }
    }
    
    // Update PropertyTree with minimal state
    await this.settingsManager.setValue('llm', {
      $type$: 'Settings.llm',
      providers,
      summaryConfig: existingSettings?.summaryConfig || {
        enabled: false,
        maxLength: 500
      }
    });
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
   * Merges base settings with computed properties like hasApiKey
   */
  public async getSettings(type: LLMSettings['type']): Promise<LLMSettings | undefined> {
    const settings = await this.settingsManager.getValue('llm');
    const baseSettings = settings?.providers?.[type];
    if (!baseSettings) return undefined;

    // Compute hasApiKey based on security settings
    const hasApiKey = await this.hasApiKeyForProvider(type);
    
    return {
        ...baseSettings,
        hasApiKey // Always return the current state
    };
  }

  /**
   * Store API key in PropertyTree's secure storage and update API key ownership
   */
  public async updateApiKey(type: LLMSettings['type'], apiKey: string, apiKeyOwner: SHA256IdHash<Person>): Promise<void> {
    if (type === 'local') {
      throw new Error('Cannot set API key for local provider');
    }

    // Get current security settings
    const security = await this.settingsManager.getValue('security') || {
      $type$: 'Settings.security',
      apiKeys: {} as SecuritySettings['apiKeys'],
      version: 1
    } as SecuritySettings;

    // Update API key in secure storage
    security.apiKeys[type] = {
      key: apiKey,
      lastUpdated: Date.now()
    };

    // Store updated security settings
    await this.settingsManager.setValue('security', security);

    // Update provider settings with API key owner
    const settings = await this.getSettings(type);
    if (settings) {
      const hasApiKey = await this.hasApiKeyForProvider(type);
      await this.updateProviderSettings(type, {
        ...settings,
        apiKeyOwner,
        hasApiKey
      });
    }

    // Notify listeners
    this.onSettingsUpdated.emit(type);
  }

  /**
   * Update provider settings
   * Simplified to focus on the actual settings without managing hasApiKey
   */
  public async updateProviderSettings(
      providerId: LLMSettings['type'],
      update: Partial<LLMSettings>
  ): Promise<void> {
    const settings = await this.settingsManager.getValue('llm');
    if (!settings?.providers) {
        throw new Error('No provider settings found');
    }

    const currentSettings = settings.providers[providerId];
    if (!currentSettings) {
        throw new Error(`No settings found for provider ${providerId}`);
    }

    // Compute hasApiKey first - it's always derived from PropertyTree
    const hasApiKey = await this.hasApiKeyForProvider(providerId);
    
    // Remove hasApiKey from update as we'll use our computed value
    const { hasApiKey: _, ...cleanUpdate } = update;
    const updatedSettings = {
        ...currentSettings,
        ...cleanUpdate,
        hasApiKey, // Use computed value
        lastUpdated: Date.now()
    };

    // Store in PropertyTree
    await this.settingsManager.setValue('llm', {
        ...settings,
        providers: {
            ...settings.providers,
            [providerId]: updatedSettings
        }
    });

    // Only store in versioned storage if enabled
    if (updatedSettings.enabled) {
        const defaultConfig = this.registry.getDefaultConfig(providerId);
        await this.storeVersionedSettings(providerId, {
            ...defaultConfig,
            ...updatedSettings,
            hasApiKey // Use same computed value
        });
    }

    this.onSettingsUpdated.emit(providerId);
  }

  /**
   * Enable/disable a provider
   */
  public async setEnabled(type: LLMSettings['type'], enabled: boolean): Promise<void> {
    const settings = await this.getSettings(type);
    if (!settings) throw new Error(`No settings found for provider ${type}`);

    const updatedSettings: LLMSettings = {
      ...settings,
      enabled,
      lastUpdated: Date.now()
    };

    // Always compute hasApiKey from PropertyTree when storing
    const hasApiKey = await this.hasApiKeyForProvider(type);
    await this.storeVersionedSettings(type, {
      ...updatedSettings,
      hasApiKey
    });
  }

  /**
   * Validate provider settings
   */
  public async validateSettings(type: LLMSettings['type']): Promise<{ valid: boolean; missing: string[] }> {
    const settings = await this.getSettings(type);
    if (!settings) return { valid: false, missing: ['No settings found'] };

    const missing: string[] = [];
    
    if (!settings.llmName) missing.push('Model name');

    // Get API key from security settings
    const security = await this.settingsManager.getValue('security');
    const hasApiKey = !!security?.apiKeys?.[type]?.key;

    switch (type) {
        case 'anthropic':
        case 'openai':
        case 'huggingface':
            if (!hasApiKey) missing.push('API key');
            if (type === 'huggingface' && !settings.endpoint) missing.push('Endpoint');
            break;
        case 'local':
            if (!settings.modelPath) missing.push('Model path');
            // Local providers don't need an API key
            break;
    }

    return {
        valid: missing.length === 0,
        missing
    };
  }

  /**
   * Reset provider to default settings
   */
  public async resetProvider(type: LLMSettings['type']): Promise<void> {
    const defaultSettings = this.registry.getDefaultConfig(type);
    await this.updateProviderSettings(type, defaultSettings);
  }

  /**
   * Get all provider settings
   */
  public async getAllProviderSettings(): Promise<LLMSettings[]> {
    const settings = await this.settingsManager.getValue('llm');
    if (!settings?.providers) return [];
    return this.registry.sortProviders(Object.values(settings.providers));
  }

  /**
   * Store settings in versioned storage
   */
  private async storeVersionedSettings(type: LLMSettings['type'], settings: LLMSettings): Promise<void> {
    try {
        console.log('[LLMSettingsModel] Storing settings in versioned storage:', {
            $type$: settings.$type$,
            type: settings.type,
            enabled: settings.enabled,
            llmName: settings.llmName,
            temperature: settings.temperature,
            maxTokens: settings.maxTokens,
            lastUpdated: settings.lastUpdated,
            apiKeyOwner: settings.apiKeyOwner,
            hasApiKey: settings.hasApiKey,
            capabilities: settings.capabilities,
            organization: settings.organization,
            endpoint: settings.endpoint,
            modelPath: settings.modelPath,
            threads: settings.threads,
            batchSize: settings.batchSize,
            backend: settings.backend
        });
        await storeVersionedObject(settings);
    } catch (error) {
        console.error(`[LLMSettingsModel] Failed to store settings for ${type}:`, error);
        throw error;
    }
  }

  /**
   * Remove API key from PropertyTree's secure storage
   */
  public async removeApiKey(type: LLMSettings['type']): Promise<void> {
    if (type === 'local') {
      throw new Error('Cannot remove API key from local provider');
    }

    // Get current security settings
    const security = await this.settingsManager.getValue('security');
    if (!security?.apiKeys) return;

    // Remove API key from secure storage
    delete security.apiKeys[type];

    // Store updated security settings
    await this.settingsManager.setValue('security', security);

    // Update provider settings to reflect removed API key
    const settings = await this.getSettings(type);
    if (settings) {
      const hasApiKey = await this.hasApiKeyForProvider(type);
      await this.updateProviderSettings(type, {
        ...settings,
        apiKeyOwner: '',
        hasApiKey
      });
    }

    // Notify listeners
    this.onSettingsUpdated.emit(type);
  }

  /**
   * Create a journal entry for settings updates
   */
  private async createJournalEntry(providerId: LLMSettings['type'], settings: LLMSettings): Promise<void> {
    const channelsReady = await this.channelManager.hasChannel('journal', this.ownerPersonId);
    if (!channelsReady) return;

    await this.channelManager.postToChannel('journal', {
      $type$: 'JournalEntry',
      name: settings.llmName,
      timestamp: Date.now(),
      type: 'llm-provider-settings-updated',
      data: {
        providerId,
        llmName: settings.llmName,
        apiKeyOwner: settings.apiKeyOwner,
        hasApiKey: settings.hasApiKey,
        hasApiKeyOwner: !!settings.apiKeyOwner,
        lastUpdated: settings.lastUpdated
      }
    });
  }
} 
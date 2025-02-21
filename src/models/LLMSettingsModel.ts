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

/**
 * Model for managing LLM provider settings
 * 
 * Architecture:
 * - Versioned Objects: Source of truth for all settings and their history
 * - PropertyTree: Cache for fast access to current state
 * - Security Settings: Source for API keys (never in versioned storage)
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
   * Initialize settings state
   * Reads from versioned storage and updates PropertyTree cache
   */
  public async initialize(): Promise<void> {
    const providers: Record<string, LLMSettings> = {};
    
    // Get all provider types from registry
    const defaultConfigs = this.registry.getOrderedDefaultSettings();
    
    // Get existing settings from PropertyTree
    const existingSettings = await this.settingsManager.getValue('llm');

    // Template for versioned storage lookup
    const defaultLLMSettings: Partial<LLMSettings> = {
      $type$: 'LLMSettings',
      enabled: false,
      lastUpdated: Date.now(),
      temperature: 0.7,
      maxTokens: 4096,
      capabilities: ['chat', 'inference'],
      apiKeyOwner: ''
    };
    
    // For each provider type, get latest state from versioned storage
    for (const config of defaultConfigs) {
      const type = config.type;
      
      try {
        // Get latest state from versioned storage using minimal template
        const storedData = await getObjectByIdObj<LLMSettings>({
          $type$: 'LLMSettings',
          type,
          llmName: config.llmName,
          enabled: false,
          capabilities: ['chat', 'inference']
        } as LLMSettings).catch(() => null);

        // Get existing provider settings
        const existingProvider = existingSettings?.providers?.[type];

        if (storedData?.obj) {
          // Use stored settings
          providers[type] = {
            ...storedData.obj
          };
        } else {
          // No settings yet, use defaults
          providers[type] = {
            $type$: 'LLMSettings',
            type,
            llmName: config.llmName,
            enabled: existingProvider?.enabled || false,
            capabilities: config.capabilities || ['chat', 'inference'],
            maxTokens: config.maxTokens || 4096,
            temperature: config.temperature || 0.7,
            lastUpdated: Date.now(),
            apiKeyOwner: existingProvider?.apiKeyOwner || '',
            organization: existingProvider?.organization || '',
            endpoint: existingProvider?.endpoint || '',
            modelPath: existingProvider?.modelPath || '',
            threads: config.threads,
            backend: config.backend,
            batchSize: config.batchSize
          };
        }
        
        // Store in versioned storage without creating journal entries during init
        await this.storeVersionedSettings(type, providers[type], false);

      } catch (error) {
        console.error(`[LLMSettingsModel] Failed to initialize provider ${type}:`, error);
        // Continue with next provider
      }
    }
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
    return settings?.providers?.[type];
  }

  /**
   * Get API key status for a provider
   */
  public async getApiKeyStatus(type: LLMSettings['type']): Promise<boolean> {
    const security = await this.settingsManager.getValue('security');
    return !!security?.apiKeys?.[type]?.apiKey;
  }

  /**
   * Store API key in security settings
   */
  public async updateApiKey(type: LLMSettings['type'], apiKey: string): Promise<void> {
    const security = await this.settingsManager.getValue('security') || {
      $type$: 'Settings.security',
      apiKeys: {}
    };
    
    security.apiKeys[type] = {
      apiKey,
      owner: this.ownerPersonId,
      lastUpdated: Date.now()
    };
    
    console.log(`[LLMSettingsModel] Storing API key in security settings for ${type}:`, {
      hasApiKey: true,
      lastUpdated: security.apiKeys[type].lastUpdated
    });
    
    await this.settingsManager.setValue('security', security);
  }

  /**
   * Update provider settings
   */
  public async updateProviderSettings(
      providerId: LLMSettings['type'],
      update: Partial<LLMSettings>
  ): Promise<void> {
      const currentSettings = await this.getSettings(providerId);
      if (!currentSettings) {
          throw new Error(`No settings found for provider ${providerId}`);
      }

      // Update settings
      const updatedSettings: LLMSettings = {
          ...currentSettings,
          ...update,
          lastUpdated: Date.now()
      };

      await this.storeVersionedSettings(providerId, updatedSettings);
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

    await this.storeVersionedSettings(type, updatedSettings);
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
    const securitySettings = await this.settingsManager.getValue('security');
    const hasApiKey = !!securitySettings?.apiKeys?.[type]?.apiKey;

    switch (type) {
      case 'anthropic':
      case 'openai':
        if (!hasApiKey) missing.push('API key');
        break;
      case 'cloud':
        if (!hasApiKey) missing.push('API key');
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
   * Store versioned settings for a provider
   */
  private async storeVersionedSettings(
      providerId: LLMSettings['type'],
      settings: LLMSettings,
      createJournalEntry = true
  ): Promise<void> {
      try {
          // Store in versioned objects for audit trail
          console.log(`[LLMSettingsModel] Storing versioned settings for ${providerId}:`, {
              llmName: settings.llmName,
              enabled: settings.enabled,
              hasApiKeyOwner: !!settings.apiKeyOwner,
              lastUpdated: settings.lastUpdated,
              capabilities: settings.capabilities
          });

          // Only include properties defined in LLMSettings recipe
          const settingsWithDefaults: LLMSettings = {
            $type$: 'LLMSettings',
            type: providerId,
            llmName: settings.llmName,
            enabled: settings.enabled ?? false,
            capabilities: settings.capabilities || ['chat', 'inference'],
            maxTokens: settings.maxTokens || 4096,
            temperature: settings.temperature || 0.7,
            lastUpdated: settings.lastUpdated || Date.now(),
            apiKeyOwner: settings.apiKeyOwner || '',
            email: settings.email || '',
            organization: settings.organization || '',
            endpoint: settings.endpoint || '',
            modelPath: settings.modelPath || '',
            threads: settings.threads,
            backend: settings.backend,
            batchSize: settings.batchSize
          };

          await storeVersionedObject(settingsWithDefaults);

          // Update settings in PropertyTree
          const currentSettings = await this.settingsManager.getValue('llm') || {
              $type$: 'Settings.llm' as const,
              providers: {},
              summaryConfig: { enabled: false, maxLength: 500 }
          };

          currentSettings.providers[providerId] = settingsWithDefaults;
          await this.settingsManager.setValue('llm', currentSettings);

          if (createJournalEntry) {
              // Create journal entry for audit
              await this.channelManager.postToChannel('journal', {
                  $type$: 'JournalEntry',
                  name: settings.llmName,
                  timestamp: Date.now(),
                  type: 'llm-provider-settings-updated',
                  data: {
                      providerId,
                      llmName: settings.llmName,
                      apiKeyOwner: settings.apiKeyOwner,
                      hasApiKeyOwner: !!settings.apiKeyOwner,
                      lastUpdated: settings.lastUpdated
                  }
              });
          }

          // Notify listeners
          this.onSettingsUpdated.emit(providerId);
      } catch (error) {
          const err = error instanceof Error ? error : new Error('Failed to store settings');
          this.onError.emit(err);
          throw err;
      }
  }
} 
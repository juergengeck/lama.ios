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
    
    // For each provider type, get latest state from versioned storage
    for (const config of defaultConfigs) {
      const type = config.type;
      const llmName = `${type}:${config.llmName}`;
      
      try {
        // Get latest state from versioned storage
        const storedData = await getObjectByIdObj<LLMSettings>({
          $type$: 'LLMSettings',
          type,
          llmName,
          enabled: false,
          lastUpdated: Date.now(),
          temperature: 0.7,
          maxTokens: 4096,
          capabilities: ['chat', 'inference'],
          apiKeyOwner: ''
        }).catch(() => null); // Ignore errors when no settings exist yet

        if (storedData?.obj) {
          // Use stored settings
          providers[type] = storedData.obj;
        } else {
          // No settings yet, use defaults
          providers[type] = {
            $type$: 'LLMSettings',
            type,
            llmName: config.llmName,
            enabled: false,
            capabilities: config.capabilities || ['chat', 'inference'],
            maxTokens: config.maxTokens || 4096,
            temperature: config.temperature || 0.7,
            lastUpdated: Date.now(),
            apiKeyOwner: config.apiKeyOwner || config.email || '',
            email: config.email || '',
            organization: config.organization || '',
            endpoint: config.endpoint || '',
            modelPath: config.modelPath || '',
            threads: config.threads,
            backend: config.backend,
            batchSize: config.batchSize
          };
          // Store initial state in versioned storage
          await storeVersionedObject(providers[type]);
        }
      } catch (error: unknown) {
        // Only throw if it's not a missing file error
        if (!(error instanceof Error && error.message.includes('File not found'))) {
          const err = new Error(`Failed to read settings for provider ${type} from versioned storage: ${error instanceof Error ? error.message : String(error)}`);
          this.onError.emit(err);
          throw err;
        }
      }
    }

    // Update PropertyTree cache with current state
    await this.settingsManager.setValue('llm', {
      $type$: 'Settings.llm',
      providers,
      summaryConfig: {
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
   * Get provider settings including API key from secure storage
   */
  public async getSettings(type: LLMSettings['type']): Promise<LLMSettings | undefined> {
    const settings = await this.settingsManager.getValue('llm');
    const providerSettings = settings?.providers?.[type];
    if (!providerSettings) return undefined;

    // Get API key from secure storage
    const securitySettings = await this.settingsManager.getValue('security');
    const apiKey = securitySettings?.apiKeys?.[type]?.apiKey;
    
    // Ensure required fields are set
    return {
      ...providerSettings,
      capabilities: providerSettings.capabilities || ['chat', 'inference'],
      apiKeyOwner: providerSettings.apiKeyOwner || '',
      apiKey
    } as LLMSettings;
  }

  /**
   * Store API key in security settings
   * Only stores in PropertyTree, no versioned storage
   */
  private async storeApiKey(type: LLMSettings['type'], apiKey: string): Promise<void> {
    const security = await this.settingsManager.getValue('security') || {
      $type$: 'Settings.security',
      apiKeys: {}
    };
    
    security.apiKeys[type] = {
      apiKey,
      owner: this.ownerPersonId, // Use app owner's ID for PropertyTree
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
   * Only stores full settings on activation
   */
  public async updateSettings(type: LLMSettings['type'], updates: Partial<LLMSettings>): Promise<void> {
    try {
      // Handle API key separately if provided
      if (updates.apiKey) {
        await this.storeApiKey(type, updates.apiKey);
      }

      // Create settings update without API key
      const settingsUpdate = { ...updates };
      delete settingsUpdate.apiKey;

      // Only proceed with full settings update if being activated
      if (!settingsUpdate.enabled) {
        return;
      }

      const settings = await this.settingsManager.getValue('llm') || {
        $type$: 'Settings.llm' as const,
        providers: {},
        summaryConfig: {
          enabled: false,
          maxLength: 500
        }
      };
      const currentConfig = settings.providers[type] || this.registry.getDefaultConfig(type);

      console.log(`[LLMSettingsModel] Updating settings for ${type}:`, {
        hasApiKeyOwner: !!settingsUpdate.apiKeyOwner,
        enabled: settingsUpdate.enabled,
        llmName: settingsUpdate.llmName,
        capabilities: settingsUpdate.capabilities
      });

      // Create versioned settings object without API key
      const versionedSettings: LLMSettings = {
        $type$: 'LLMSettings' as const,
        type,
        llmName: settingsUpdate.llmName || currentConfig.llmName,
        enabled: true,
        capabilities: settingsUpdate.capabilities || currentConfig.capabilities || ['chat', 'inference'],
        maxTokens: settingsUpdate.maxTokens ?? currentConfig.maxTokens ?? 2048,
        temperature: settingsUpdate.temperature ?? currentConfig.temperature ?? 0.7,
        apiKeyOwner: settingsUpdate.apiKeyOwner || currentConfig.apiKeyOwner || '',
        lastUpdated: Date.now(),
        email: settingsUpdate.email || currentConfig.email || '',
        organization: settingsUpdate.organization || currentConfig.organization || '',
        endpoint: settingsUpdate.endpoint || currentConfig.endpoint || '',
        modelPath: settingsUpdate.modelPath || currentConfig.modelPath || '',
        threads: settingsUpdate.threads ?? currentConfig.threads,
        backend: settingsUpdate.backend ?? currentConfig.backend,
        batchSize: settingsUpdate.batchSize ?? currentConfig.batchSize
      };

      // Store in versioned objects for audit trail
      console.log(`[LLMSettingsModel] Storing versioned settings for ${type}:`, {
        llmName: versionedSettings.llmName,
        enabled: versionedSettings.enabled,
        hasApiKeyOwner: !!versionedSettings.apiKeyOwner,
        lastUpdated: versionedSettings.lastUpdated,
        capabilities: versionedSettings.capabilities
      });

      await storeVersionedObject(versionedSettings);

      // Update settings in PropertyTree without API key
      settings.providers[type] = versionedSettings;
      await this.settingsManager.setValue('llm', settings);

      // Create journal entry for audit
      await this.channelManager.postToChannel('journal', {
        $type$: 'JournalEntry',
        name: versionedSettings.llmName,
        timestamp: Date.now(),
        type: 'llm-provider-settings-updated',
        data: {
          providerId: type,
          llmName: versionedSettings.llmName,
          hasApiKey: !!updates.apiKey,
          apiKeyOwner: versionedSettings.apiKeyOwner,
          lastUpdated: versionedSettings.lastUpdated
        }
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

      // Create versioned object without API key
      const versionedSettings: LLMSettings = {
        $type$: 'LLMSettings' as const,
        type,
        llmName: settings.llmName,
        enabled: true,
        capabilities: settings.capabilities || ['chat', 'inference'],
        maxTokens: settings.maxTokens,
        temperature: settings.temperature,
        lastUpdated: Date.now(),
        apiKeyOwner: settings.apiKeyOwner || '',
        email: settings.email || '',
        organization: settings.organization || '',
        endpoint: settings.endpoint || '',
        modelPath: settings.modelPath || '',
        threads: settings.threads,
        backend: settings.backend,
        batchSize: settings.batchSize
      };

      // Store in versioned objects
      await storeVersionedObject(versionedSettings);

      // Create journal entry for audit
      await this.channelManager.postToChannel('journal', {
        $type$: 'JournalEntry',
        name: versionedSettings.llmName,
        timestamp: Date.now(),
        type: 'llm-provider-settings-updated',
        data: {
          providerId: type,
          llmName: versionedSettings.llmName,
          hasApiKey: !!settings.apiKey,
          hasApiKeyOwner: !!settings.apiKeyOwner,
          apiKeyOwner: versionedSettings.apiKeyOwner,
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
      apiKeyOwner: provider.apiKeyOwner || ''
    } as LLMSettings)));
  }
} 
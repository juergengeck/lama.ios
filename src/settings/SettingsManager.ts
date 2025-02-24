import type { Settings, LLMSettingsGroup, ProfileSettings, ProfileStatus, ProfileStatusType, SecuritySettings } from './types';
import { DEFAULT_SETTINGS } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import { LLMSettingsRecipe } from '../recipes/llm';
import { ProviderRegistry } from '@src/models/llm/providers/config';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Settings manager interface
 */
export interface ISettingsManager {
  getSettings(key: string): Promise<any>;
  updateSettings(key: string, value: any): Promise<void>;
  getProviderConfig(type: LLMSettings['type']): Promise<LLMSettings | null>;
  storeProviderConfig(type: LLMSettings['type'], config: LLMSettings): Promise<void>;
}

/**
 * Core settings manager that handles all application settings
 * 
 * Storage Architecture:
 * 1. API Keys
 *    - Stored in PropertyTree (which is already secure)
 *    - Never stored in versioned storage/merkle tree
 *    - Accessed through security settings
 *    - Keeps credentials secure and out of audit trail
 * 
 * 2. API Key Owner Information (Auditable)
 *    - Stored in versioned storage/merkle tree
 *    - Part of the audit trail
 *    - Documents who is using the API key
 *    - Non-functional but important for accountability
 */
export class SettingsManager implements ISettingsManager {
  // Events
  public readonly onSettingsUpdated = new OEvent<(key: keyof Settings) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  private readonly propertyTree: PropertyTreeStore;
  private initialized = false;
  private cache: Map<keyof Settings, Settings[keyof Settings]> = new Map();

  constructor(propertyTreeStore: PropertyTreeStore) {
    this.propertyTree = propertyTreeStore;
  }

  /**
   * Check if settings manager is initialized
   */
  public isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Initialize the settings manager with default values
   */
  public async initialize(): Promise<void> {
    if (this.isInitialized()) {
        return;
    }

    // Initialize system settings
    await this.initializeSystemWithDefaults();
    
    // Initialize security settings
    await this.initializeSecurityWithDefaults();
    
    // Initialize profile settings
    await this.initializeProfileWithDefaults();
    
    // Initialize LLM settings
    await this.initializeLLMWithDefaults();
    
    this.initialized = true;
  }

  /**
   * Get settings by key
   */
  public async getSettings(key: string): Promise<any> {
    if (key === 'llm') {
      return this.getValue('llm');
    } else if (key === 'system') {
      return this.getValue('system');
    }
    return undefined;
  }

  /**
   * Update settings by key
   */
  public async updateSettings(key: string, value: any): Promise<void> {
    try {
      if (key === 'system') {
        // Validate system settings structure
        if (!value || typeof value !== 'object' || value.$type$ !== 'Settings.system') {
          throw new Error('Invalid system settings format');
        }

        // Create a properly typed system settings object
        const systemSettings: Settings['system'] = {
          $type$: 'Settings.system',
          language: value.language || 'en',
          darkMode: Boolean(value.darkMode) // Ensure darkMode is boolean
        };

        // Clear cache before update to ensure fresh state
        this.clearCache('system');
        
        // Store the settings
        await this.setValue('system', systemSettings);
      } else if (key === 'llm') {
        await this.setValue('llm', value);
      }
    } catch (error) {
      console.error(`[SettingsManager] Failed to update settings for key ${key}:`, error);
      this.onError.emit(error instanceof Error ? error : new Error(`Failed to update settings for key ${key}`));
      throw error;
    }
  }

  /**
   * Get provider configuration
   */
  public async getProviderConfig(type: LLMSettings['type']): Promise<LLMSettings | null> {
    try {
      // Get config from PropertyTree first
      const settings = await this.getValue('llm');
      if (settings?.providers?.[type]) {
        return settings.providers[type];
      }
      return null;
    } catch (error) {
      // Only throw if it's a real error, not just a missing object
      if (error instanceof Error && !error.message.includes('not found')) {
        this.onError.emit(error);
        throw error;
      }
      return null;
    }
  }

  /**
   * Store provider configuration
   * 
   * Storage Strategy:
   * 1. Provider Settings
   *    - All non-sensitive settings stored in versioned storage
   *    - Used for audit trail and configuration
   * 
   * Note: API keys are handled separately through security settings
   */
  public async storeProviderConfig(type: LLMSettings['type'], config: LLMSettings): Promise<void> {
    try {
      console.log('[SettingsManager] Storing provider config for type:', type);

      // Get current security settings to check for API key
      const security = await this.getValue('security');
      const hasStoredApiKey = !!security?.apiKeys?.[type]?.key;

      // Ensure capabilities is properly typed
      const capabilities: LLMCapability[] = config.capabilities || ['chat', 'inference'];

      // Create settings for versioned storage
      const versionedSettings: LLMSettings = {
        $type$: 'LLMSettings' as const,
        type,
        llmName: config.llmName || type,
        enabled: config.enabled ?? false,
        capabilities,
        maxTokens: config.maxTokens || 4096,
        temperature: config.temperature || 0.7,
        lastUpdated: Date.now(),
        apiKeyOwner: config.apiKeyOwner || '',
        organization: config.organization || '',
        endpoint: config.endpoint || '',
        modelPath: config.modelPath || '',
        threads: config.threads,
        batchSize: config.batchSize,
        backend: config.backend,
        hasApiKey: hasStoredApiKey // Set based on actual API key presence
      };

      // Store in versioned storage for audit trail
      await storeVersionedObject(versionedSettings);

    } catch (error) {
      console.error('[SettingsManager] Error storing provider config:', error);
      const err = error instanceof Error ? error : new Error(`Failed to store provider config: ${type}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Store API key in PropertyTree
   * Does not update version store - that only happens during provider activation
   */
  public async storeProviderApiKey(
    type: LLMSettings['type'], 
    apiKey: string,
    apiKeyOwner: string
  ): Promise<void> {
    const security = await this.getValue('security') || {
      $type$: 'Settings.security',
      apiKeys: {} as SecuritySettings['apiKeys'],
      version: 1
    } as SecuritySettings;

    // Update API key with metadata
    security.apiKeys[type] = {
      key: apiKey,
      lastUpdated: Date.now()
    };

    // Store updated security settings
    await this.setValue('security', security);

    // Update the versioned settings with owner information
    const llmSettings = await this.getValue('llm');
    if (llmSettings?.providers?.[type]) {
      const updatedProvider = {
        ...llmSettings.providers[type],
        apiKeyOwner,
        lastUpdated: Date.now(),
        hasApiKey: true // Set to true when API key is stored
      };
      await this.setValue('llm', {
        ...llmSettings,
        providers: {
          ...llmSettings.providers,
          [type]: updatedProvider
        }
      });
    }
  }

  /**
   * Remove API key from PropertyTree
   * Does not update version store - that only happens during provider activation
   */
  public async removeProviderApiKey(type: LLMSettings['type']): Promise<void> {
    const security = await this.getValue('security');
    if (!security?.apiKeys) return;

    // Remove API key
    delete security.apiKeys[type];
    await this.setValue('security', security);

    // Update the versioned settings to reflect API key removal
    const llmSettings = await this.getValue('llm');
    if (llmSettings?.providers?.[type]) {
        const updatedProvider = {
            ...llmSettings.providers[type],
            lastUpdated: Date.now(),
            hasApiKey: false // Set to false when API key is removed
        };
        await this.setValue('llm', {
            ...llmSettings,
            providers: {
                ...llmSettings.providers,
                [type]: updatedProvider
            }
        });
    }
  }

  /**
   * Get settings value by key
   */
  public async getValue<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
    try {
      console.log(`[SettingsManager] Getting value for key: ${key}`);
      
      // Check cache first
      if (this.cache.has(key)) {
        const cachedValue = this.cache.get(key);
        console.log(`[SettingsManager] Retrieved ${key} from cache:`, 
          key === 'security' ? { type: 'sensitive-data' } :
          key === 'llm' ? this.formatLLMSettingsForLog(cachedValue) :
          cachedValue
        );
        return cachedValue as Settings[K];
      }

      // Get from PropertyTree
      console.log(`[SettingsManager] Fetching ${key} from PropertyTree`);
      const value = await this.propertyTree.getValue(key);
      
      if (!value) {
        console.log(`[SettingsManager] No value found in PropertyTree for key: ${key}`);
        return undefined;
      }

      // Parse stored JSON
      const parsed = JSON.parse(value);
      console.log(`[SettingsManager] Successfully parsed ${key} from PropertyTree:`,
        key === 'security' ? { type: 'sensitive-data' } :
        key === 'llm' ? this.formatLLMSettingsForLog(parsed) :
        parsed
      );

      // Cache the parsed value
      this.cache.set(key, parsed);
      return parsed as Settings[K];
    } catch (error) {
      console.error(`[SettingsManager] Failed to get value for key ${key}:`, error);
      this.onError.emit(error instanceof Error ? error : new Error(`Failed to get value for key ${key}`));
      throw error;
    }
  }

  /**
   * Format LLM settings for logging
   */
  private formatLLMSettingsForLog(settings: any) {
    if (!settings || !settings.providers) {
      return { error: 'Invalid settings format' };
    }
    
    return {
      providers: Object.keys(settings.providers),
      details: Object.entries(settings.providers).map(([id, provider]: [string, any]) => ({
        id,
        enabled: provider.enabled,
        llmName: provider.llmName,
        apiKeyOwner: provider.apiKeyOwner,
        hasApiKey: provider.hasApiKey,
        lastUpdated: provider.lastUpdated
      }))
    };
  }

  /**
   * Type guard for LLM settings
   */
  private isLLMSettings(value: any): value is Settings['llm'] {
    return value && typeof value === 'object' && value.$type$ === 'Settings.llm' && 'providers' in value;
  }

  /**
   * Type guard for LLM capabilities
   */
  private isValidCapability(value: string): value is LLMCapability {
    return ['chat', 'inference', 'tool_calling', 'summarize', 'code', 'completion'].includes(value);
  }

  /**
   * Set settings value by key
   */
  public async setValue<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
    try {
      console.log(`[SettingsManager] Setting value for key: ${key}`);
      console.log(`[SettingsManager] Value to store:`,
        key === 'security' ? { type: 'sensitive-data' } :
        key === 'llm' ? this.formatLLMSettingsForLog(value) :
        value
      );

      // Clear cache before updating
      this.cache.delete(key);
      console.log(`[SettingsManager] Cleared cache for key: ${key}`);

      // Store as JSON string
      const jsonValue = JSON.stringify(value);
      console.log(`[SettingsManager] Storing in PropertyTree, byte length: ${jsonValue.length}`);
      
      await this.propertyTree.setValue(key, jsonValue);
      console.log(`[SettingsManager] Successfully stored in PropertyTree`);
      
      // Update cache with the new value
      this.cache.set(key, value);
      console.log(`[SettingsManager] Successfully stored in PropertyTree`);
      
    } catch (error) {
      console.error(`[SettingsManager] Failed to set value for key ${key}:`, error);
      this.onError.emit(error instanceof Error ? error : new Error(`Failed to set value for key ${key}`));
      throw error;
    }
  }

  /**
   * Clear cache for a specific key or all keys
   */
  public clearCache(key?: keyof Settings): void {
    if (key) {
        this.cache.delete(key);
    } else {
        this.cache.clear();
    }
  }

  /**
   * Initialize system settings with defaults
   */
  private async initializeSystemWithDefaults(): Promise<void> {
    await this.setValue('system', {
        $type$: 'Settings.system',
        darkMode: false,
        language: 'en'
    });
  }

  /**
   * Initialize LLM settings with defaults
   * 
   * Storage Handling:
   * 1. API Keys
   *    - Retrieved from security settings (PropertyTree -> Secure Store)
   *    - Never stored in versioned storage
   * 
   * 2. Owner Information
   *    - Retrieved from existing LLM settings
   *    - Preserved for audit trail
   *    - Stored in versioned storage
   */
  private async initializeLLMWithDefaults(): Promise<void> {
    const registry = ProviderRegistry.getInstance();
    const defaultConfigs = registry.getOrderedDefaultSettings();
    const existingLLMSettings = await this.getValue('llm');
    const security = await this.getValue('security');
    const providers: Record<string, LLMSettings> = {};

    for (const config of defaultConfigs) {
        // Get existing provider settings including owner info
        const existingProvider = existingLLMSettings?.providers?.[config.type];
        const hasStoredApiKey = config.type !== 'local' ? !!security?.apiKeys?.[config.type]?.key : false;
        
        providers[config.type] = {
            $type$: 'LLMSettings' as const,
            type: config.type,
            llmName: existingProvider?.llmName || config.llmName,
            enabled: existingProvider?.enabled || false,
            capabilities: existingProvider?.capabilities || config.capabilities || ['chat', 'inference'],
            maxTokens: existingProvider?.maxTokens || config.maxTokens,
            temperature: existingProvider?.temperature || config.temperature,
            lastUpdated: Date.now(),
            // Preserve owner info for audit trail
            apiKeyOwner: existingProvider?.apiKeyOwner || config.apiKeyOwner || '',
            organization: existingProvider?.organization || config.organization || '',
            endpoint: existingProvider?.endpoint || config.endpoint || '',
            modelPath: existingProvider?.modelPath || config.modelPath || '',
            threads: existingProvider?.threads || config.threads,
            backend: existingProvider?.backend || config.backend,
            batchSize: existingProvider?.batchSize || config.batchSize,
            // Set hasApiKey based on actual API key presence
            hasApiKey: hasStoredApiKey
        };
    }
    
    // Store complete settings
    await this.setValue('llm', {
        $type$: 'Settings.llm',
        providers,
        summaryConfig: existingLLMSettings?.summaryConfig || {
            enabled: false,
            maxLength: 500
        }
    });
  }

  /**
   * Initialize profile settings with defaults
   */
  private async initializeProfileWithDefaults(): Promise<void> {
    const defaultProfile: ProfileSettings = {
        $type$: 'Settings.profile',
        name: 'Demo User',
        email: 'demo@lama.local',
        avatar: '',
        status: {
            value: 'Demo User',
            type: 'app',
            timestamp: Date.now()
        }
    };

    // Check if profile already exists
    const existingProfile = await this.getValue('profile');
    if (!existingProfile) {
        console.log('[SettingsManager] Initializing profile with defaults');
        await this.setValue('profile', defaultProfile);
    } else if (!existingProfile.name || !existingProfile.email) {
        // Update profile if missing critical fields
        console.log('[SettingsManager] Updating profile with missing defaults');
        await this.setValue('profile', {
            ...existingProfile,
            name: existingProfile.name || defaultProfile.name,
            email: existingProfile.email || defaultProfile.email,
            status: existingProfile.status || defaultProfile.status
        });
    }
  }

  private async initializeSecurityWithDefaults(): Promise<void> {
    const security = await this.getValue('security');
    if (!security) {
        await this.setValue('security', {
            $type$: 'Settings.security',
            apiKeys: {} as SecuritySettings['apiKeys'],
            version: 1
        } as SecuritySettings);
    }
  }

  /**
   * Check if a provider has an API key in PropertyTree
   */
  private async hasApiKeyForProvider(llmName: string): Promise<boolean> {
    const settings = await this.getValue('llm');
    const security = await this.getValue('security');
    const provider = settings?.providers?.[llmName];
    return provider?.type !== 'local' ? !!security?.apiKeys?.[provider.type]?.key : false;
  }

  /**
   * Get settings from versioned storage by provider name
   */
  public async getVersionedSettings(provider: { llmName: string } | undefined): Promise<LLMSettings | undefined> {
    if (!provider?.llmName) return undefined;

    try {
        // Get current settings to determine provider type
        const settings = await this.getValue('llm');
        const currentProvider = settings?.providers?.[provider.llmName];
        if (!currentProvider) return undefined;

        // Get from versioned storage using ID object
        const result = await getObjectByIdObj<{ $type$: 'LLMSettings', llmName: string }>({ 
            $type$: 'LLMSettings', 
            llmName: provider.llmName 
        });

        if (!result?.obj) {
            return undefined;
        }

        // Compute hasApiKey from PropertyTree
        const hasApiKey = await this.hasApiKeyForProvider(provider.llmName);

        // Return settings with computed hasApiKey
        return {
            ...result.obj,
            hasApiKey
        };
    } catch (e) {
        console.error('Failed to get versioned settings:', e);
        return undefined;
    }
  }
}
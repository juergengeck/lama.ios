import type { Settings, LLMSettingsGroup, ProfileSettings, ProfileStatus, ProfileStatusType } from './types';
import { DEFAULT_SETTINGS } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import { LLMSettingsRecipe } from '../recipes/llm';
import { ProviderRegistry } from '@src/models/llm/providers/config';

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
 * 1. API Keys (Secure)
 *    - Stored in Secure Store via PropertyTree
 *    - Never stored in versioned storage/merkle tree
 *    - Accessed through security settings
 *    - Keeps credentials secure and out of audit trail
 * 
 * 2. API Key Owner Information (Auditable)
 *    - Stored in versioned storage/merkle tree
 *    - Part of the audit trail
 *    - Documents ownership of API keys
 *    - Non-functional but important for accountability
 * 
 * This separation ensures:
 * - Credentials remain secure
 * - Ownership is tracked and auditable
 * - No sensitive data in merkle tree
 * - Clear accountability for API key usage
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
   * 1. API Key (if provided)
   *    - Stored securely in PropertyTree -> Settings Store -> Secure Store
   *    - Never included in versioned storage
   *    - Kept separate from audit trail
   * 
   * 2. Provider Settings
   *    - Basic settings stored in PropertyTree for quick access
   *    - Full settings (including owner info) stored in versioned storage
   *    - Owner email included in audit trail but API key is not
   */
  public async storeProviderConfig(type: LLMSettings['type'], config: LLMSettings): Promise<void> {
    try {
      console.log('[SettingsManager] Storing provider config for type:', type);

      // Update settings in PropertyTree
      const settings = await this.getValue('llm') || { 
        $type$: 'Settings.llm',
        providers: {},
        summaryConfig: {
          enabled: false,
          maxLength: 500
        }
      };
      
      // Ensure capabilities is properly typed and never undefined
      const capabilities: LLMCapability[] = config.capabilities || ['chat', 'inference'];
      
      // Create provider object for PropertyTree
      // Note: API key is handled separately in security settings
      const updatedProvider: LLMSettings = {
        $type$: 'LLMSettings',
        type,
        llmName: config.llmName || type,
        enabled: config.enabled ?? false,
        capabilities,
        maxTokens: config.maxTokens || 4096,
        temperature: config.temperature || 0.7,
        lastUpdated: Date.now(),
        email: config.email || '',
        organization: config.organization || '',
        endpoint: config.endpoint || '',
        modelPath: config.modelPath || '',
        threads: config.threads,
        backend: config.backend,
        batchSize: config.batchSize,
        // Store owner info for audit purposes
        apiKeyOwner: config.apiKeyOwner || config.email || ''
      };
      
      settings.providers = {
        ...settings.providers,
        [type]: updatedProvider
      };
      
      // Store in PropertyTree for quick access
      await this.setValue('llm', settings);
      console.log('[SettingsManager] Successfully stored config');
      
      // Create version for audit trail
      // Note: This version includes owner info but NOT the API key
      const versionedSettings: LLMSettings = {
        $type$: 'LLMSettings',
        type,
        llmName: config.llmName || type,
        enabled: config.enabled ?? false,
        capabilities,
        maxTokens: config.maxTokens || 4096,
        temperature: config.temperature || 0.7,
        lastUpdated: Date.now(),
        // Include owner email in audit trail for accountability
        apiKeyOwner: config.apiKeyOwner || config.email || '',
        email: config.email || '',
        organization: config.organization || '',
        endpoint: config.endpoint || '',
        modelPath: config.modelPath || ''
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
   * Get settings value by key
   */
  public async getValue<K extends keyof Settings>(key: K): Promise<Settings[K] | undefined> {
    try {
      // Check cache first
      if (this.cache.has(key)) {
        const cachedValue = this.cache.get(key);
        console.log(`[SettingsManager] Retrieved ${key} from cache:`, 
          key === 'security' || (key === 'llm' && this.isLLMSettings(cachedValue)) 
            ? { type: 'sensitive-data' }
            : cachedValue
        );
        return cachedValue as Settings[K];
      }

      // Get from PropertyTree
      const value = await this.propertyTree.getValue(key);
      if (!value) {
        console.log(`[SettingsManager] No value found in PropertyTree for key: ${key}`);
        return undefined;
      }

      // Parse stored JSON
      const parsed = JSON.parse(value);
      
      // Log based on data sensitivity
      if (key === 'security') {
        console.log('[SettingsManager] Retrieved security settings:', {
          hasApiKeys: !!parsed.apiKeys,
          providers: parsed.apiKeys ? Object.keys(parsed.apiKeys) : [],
          lastUpdated: Object.values(parsed.apiKeys || {}).map((k: any) => k.lastUpdated)
        });
      } else if (key === 'llm' && this.isLLMSettings(parsed)) {
        console.log('[SettingsManager] Retrieved LLM settings:', {
          providers: Object.keys(parsed.providers || {}),
          providerDetails: Object.entries(parsed.providers || {}).map(([id, p]: [string, any]) => ({
            id,
            llmName: p.llmName,
            enabled: p.enabled,
            hasEmail: !!p.email,
            hasApiKey: !!p.apiKey,
            lastUpdated: p.lastUpdated
          }))
        });
      } else {
        console.log(`[SettingsManager] Retrieved ${key} from PropertyTree:`, parsed);
      }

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
      // Log based on data sensitivity
      if (key === 'security') {
        console.log('[SettingsManager] Setting security settings:', {
          hasApiKeys: !!(value as any).apiKeys,
          providers: Object.keys((value as any).apiKeys || {}),
          lastUpdated: Object.values((value as any).apiKeys || {}).map((k: any) => k.lastUpdated)
        });
      } else if (key === 'llm' && this.isLLMSettings(value)) {
        console.log('[SettingsManager] Setting LLM settings:', {
          providers: Object.keys(value.providers || {}),
          providerDetails: Object.entries(value.providers || {}).map(([id, p]: [string, any]) => ({
            id,
            llmName: p.llmName,
            enabled: p.enabled,
            hasEmail: !!p.email,
            hasApiKey: !!p.apiKey,
            lastUpdated: p.lastUpdated
          }))
        });
      } else {
        console.log(`[SettingsManager] Setting value for key:`, key, value);
      }

      // Validate system settings
      if (key === 'system') {
        const systemSettings = value as Settings['system'];
        if (!systemSettings.$type$ || systemSettings.$type$ !== 'Settings.system') {
          throw new Error('Invalid system settings format');
        }
        // Ensure darkMode is a boolean
        value = {
          ...systemSettings,
          $type$: 'Settings.system' as const,
          darkMode: Boolean(systemSettings.darkMode)
        } as Settings[K];
      }

      // Clear cache before updating
      this.cache.delete(key);

      // Store as JSON string
      const jsonValue = JSON.stringify(value);
      console.log(`[SettingsManager] Storing ${key} in PropertyTree, byte length:`, jsonValue.length);
      
      await this.propertyTree.setValue(key, jsonValue);
      
      // Update cache with the new value
      this.cache.set(key, value);
      
      // Notify listeners immediately
      this.onSettingsUpdated.emit(key);
      
      console.log(`[SettingsManager] Successfully stored ${key} in PropertyTree`);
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
   * Initialize security settings with defaults
   */
  private async initializeSecurityWithDefaults(): Promise<void> {
    await this.setValue('security', {
        $type$: 'Settings.security',
        apiKeys: {}
    });
  }

  /**
   * Initialize LLM settings with defaults
   * 
   * Storage Handling:
   * 1. API Keys
   *    - Retrieved from security settings (PropertyTree -> Secure Store)
   *    - Preserved during initialization
   *    - Never stored in versioned storage
   * 
   * 2. Owner Information
   *    - Retrieved from existing LLM settings
   *    - Preserved for audit trail
   *    - Stored in both PropertyTree and versioned storage
   */
  private async initializeLLMWithDefaults(): Promise<void> {
    const registry = ProviderRegistry.getInstance();
    const defaultConfigs = registry.getOrderedDefaultSettings();
    const providers: Record<string, LLMSettings> = {};
    
    // Get existing settings to preserve both API keys and owner info
    // - Security settings contain API keys (in Secure Store)
    // - LLM settings contain owner info (in versioned storage)
    const security = await this.getValue('security');
    const existingLLMSettings = await this.getValue('llm');
    
    for (const config of defaultConfigs) {
        // Get API key from secure storage
        const apiKey = security?.apiKeys?.[config.type]?.apiKey;
        // Get existing provider settings including owner info
        const existingProvider = existingLLMSettings?.providers?.[config.type];
        
        providers[config.type] = {
            $type$: 'LLMSettings',
            type: config.type,
            llmName: existingProvider?.llmName || config.llmName,
            enabled: existingProvider?.enabled || false,
            capabilities: existingProvider?.capabilities || config.capabilities || ['chat', 'inference'],
            maxTokens: existingProvider?.maxTokens || config.maxTokens,
            temperature: existingProvider?.temperature || config.temperature,
            lastUpdated: Date.now(),
            // Preserve owner info for audit trail
            apiKeyOwner: existingProvider?.apiKeyOwner || config.apiKeyOwner || config.email || '',
            email: existingProvider?.email || config.email || '',
            organization: existingProvider?.organization || config.organization || '',
            endpoint: existingProvider?.endpoint || config.endpoint || '',
            modelPath: existingProvider?.modelPath || config.modelPath || '',
            threads: existingProvider?.threads || config.threads,
            backend: existingProvider?.backend || config.backend,
            batchSize: existingProvider?.batchSize || config.batchSize,
            // Include API key from secure storage if available
            apiKey
        };
    }
    
    // Store complete settings
    // - API keys will be handled by PropertyTree -> Secure Store
    // - Owner info will be included in versioned storage
    await this.setValue('llm', {
        $type$: 'Settings.llm',
        providers,
        summaryConfig: existingLLMSettings?.summaryConfig || {
            enabled: false,
            maxLength: 500
        }
    });
  }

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
}
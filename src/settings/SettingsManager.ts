import type { Settings, LLMSettingsGroup } from './types';
import { DEFAULT_SETTINGS } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import { LLMSettingsRecipe } from '../recipes/llm';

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
 * Uses PropertyTreeStore which handles secure storage internally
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
   * Initialize all settings once instance is ready
   */
  public async initialize(): Promise<void> {
    try {
      // Initialize settings with defaults if not present
      const initPromises = Object.keys(DEFAULT_SETTINGS).map(async (key) => {
        const value = await this.getValue(key as keyof Settings);
        if (!value) {
          console.log(`[SettingsManager] Initializing ${key} with defaults`);
          
          if (key === 'llm') {
            // Special handling for LLM settings to preserve existing provider configs
            const rawValue = await this.propertyTree.getValue('llm');
            let existingSettings: Settings['llm'] | undefined;
            
            try {
              const parsed = rawValue ? JSON.parse(rawValue) : undefined;
              if (parsed && parsed.$type$ === 'Settings.llm' && 'providers' in parsed) {
                existingSettings = parsed as Settings['llm'];
              }
            } catch (error) {
              console.warn('[SettingsManager] Failed to parse existing LLM settings:', error);
            }
            
            // Get default LLM settings
            const defaultSettings = DEFAULT_SETTINGS['llm'] as Settings['llm'];
            
            // Create new settings object with validated providers
            const providers = existingSettings?.providers || defaultSettings.providers;
            const validatedProviders: Settings['llm']['providers'] = {};
            
            for (const [key, provider] of Object.entries(providers)) {
              // Ensure capabilities is always defined with proper type
              const capabilities: LLMCapability[] = (provider.capabilities || ['chat', 'inference']).map(cap => {
                if (this.isValidCapability(cap)) {
                  return cap;
                }
                return 'chat' as const;
              });
              
              // Create a properly typed provider object
              validatedProviders[key] = {
                $type$: 'LLMSettings',
                type: provider.type,
                llmName: provider.llmName,
                enabled: provider.enabled ?? false,
                capabilities,
                maxTokens: provider.maxTokens,
                temperature: provider.temperature,
                lastUpdated: provider.lastUpdated,
                apiKey: provider.apiKey,
                email: provider.email,
                organization: provider.organization,
                endpoint: provider.endpoint,
                modelPath: provider.modelPath,
                threads: provider.threads,
                backend: provider.backend as 'llama' | 'gguf' | 'onnx' | undefined,
                batchSize: provider.batchSize
              };
            }
            
            const newSettings: Settings['llm'] = {
              $type$: 'Settings.llm',
              providers: validatedProviders,
              summaryConfig: defaultSettings.summaryConfig
            };
            
            await this.setValue('llm', newSettings);
          } else if (key === 'system') {
            // Special handling for system settings to ensure proper initialization
            const rawValue = await this.propertyTree.getValue('system');
            let existingSettings: Settings['system'] | undefined;
            
            try {
              const parsed = rawValue ? JSON.parse(rawValue) : undefined;
              if (parsed && parsed.$type$ === 'Settings.system') {
                existingSettings = parsed as Settings['system'];
              }
            } catch (error) {
              console.warn('[SettingsManager] Failed to parse existing system settings:', error);
            }
            
            // Get default system settings
            const defaultSettings = DEFAULT_SETTINGS['system'];
            
            // Create new settings object preserving existing values if any
            const newSettings: Settings['system'] = {
              $type$: 'Settings.system',
              language: existingSettings?.language || defaultSettings.language,
              darkMode: existingSettings?.darkMode !== undefined ? Boolean(existingSettings.darkMode) : defaultSettings.darkMode
            };
            
            await this.setValue('system', newSettings);
          } else {
            // Store in property tree
            const defaultValue = DEFAULT_SETTINGS[key as keyof Settings];
            await this.setValue(key as keyof Settings, defaultValue);
          }
        }
      });

      await Promise.all(initPromises);
      this.initialized = true;
      console.log('[SettingsManager] Initialization complete');
    } catch (error) {
      console.error('[SettingsManager] Initialization failed:', error);
      this.onError.emit(error instanceof Error ? error : new Error('Initialization failed'));
      throw error;
    }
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
      
      const updatedProvider: Settings['llm']['providers'][string] = {
        $type$: 'LLMSettings',
        type,
        llmName: config.llmName || type,
        enabled: config.enabled ?? false,
        capabilities,
        maxTokens: config.maxTokens,
        temperature: config.temperature,
        lastUpdated: Date.now(),
        apiKey: config.apiKey,
        email: config.email,
        organization: config.organization,
        endpoint: config.endpoint,
        modelPath: config.modelPath,
        threads: config.threads,
        backend: config.backend,
        batchSize: config.batchSize
      };
      
      settings.providers = {
        ...settings.providers,
        [type]: updatedProvider
      };
      
      await this.setValue('llm', settings);
      console.log('[SettingsManager] Successfully stored config');
      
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
        return this.cache.get(key) as Settings[K];
      }

      // Get from PropertyTree
      const value = await this.propertyTree.getValue(key);
      if (!value) {
        return undefined;
      }

      // Parse stored JSON
      const parsed = JSON.parse(value);
      
      // Don't log sensitive data
      if (key === 'security' || (key === 'llm' && this.isLLMSettings(parsed))) {
        console.log('[SettingsManager] Got security/provider settings (contents hidden)');
      } else {
        console.log('[SettingsManager] Got value for key:', key, parsed);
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
      // Don't log sensitive data
      if (key === 'security' || (key === 'llm' && this.isLLMSettings(value))) {
        console.log('[SettingsManager] Setting security/provider settings (contents hidden)');
      } else {
        console.log('[SettingsManager] Setting value for key:', key, value);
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
      await this.propertyTree.setValue(key, JSON.stringify(value));
      
      // Update cache with the new value
      this.cache.set(key, value);
      
      // Notify listeners immediately
      this.onSettingsUpdated.emit(key);
      
      console.log(`[SettingsManager] Successfully set value for key: ${key}`);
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
}
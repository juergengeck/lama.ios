import { Settings, SecureSettings, PropertyTreeSettings, DEFAULT_SETTINGS } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE } from './constants';
import { storeVersionedObject, getObjectByIdObj, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { LLMSettings } from '../types/llm';
import { ProviderRegistry } from '../providers/llm/config';

/**
 * Core settings manager that handles all application settings
 * Uses:
 * - SecureStore for sensitive data (API keys)
 * - Versioned Objects for all other settings
 */
export class SettingsManager {
  // Events
  public readonly onSettingsUpdated = new OEvent<(key: keyof Settings) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  private readonly propertyTree: PropertyTreeStore;
  private initialized = false;

  constructor(propertyTreeStore: PropertyTreeStore) {
    this.propertyTree = propertyTreeStore;
  }

  /**
   * Initialize core settings with defaults if not present
   * This is called early in the boot process
   */
  public async initializeCore(): Promise<void> {
    if (this.initialized) return;

    try {
      // Load current values
      const [storedLanguage, storedDarkMode] = await Promise.all([
        SecureStore.getItemAsync(SECURE_STORE.KEYS.LANGUAGE),
        SecureStore.getItemAsync(SECURE_STORE.KEYS.DARK_MODE)
      ]);

      // Initialize with defaults if not present
      const initPromises: Promise<void>[] = [];
      
      if (!storedLanguage) {
        initPromises.push(
          SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, DEFAULT_SETTINGS.system.language)
        );
      }
      
      if (storedDarkMode === null) {
        initPromises.push(
          SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(DEFAULT_SETTINGS.system.darkMode))
        );
      }

      await Promise.all(initPromises);
      this.initialized = true;
      this.onSettingsUpdated.emit('system');
    } catch (error) {
      console.error('[SettingsManager] Core initialization failed:', error);
      this.onError.emit(error instanceof Error ? error : new Error('Core initialization failed'));
      throw error;
    }
  }

  /**
   * Initialize all other settings once instance is ready
   * This is called after login when PropertyTree is available
   */
  public async initialize(): Promise<void> {
    try {
      // Initialize settings with defaults if not present
      const initPromises = Object.keys(DEFAULT_SETTINGS).map(async (key) => {
        if (key === 'system' || key === 'security' || key === 'llm') return;
        
        const value = await this.getValue(key as keyof Settings);
        if (!value) {
          const defaultValue = {
            ...DEFAULT_SETTINGS[key as keyof Settings],
            $type$: `Settings.${key}`,
            $version$: 1
          };
          await storeVersionedObject(defaultValue);
        }
      });

      await Promise.all(initPromises);
    } catch (error) {
      console.error('[SettingsManager] Initialization failed:', error);
      this.onError.emit(error instanceof Error ? error : new Error('Initialization failed'));
      throw error;
    }
  }

  /**
   * Store a provider configuration as a versioned object
   */
  public async storeProviderConfig(providerId: string, config: LLMSettings): Promise<void> {
    try {
      // Store API key in SecureStore
      if (config.apiKey) {
        const securitySettings = await this.getValue('security') || { apiKeys: {}, version: 1 };
        await this.setValue('security', {
          ...securitySettings,
          apiKeys: {
            ...securitySettings.apiKeys,
            [providerId]: {
              apiKey: config.apiKey,
              lastUpdated: Date.now()
            }
          }
        });
      }

      // Store config in versioned object storage, removing only the API key
      const configToStore: LLMSettings = {
        ...config,
        $type$: 'LLMSettings',
        name: providerId,
        apiKey: undefined
      };

      // Store as versioned object
      await storeVersionedObject(configToStore);
      
      this.onSettingsUpdated.emit('security');
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to store provider config: ${providerId}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Get a provider configuration with API key merged from secure storage
   */
  public async getProviderConfig(providerId: string): Promise<LLMSettings | null> {
    try {
      // Get base config from versioned storage
      const stored = await getObjectByIdObj({
        $type$: 'LLMSettings',
        name: providerId
      });

      if (!stored?.obj) {
        return null;
      }

      // Get API key from secure storage
      const security = await this.getValue('security');
      const sensitiveData = security?.apiKeys?.[providerId];

      // Merge configurations
      return {
        ...stored.obj as LLMSettings,
        ...(sensitiveData?.apiKey && { apiKey: sensitiveData.apiKey })
      };
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to get provider config: ${providerId}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Get a setting value with type safety
   */
  async getValue<K extends keyof Settings>(key: K): Promise<Settings[K]> {
    try {
      if (key === 'system') {
        const [language, darkMode] = await Promise.all([
          SecureStore.getItemAsync(SECURE_STORE.KEYS.LANGUAGE),
          SecureStore.getItemAsync(SECURE_STORE.KEYS.DARK_MODE)
        ]);
        
        return {
          language: language || DEFAULT_SETTINGS.system.language,
          darkMode: darkMode === 'true',
          version: 1
        } as Settings[K];
      }

      if (key === 'security') {
        const apiKeys = await SecureStore.getItemAsync(SECURE_STORE.KEYS.API_KEYS);
        return {
          apiKeys: apiKeys ? JSON.parse(apiKeys) : {},
          version: 1
        } as Settings[K];
      }

      if (key === 'llm') {
        try {
          // Get all provider configs
          const registry = ProviderRegistry.getInstance();
          const providerConfigs = await Promise.all(
            registry.getProviderOrder().map(async (providerId) => {
              try {
                const config = await this.getProviderConfig(providerId);
                return [providerId, config] as const;
              } catch {
                return [providerId, null] as const;
              }
            })
          );

          return {
            providers: Object.fromEntries(
              providerConfigs.filter(([_, config]) => config !== null)
            ),
            version: 1
          } as Settings[K];
        } catch {
          return DEFAULT_SETTINGS.llm as Settings[K];
        }
      }

      // Get other settings by ID hash
      try {
        const idHash = await calculateIdHashOfObj({
          $type$: `Settings.${key}`,
          name: key
        });

        const stored = await getObjectByIdHash(idHash);
        return stored?.obj as Settings[K] || DEFAULT_SETTINGS[key];
      } catch {
        return DEFAULT_SETTINGS[key];
      }
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to get setting: ${String(key)}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Set a setting value with type safety
   */
  async setValue<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
    try {
      if (key === 'system') {
        const system = value as Settings['system'];
        await Promise.all([
          SecureStore.setItemAsync(SECURE_STORE.KEYS.LANGUAGE, system.language),
          SecureStore.setItemAsync(SECURE_STORE.KEYS.DARK_MODE, String(system.darkMode))
        ]);
      } else if (key === 'security') {
        const security = value as Settings['security'];
        await SecureStore.setItemAsync(SECURE_STORE.KEYS.API_KEYS, JSON.stringify(security.apiKeys));
      } else if (key === 'llm') {
        // For LLM settings, store each provider configuration separately
        const llmSettings = value as Settings['llm'];
        
        // Store each provider config
        const storePromises = Object.entries(llmSettings.providers).map(([providerId, config]) => 
          this.storeProviderConfig(providerId, config)
        );
        
        await Promise.all(storePromises);
      } else {
        // Store other settings as versioned objects
        const versionedValue = {
          ...value,
          $type$: `Settings.${key}`,
          $version$: 1
        };
        await storeVersionedObject(versionedValue);
      }

      this.onSettingsUpdated.emit(key);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to set setting: ${String(key)}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Delete a setting value
   * Note: Core settings cannot be deleted, only reset to defaults
   */
  async deleteSetting(key: keyof Settings): Promise<void> {
    try {
      if (key === 'system' || key === 'security') {
        await this.setValue(key, DEFAULT_SETTINGS[key]);
      } else {
        // Store default value as new version
        const defaultValue = {
          $type$: `Settings.${key}`,
          $version$: 1
        };
        await storeVersionedObject(defaultValue);
      }
      this.onSettingsUpdated.emit(key);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to delete setting: ${String(key)}`);
      this.onError.emit(err);
      throw error;
    }
  }

  /**
   * Get a secure setting value
   * @param key The secure setting key
   */
  public async getSecureValue(key: keyof typeof SECURE_STORE.KEYS): Promise<string | null> {
    return SecureStore.getItemAsync(SECURE_STORE.KEYS[key]);
  }

  /**
   * Set a secure setting value
   * @param key The secure setting key
   * @param value The value to set
   */
  public async setSecureValue(key: keyof typeof SECURE_STORE.KEYS, value: string): Promise<void> {
    await SecureStore.setItemAsync(SECURE_STORE.KEYS[key], value);
    
    // Map secure store keys to settings keys for event emission
    const settingsKeyMap: Record<keyof typeof SECURE_STORE.KEYS, keyof Settings> = {
        API_KEYS: 'security',
        LANGUAGE: 'system',
        DARK_MODE: 'system'
    };
    
    this.onSettingsUpdated.emit(settingsKeyMap[key]);
  }
}
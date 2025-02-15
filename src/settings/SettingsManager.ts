import { Settings, SecureSettings, PropertyTreeSettings, DEFAULT_SETTINGS } from './types';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE } from './constants';
import { storeVersionedObject, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { LLMSettings } from '@src/recipes/llm-types';

/**
 * Core settings manager that handles all application settings
 * Uses:
 * - SecureStore for boot-time critical settings
 * - PropertyTree for simple runtime settings
 * - Versioned Objects for complex objects (LLM providers etc)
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
      // Initialize PropertyTree settings with defaults if not present
      const initPromises = ['profile', 'audio'].map(async (key) => {
        const value = await this.getValue(key as keyof Settings);
        if (!value) {
          await this.setValue(key as keyof Settings, DEFAULT_SETTINGS[key as keyof Settings]);
        }
      });

      // Special handling for AI settings to ensure providers are initialized
      const ai = await this.getValue('ai');
      if (!ai || !ai.providers || Object.keys(ai.providers).length === 0) {
        console.log('[SettingsManager] Initializing default AI providers');
        await this.setValue('ai', DEFAULT_SETTINGS.ai);
      }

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
      // Calculate ID hash based on provider ID
      const idHash = calculateIdHashOfObj({
        $type$: 'LLMProviderConfig',
        name: providerId
      });

      // Ensure config has correct ID
      const configToStore: LLMSettings = {
        ...config,
        $type$: 'LLMSettings',
        name: providerId
      };

      // Store as versioned object
      await storeVersionedObject(configToStore);
      
      // Update settings
      const currentAi = await this.getValue('ai');
      if (currentAi) {
        await this.setValue('ai', {
          ...currentAi,
          providers: {
            ...currentAi.providers,
            [providerId]: configToStore
          }
        });
      }

      this.onSettingsUpdated.emit('ai');
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to store provider config: ${providerId}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Get a provider configuration from versioned object storage
   */
  public async getProviderConfig(providerId: string): Promise<LLMSettings> {
    try {
      // Calculate ID hash based on provider ID
      const idHash = calculateIdHashOfObj({
        $type$: 'LLMProviderConfig',
        name: providerId
      });

      // Get object by ID hash
      const stored = await getObjectByIdObj({
        $type$: 'LLMProviderConfig',
        id: idHash
      });

      if (!stored?.obj) {
        throw new Error(`Provider config not found: ${providerId}`);
      }

      return stored.obj as LLMSettings;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(`Failed to get provider config: ${providerId}`);
      this.onError.emit(err);
      throw err;
    }
  }

  /**
   * Get a setting value with type safety
   */
  async getValue<K extends keyof Settings>(key: K): Promise<Settings[K] | null> {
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

      const value = await this.propertyTree.getValue(key);
      return value ? JSON.parse(value) : null;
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
      } else {
        await this.propertyTree.setValue(key, JSON.stringify(value));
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
        await this.propertyTree.setValue(key, '');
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
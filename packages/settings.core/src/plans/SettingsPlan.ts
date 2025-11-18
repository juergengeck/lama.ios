/**
 * SettingsPlan - Platform-agnostic settings management
 *
 * This plan provides a unified API for settings across all platforms.
 * It uses dependency injection for storage, allowing each platform to
 * provide its own storage implementation.
 */

import type {
  Settings,
  SettingsKey,
  SettingsCategoryKey,
  SettingsStorage,
  SettingsUpdate,
  SettingsEvent,
  SettingsEventListener,
} from '../types/settings.js';
import { DEFAULT_SETTINGS, mergeWithDefaults, validateSettings } from '../utils/defaults.js';

/**
 * SettingsPlan request/response types
 */
export interface GetSettingRequest<K extends SettingsKey = SettingsKey> {
  category: K;
  key: SettingsCategoryKey<K>;
}

export interface GetSettingResponse<K extends SettingsKey = SettingsKey> {
  value: Settings[K][SettingsCategoryKey<K>];
}

export interface SetSettingRequest<K extends SettingsKey = SettingsKey> {
  category: K;
  key: SettingsCategoryKey<K>;
  value: Settings[K][SettingsCategoryKey<K>];
}

export interface SetSettingResponse {
  success: boolean;
  error?: string;
}

export interface GetCategoryRequest<K extends SettingsKey = SettingsKey> {
  category: K;
}

export interface GetCategoryResponse<K extends SettingsKey = SettingsKey> {
  settings: Settings[K];
}

export interface SetCategoryRequest<K extends SettingsKey = SettingsKey> {
  category: K;
  settings: Settings[K];
}

export interface SetCategoryResponse {
  success: boolean;
  error?: string;
}

export interface GetAllSettingsRequest {}

export interface GetAllSettingsResponse {
  settings: Settings;
}

export interface SetAllSettingsRequest {
  settings: Settings;
}

export interface SetAllSettingsResponse {
  success: boolean;
  error?: string;
}

export interface ResetSettingsRequest {
  category?: SettingsKey;
}

export interface ResetSettingsResponse {
  success: boolean;
}

/**
 * SettingsPlan implementation
 */
export class SettingsPlan {
  private storage: SettingsStorage;
  private cache: Settings | null = null;
  private eventListeners: Set<SettingsEventListener> = new Set();

  /**
   * Create a new SettingsPlan
   * @param storage Platform-specific storage implementation
   */
  constructor(storage: SettingsStorage) {
    this.storage = storage;
  }

  /**
   * Initialize settings (load from storage)
   */
  async init(): Promise<void> {
    console.log('[SettingsPlan] Initializing...');
    try {
      const stored = await this.storage.getAll();

      if (stored) {
        // Merge with defaults to ensure all fields are present
        this.cache = mergeWithDefaults(stored);
        console.log('[SettingsPlan] Loaded settings from storage');
      } else {
        // Use defaults
        this.cache = DEFAULT_SETTINGS;
        console.log('[SettingsPlan] Using default settings');

        // Save defaults to storage
        await this.storage.setAll(this.cache);
      }

      this.emitEvent({ type: 'loaded' });
    } catch (error) {
      console.error('[SettingsPlan] Failed to initialize:', error);
      // Fall back to defaults
      this.cache = DEFAULT_SETTINGS;
    }
  }

  /**
   * Get a single setting value
   */
  async getSetting<K extends SettingsKey>(
    request: GetSettingRequest<K>
  ): Promise<GetSettingResponse<K>> {
    const { category, key } = request;

    // Try cache first
    if (this.cache) {
      return { value: this.cache[category][key] };
    }

    // Fall back to storage
    try {
      const value = await this.storage.get(category, key);
      if (value !== null) {
        return { value } as GetSettingResponse<K>;
      }
    } catch (error) {
      console.error('[SettingsPlan] Failed to get setting:', error);
    }

    // Fall back to default
    return { value: DEFAULT_SETTINGS[category][key] };
  }

  /**
   * Set a single setting value
   */
  async setSetting<K extends SettingsKey>(
    request: SetSettingRequest<K>
  ): Promise<SetSettingResponse> {
    const { category, key, value } = request;

    try {
      // Validate the setting
      const validationErrors = validateSettings({
        [category]: { [key]: value },
      } as Partial<Settings>);

      if (validationErrors) {
        return {
          success: false,
          error: validationErrors.join(', '),
        };
      }

      const oldValue = this.cache ? this.cache[category][key] : undefined;

      // Update storage
      await this.storage.set(category, key, value);

      // Update cache
      if (this.cache) {
        this.cache[category][key] = value;
      }

      // Emit event
      this.emitEvent({
        type: 'changed',
        category,
        key,
        value,
        oldValue,
      } as unknown as SettingsEvent);

      return { success: true };
    } catch (error) {
      console.error('[SettingsPlan] Failed to set setting:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get all settings for a category
   */
  async getCategory<K extends SettingsKey>(
    request: GetCategoryRequest<K>
  ): Promise<GetCategoryResponse<K>> {
    const { category } = request;

    // Try cache first
    if (this.cache) {
      return { settings: this.cache[category] };
    }

    // Fall back to storage
    try {
      const settings = await this.storage.getCategory(category);
      if (settings) {
        return { settings };
      }
    } catch (error) {
      console.error('[SettingsPlan] Failed to get category:', error);
    }

    // Fall back to defaults
    return { settings: DEFAULT_SETTINGS[category] };
  }

  /**
   * Set all settings for a category
   */
  async setCategory<K extends SettingsKey>(
    request: SetCategoryRequest<K>
  ): Promise<SetCategoryResponse> {
    const { category, settings } = request;

    try {
      // Validate the category settings
      const validationErrors = validateSettings({
        [category]: settings,
      } as Partial<Settings>);

      if (validationErrors) {
        return {
          success: false,
          error: validationErrors.join(', '),
        };
      }

      // Update storage
      await this.storage.setCategory(category, settings);

      // Update cache
      if (this.cache) {
        this.cache[category] = settings;
      }

      // Emit event
      this.emitEvent({
        type: 'changed',
        category,
      });

      return { success: true };
    } catch (error) {
      console.error('[SettingsPlan] Failed to set category:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get all settings
   */
  async getAllSettings(request: GetAllSettingsRequest): Promise<GetAllSettingsResponse> {
    // Try cache first
    if (this.cache) {
      return { settings: this.cache };
    }

    // Fall back to storage
    try {
      const settings = await this.storage.getAll();
      if (settings) {
        this.cache = mergeWithDefaults(settings);
        return { settings: this.cache };
      }
    } catch (error) {
      console.error('[SettingsPlan] Failed to get all settings:', error);
    }

    // Fall back to defaults
    return { settings: DEFAULT_SETTINGS };
  }

  /**
   * Set all settings
   */
  async setAllSettings(request: SetAllSettingsRequest): Promise<SetAllSettingsResponse> {
    const { settings } = request;

    try {
      // Validate all settings
      const validationErrors = validateSettings(settings);
      if (validationErrors) {
        return {
          success: false,
          error: validationErrors.join(', '),
        };
      }

      // Update storage
      await this.storage.setAll(settings);

      // Update cache
      this.cache = settings;

      // Emit event
      this.emitEvent({ type: 'changed' });

      return { success: true };
    } catch (error) {
      console.error('[SettingsPlan] Failed to set all settings:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Reset settings to defaults
   */
  async resetSettings(request: ResetSettingsRequest): Promise<ResetSettingsResponse> {
    const { category } = request;

    try {
      if (category) {
        // Reset single category
        const defaults = DEFAULT_SETTINGS[category];
        await this.storage.setCategory(category, defaults as any);
        if (this.cache) {
          (this.cache[category] as any) = defaults;
        }
      } else {
        // Reset all
        await this.storage.setAll(DEFAULT_SETTINGS);
        this.cache = DEFAULT_SETTINGS;
      }

      this.emitEvent({ type: 'reset', category });
      return { success: true };
    } catch (error) {
      console.error('[SettingsPlan] Failed to reset settings:', error);
      return { success: false };
    }
  }

  /**
   * Subscribe to settings events
   */
  addEventListener(listener: SettingsEventListener): () => void {
    this.eventListeners.add(listener);

    // Return unsubscribe function
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  /**
   * Emit a settings event to all listeners
   */
  private emitEvent(event: SettingsEvent): void {
    this.eventListeners.forEach(listener => {
      try {
        listener(event);
      } catch (error) {
        console.error('[SettingsPlan] Event listener error:', error);
      }
    });
  }
}

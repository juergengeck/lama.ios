import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type { Settings } from './types';

/**
 * Adapter for PropertyTreeStore to provide type-safe access to settings
 */
export class PropertyTreeAdapter {
  constructor(private readonly propertyTree: PropertyTreeStore) {}

  /**
   * Get a setting value
   */
  async get<K extends keyof Settings>(key: K): Promise<string | null> {
    try {
      const value = await this.propertyTree.getValue(key);
      return value ? String(value) : null;
    } catch (error) {
      console.error(`[PropertyTreeAdapter] Failed to get setting ${String(key)}:`, error);
      throw error;
    }
  }

  /**
   * Set a setting value
   */
  async set<K extends keyof Settings>(key: K, value: string): Promise<void> {
    try {
      await this.propertyTree.setValue(key, value);
    } catch (error) {
      console.error(`[PropertyTreeAdapter] Failed to set setting ${String(key)}:`, error);
      throw error;
    }
  }

  /**
   * Delete a setting value
   */
  async delete<K extends keyof Settings>(key: K): Promise<void> {
    try {
      await this.propertyTree.setValue(key, '');
    } catch (error) {
      console.error(`[PropertyTreeAdapter] Failed to delete setting ${String(key)}:`, error);
      throw error;
    }
  }

  has(key: string): boolean {
    return this.propertyTree.hasValue(key);
  }

  clear(): void {
    // Not implemented in base class, no-op
    console.warn('[PropertyTreeAdapter] clear() not implemented');
  }
} 
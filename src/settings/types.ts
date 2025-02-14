import type { LLMProviderConfig } from '@src/recipes/llm-types';
import type { AISummaryConfig } from '@src/types/ai';
import { ProviderRegistry } from '@src/models/ai/providers/config';

/**
 * Settings types for the application
 * Split between secure storage and PropertyTree storage
 */

/**
 * Core settings that are loaded at boot time
 * These are stored in SecureStore for immediate access
 */
export interface SecureSettingsType {
  API_KEYS: Record<string, string>;
  LANGUAGE: string;
  DARK_MODE: string;
}

/**
 * Runtime settings that require PropertyTree
 * These are loaded after login
 */
export interface PropertyTreeSettingsType {
  system: {
    language: string;
    darkMode: boolean;
    version: number;
  };
  security: {
    apiKeys: Record<string, string>;
    version: number;
  };
  ai: {
    providers: Record<string, LLMProviderConfig>;
    summaryConfig: AISummaryConfig;
    version: number;
  };
  profile: {
    name: string;
    email: string;
    avatar: string;
    version: number;
  };
  audio: {
    enabled: boolean;
    volume: number;
    version: number;
  };
}

/**
 * Combined settings type
 */
export interface Settings {
  system: PropertyTreeSettingsType['system'];
  security: PropertyTreeSettingsType['security'];
  ai: PropertyTreeSettingsType['ai'];
}

// Initialize provider registry
const registry = ProviderRegistry.getInstance();
registry.initializeDefaultProviders();

/**
 * Default values for all settings
 */
export const DEFAULT_SETTINGS: Settings = {
  system: {
    language: 'en',
    darkMode: false,
    version: 1
  },
  security: {
    apiKeys: {},
    version: 1
  },
  ai: {
    providers: Object.fromEntries(
      registry.getProviders().map(provider => [
        provider.id,
        registry.createDefaultConfig(provider.id)!
      ])
    ),
    summaryConfig: {
      enabled: false,
      maxTokens: 4096,
      temperature: 0.7,
      topP: 1,
      frequencyPenalty: 0,
      presencePenalty: 0
    },
    version: 1
  }
};

/**
 * Settings that are stored in SecureStore for fast boot-time access
 */
export type SecureSettings = Pick<Settings, 'system' | 'security'>;

/**
 * Settings that are stored in PropertyTree
 */
export type PropertyTreeSettings = Omit<Settings, keyof SecureSettings>; 
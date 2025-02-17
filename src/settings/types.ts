import type { LLMSettings } from '@src/types/llm';
import { ProviderRegistry } from '@src/providers/llm/config';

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
 * System settings interface
 */
export interface SystemSettings {
  language: string;
  darkMode: boolean;
  version: number;
}

/**
 * Security settings interface
 */
export interface SecuritySettings {
  apiKeys: {
    [providerId: string]: {
      apiKey?: string;
      lastUpdated: number;
    };
  };
  version: number;
}

/**
 * LLM settings group interface
 */
export interface LLMSettingsGroup {
  providers: Record<string, LLMSettings>;
  summaryConfig?: {
    enabled: boolean;
    maxLength: number;
    version: number;
  };
  version: number;
}

/**
 * Runtime settings that require PropertyTree
 * These are loaded after login
 */
export interface PropertyTreeSettingsType {
  system: SystemSettings;
  security: SecuritySettings;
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
  llm: LLMSettingsGroup;
}

/**
 * Combined settings type
 */
export interface Settings {
  system: SystemSettings;
  security: SecuritySettings;
  llm: LLMSettingsGroup;
}

// Initialize provider registry
const registry = ProviderRegistry.getInstance();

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
  llm: {
    providers: {},  // Providers will be added only when configured by the user
    summaryConfig: {
      enabled: false,
      maxLength: 500,
      version: 1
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
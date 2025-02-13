import type { LLMProviderConfig, OpenAISettings, AnthropicSettings, LocalLLMSettings } from '@src/recipes/llm-types';
import type { LLMSummaryConfig } from '@src/types/llm';

/**
 * Settings types for the application
 * Split between secure storage and PropertyTree storage
 */

/**
 * Core settings that are loaded at boot time
 * These are stored in SecureStore for immediate access
 */
export interface SecureSettingsType {
  system: {
    language: string;
    darkMode: boolean;
    version: number;
  };
  security: {
    apiKeys: Record<string, string>;
    version: number;
  };
}

/**
 * Runtime settings that require PropertyTree
 * These are loaded after login
 */
export interface PropertyTreeSettingsType {
  ai: {
    providers: {
      [K in LLMProviderConfig['type']]?: {
        enabled: boolean;
        settings: K extends 'openai' ? OpenAISettings :
                 K extends 'anthropic' ? AnthropicSettings :
                 K extends 'local' ? LocalLLMSettings :
                 never;
      };
    };
    summaryConfig: LLMSummaryConfig;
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
export type Settings = SecureSettingsType & PropertyTreeSettingsType;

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
    providers: {
      openai: {
        enabled: true,
        settings: {
          model: 'gpt-3.5-turbo',
          temperature: 0.7,
          maxTokens: 2048,
          apiKey: '' // Will be populated from SecureStore
        }
      }
    },
    summaryConfig: {
      enabled: false,
      maxTokens: 100,
      temperature: 0.7,
      topP: 1,
      frequencyPenalty: 0,
      presencePenalty: 0
    },
    version: 1
  },
  profile: {
    name: '',
    email: '',
    avatar: '',
    version: 1
  },
  audio: {
    enabled: true,
    volume: 1,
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
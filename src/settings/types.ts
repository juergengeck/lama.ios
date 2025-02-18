import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import { ProviderRegistry } from '@src/models/llm/providers/config';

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
  $type$: 'Settings.system';
  language: string;
  darkMode: boolean;
}

/**
 * Security settings interface
 */
export interface SecuritySettings {
  $type$: 'Settings.security';
  apiKeys: {
    [providerId: string]: {
      apiKey?: string;
      lastUpdated: number;
    };
  };
}

/**
 * LLM settings group interface - only UI state
 */
export interface LLMSettingsGroup {
  $type$: 'Settings.llm';
  providers: Record<string, {
    $type$: 'LLMSettings';
    type: 'anthropic' | 'openai' | 'cloud' | 'local';
    llmName: string;
    enabled: boolean;
    capabilities: LLMCapability[];
    maxTokens: number;
    temperature: number;
    apiKey?: string;
    email?: string;
    organization?: string;
    endpoint?: string;
    modelPath?: string;
    threads?: number;
    backend?: 'llama' | 'gguf' | 'onnx';
    batchSize?: number;
    lastUpdated: number;
    apiKeyOwner: string;
  }>;
  summaryConfig?: {
    enabled: boolean;
    maxLength: number;
  };
}

/**
 * Runtime settings that require PropertyTree
 * These are loaded after login
 */
export interface PropertyTreeSettingsType {
  system: SystemSettings;
  security: SecuritySettings;
  profile: {
    $type$: 'Settings.profile';
    name: string;
    email: string;
    avatar: string;
  };
  audio: {
    enabled: boolean;
    volume: number;
  };
  llm: LLMSettingsGroup;
}

/**
 * Combined settings type
 */
export interface Settings {
  system: SystemSettings;
  security: SecuritySettings;
  profile: {
    $type$: 'Settings.profile';
    name: string;
    email: string;
    avatar: string;
  };
  llm: LLMSettingsGroup;
}

// Initialize provider registry
const registry = ProviderRegistry.getInstance();

/**
 * Default values for all settings
 */
export const DEFAULT_SETTINGS: Settings = {
  system: {
    $type$: 'Settings.system',
    language: 'en',
    darkMode: false
  },
  security: {
    $type$: 'Settings.security',
    apiKeys: {}
  },
  profile: {
    $type$: 'Settings.profile',
    name: '',
    email: '',
    avatar: ''
  },
  llm: {
    $type$: 'Settings.llm',
    providers: {
      anthropic: {
        $type$: 'LLMSettings',
        type: 'anthropic',
        llmName: 'claude-3-sonnet-20240229',
        enabled: false,
        capabilities: ['chat', 'inference', 'tool_calling', 'code'],
        maxTokens: 4096,
        temperature: 0.7,
        email: '',
        lastUpdated: Date.now(),
        apiKeyOwner: ''
      },
      openai: {
        $type$: 'LLMSettings',
        type: 'openai',
        llmName: 'gpt-4-turbo-preview',
        enabled: false,
        capabilities: ['chat', 'inference', 'tool_calling', 'code'],
        maxTokens: 4096,
        temperature: 0.7,
        organization: '',
        lastUpdated: Date.now(),
        apiKeyOwner: ''
      },
      cloud: {
        $type$: 'LLMSettings',
        type: 'cloud',
        llmName: 'cloud-default',
        enabled: false,
        capabilities: ['chat', 'inference'],
        maxTokens: 4096,
        temperature: 0.7,
        endpoint: '',
        lastUpdated: Date.now(),
        apiKeyOwner: ''
      },
      local: {
        $type$: 'LLMSettings',
        type: 'local',
        llmName: 'local-default',
        enabled: false,
        capabilities: ['chat', 'inference'],
        maxTokens: 2048,
        temperature: 0.7,
        modelPath: '',
        threads: 4,
        backend: 'llama',
        batchSize: 512,
        lastUpdated: Date.now(),
        apiKeyOwner: ''
      }
    },
    summaryConfig: {
      enabled: false,
      maxLength: 500
    }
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
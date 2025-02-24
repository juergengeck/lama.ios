import type { LLMSettings, LLMCapability } from '@src/recipes/llm';
import { ProviderRegistry } from '@src/models/llm/providers/config';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { DeviceSettingsGroup } from '@src/recipes/device';

export type { DeviceSettingsGroup };

/**
 * Settings types for the application
 * Split between PropertyTree secure storage and version store
 */

/**
 * Security settings interface
 * Stored in PropertyTree's secure storage
 */
export interface SecuritySettings {
  $type$: 'Settings.security';
  apiKeys: {
    [providerId: string]: {
      key: string;
      lastUpdated: number;
    };
  };
  version: number;
}

/**
 * LLM settings group interface
 * Runtime settings stored in property tree
 */
export interface LLMSettingsGroup {
  $type$: 'Settings.llm';
  providers: Record<string, LLMSettings>;
  summaryConfig?: {
    enabled: boolean;
    maxLength: number;
  };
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
 * Profile status types for consistent status management
 */
export type ProfileStatusType = 'app' | 'ai-assistant' | 'identity';

/**
 * Profile status interface for type safety
 */
export interface ProfileStatus {
    value: string;
    type: ProfileStatusType;
    timestamp: number;
}

/**
 * Profile settings interface
 */
export interface ProfileSettings {
    $type$: 'Settings.profile';
    name: string;
    email: string;
    avatar: string;
    status: ProfileStatus;
}

/**
 * Combined settings interface
 */
export interface Settings {
  system: SystemSettings;
  profile: ProfileSettings;
  llm: LLMSettingsGroup;
  security: SecuritySettings;
  device: DeviceSettingsGroup;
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
  profile: {
    $type$: 'Settings.profile',
    name: '',
    email: '',
    avatar: '',
    status: {
      value: '',
      type: 'app',
      timestamp: Date.now()
    }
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
        lastUpdated: Date.now(),
        organization: '',
        apiKeyOwner: '',
        hasApiKey: false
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
        apiKeyOwner: '',
        hasApiKey: false
      },
      huggingface: {
        $type$: 'LLMSettings',
        type: 'huggingface',
        llmName: 'mistralai/Mixtral-8x7B-Instruct-v0.1',
        enabled: false,
        capabilities: ['chat', 'inference'],
        maxTokens: 4096,
        temperature: 0.7,
        endpoint: '',
        lastUpdated: Date.now(),
        apiKeyOwner: '',
        hasApiKey: false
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
        apiKeyOwner: '',
        hasApiKey: false
      }
    },
    summaryConfig: {
      enabled: false,
      maxLength: 500
    }
  },
  security: {
    $type$: 'Settings.security',
    apiKeys: {} as SecuritySettings['apiKeys'],
    version: 1
  } as SecuritySettings,
  device: {
    $type$: 'Settings.device',
    devices: {},
    discoveryEnabled: true,  // Enable device discovery by default
    discoveryPort: 49497,  // Default discovery port - always use 49497
    autoConnect: false,
    defaultDataPresentation: {
      $type$: 'ESP32DataPresentation',
      format: 'json'
    }
  }
} as const;

/**
 * Settings that are stored in SecureStore for fast boot-time access
 */
export type SecureSettings = Pick<Settings, 'system'>;

/**
 * Settings that are stored in PropertyTree
 */
export type PropertyTreeSettings = Omit<Settings, keyof SecureSettings>; 
/**
 * Type-safe settings keys for accessing settings values
 */
export const SettingKeys = {
  system: {
    language: 'system.language',
    darkMode: 'system.darkMode',
    version: 'system.version'
  },
  security: {
    apiKeys: {
      anthropic: 'security.apiKeys.anthropic',
      huggingface: 'security.apiKeys.huggingface'
    }
  },
  ai: {
    providers: 'ai.providers',
    summary: 'ai.summary'
  }
} as const;

/**
 * Type representing all possible setting keys
 */
export type SettingKey = typeof SettingKeys;

/**
 * Helper type to get the value type for a given setting key
 */
export type SettingValue<K extends keyof SettingKey> = {
  [P in K]: unknown;
}[K]; 
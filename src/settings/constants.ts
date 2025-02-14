/**
 * Constants for settings management
 */

/**
 * Keys for secure storage
 */
export const SECURE_STORE = {
  KEYS: {
    API_KEYS: 'api_keys',
    LANGUAGE: 'language',
    DARK_MODE: 'dark_mode'
  }
} as const;

/**
 * Default summary configuration
 */
export const defaultSummaryConfig = {
  enabled: false,
  maxTokens: 4096,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0,
  version: 1
} as const; 
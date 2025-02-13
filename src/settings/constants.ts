import { APP_CONFIG } from '@src/config/app';
import type { Settings } from './types';

/**
 * Constants for secure storage keys
 */
export const SECURE_STORE = {
  PREFIX: 'lama.settings.',
  KEYS: {
    LANGUAGE: 'lama.settings.system.language',
    DARK_MODE: 'lama.settings.system.darkMode',
    API_KEYS: 'lama.settings.security.apiKeys'
  }
} as const;

export const defaultProviderConfigs: Settings['ai']['providers'] = {
  openai: {
    enabled: false,
    settings: {
      model: 'gpt-4',
      maxTokens: 4096,
      temperature: 0.7,
      apiKey: ''
    }
  },
  anthropic: {
    enabled: false,
    settings: {
      model: 'claude-3-sonnet',
      maxTokens: 4096,
      temperature: 0.7,
      email: '',
      apiKey: ''
    }
  }
};

export const defaultSummaryConfig: Settings['ai']['summaryConfig'] = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
}; 
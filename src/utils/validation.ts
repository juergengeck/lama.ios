import type { AIProviderConfig, AISummaryConfig } from '../types/ai.js';

interface ValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Validates local AI (Fullmoon) settings
 */
export function validateLocalAISettings(settings: Record<string, unknown>): ValidationResult {
  const { threads, batchSize, temperature } = settings;

  if (typeof threads !== 'undefined') {
    const threadCount = Number(threads);
    if (isNaN(threadCount) || threadCount < 1 || threadCount > 8) {
      return {
        isValid: false,
        error: 'Thread count must be between 1 and 8'
      };
    }
  }

  if (typeof batchSize !== 'undefined') {
    const size = Number(batchSize);
    if (isNaN(size) || size < 1 || size > 2048) {
      return {
        isValid: false,
        error: 'Batch size must be between 1 and 2048'
      };
    }
  }

  if (typeof temperature !== 'undefined') {
    const temp = Number(temperature);
    if (isNaN(temp) || temp < 0.1 || temp > 2.0) {
      return {
        isValid: false,
        error: 'Temperature must be between 0.1 and 2.0'
      };
    }
  }

  return { isValid: true };
}

/**
 * Validates cloud AI (Anthropic) settings
 */
export function validateCloudAISettings(settings: Record<string, unknown>): ValidationResult {
  const { apiKey, maxTokens, temperature } = settings;

  if (typeof apiKey !== 'undefined') {
    const key = String(apiKey).trim();
    if (!key.startsWith('sk-') || key.length < 32) {
      return {
        isValid: false,
        error: 'Invalid API key format'
      };
    }
  }

  if (typeof maxTokens !== 'undefined') {
    const tokens = Number(maxTokens);
    if (isNaN(tokens) || tokens < 1 || tokens > 4096) {
      return {
        isValid: false,
        error: 'Max tokens must be between 1 and 4096'
      };
    }
  }

  if (typeof temperature !== 'undefined') {
    const temp = Number(temperature);
    if (isNaN(temp) || temp < 0 || temp > 1) {
      return {
        isValid: false,
        error: 'Temperature must be between 0 and 1'
      };
    }
  }

  return { isValid: true };
}

/**
 * Validates summary settings
 */
export function validateSummarySettings(settings: Partial<AISummaryConfig>): ValidationResult {
  const { interval, maxLength } = settings;

  if (typeof interval !== 'undefined') {
    if (interval < 10 || interval > 1000) {
      return {
        isValid: false,
        error: 'Summary interval must be between 10 and 1000 messages'
      };
    }
  }

  if (typeof maxLength !== 'undefined') {
    if (maxLength < 100 || maxLength > 2000) {
      return {
        isValid: false,
        error: 'Summary length must be between 100 and 2000 characters'
      };
    }
  }

  return { isValid: true };
}

/**
 * Export settings to JSON string
 */
export function exportSettings(
  providerConfigs: Record<string, AIProviderConfig>,
  summaryConfig: AISummaryConfig
): string {
  return JSON.stringify({
    providers: providerConfigs,
    summary: summaryConfig
  }, null, 2);
}

/**
 * Import settings from JSON string
 */
export function importSettings(json: string): {
  providerConfigs: Record<string, AIProviderConfig>;
  summaryConfig: AISummaryConfig;
} {
  try {
    const data = JSON.parse(json);
    
    // Basic structure validation
    if (!data || typeof data !== 'object' || !data.providers || !data.summary) {
      throw new Error('Invalid settings format');
    }

    // Type guard for provider config
    const isProviderConfig = (value: unknown): value is AIProviderConfig => {
      return value !== null && 
        typeof value === 'object' &&
        'id' in value &&
        'settings' in value &&
        typeof (value as any).settings === 'object';
    };

    // Validate each provider's settings
    Object.entries(data.providers).forEach(([id, config]) => {
      if (!isProviderConfig(config)) {
        throw new Error(`Invalid provider config for ${id}`);
      }

      if (id === 'local') {
        const result = validateLocalAISettings(config.settings);
        if (!result.isValid) {
          throw new Error(`Invalid local AI settings: ${result.error}`);
        }
      } else if (id === 'cloud') {
        const result = validateCloudAISettings(config.settings);
        if (!result.isValid) {
          throw new Error(`Invalid cloud AI settings: ${result.error}`);
        }
      }
    });

    // Validate summary settings
    const summaryResult = validateSummarySettings(data.summary);
    if (!summaryResult.isValid) {
      throw new Error(`Invalid summary settings: ${summaryResult.error}`);
    }

    return data as {
      providerConfigs: Record<string, AIProviderConfig>;
      summaryConfig: AISummaryConfig;
    };
  } catch (err) {
    throw new Error(`Failed to import settings: ${err instanceof Error ? err.message : 'Invalid format'}`);
  }
} 
/**
 * Validation utilities for settings import/export
 */

import type { LLMSettings } from '../types/llm';

interface ValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Validates local LLM settings
 */
export function validateLocalLLMSettings(settings: Record<string, unknown>): ValidationResult {
  const { modelPath, threads, batchSize, temperature } = settings;

  if (typeof modelPath !== 'undefined' && typeof modelPath !== 'string') {
    return {
      isValid: false,
      error: 'Model path must be a string'
    };
  }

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
 * Validates cloud LLM settings
 */
export function validateCloudLLMSettings(settings: Record<string, unknown>): ValidationResult {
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
 * Exports settings to JSON
 */
export function exportSettings(providerConfigs: Record<string, LLMSettings>): string {
  return JSON.stringify({
    providerConfigs
  }, null, 2);
}

/**
 * Imports settings from JSON
 */
export function importSettings(json: string): {
  providerConfigs: Record<string, LLMSettings>;
} {
  const data = JSON.parse(json);
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid settings format');
  }

  const { providerConfigs } = data;
  if (!providerConfigs || typeof providerConfigs !== 'object') {
    throw new Error('Invalid provider configurations');
  }

  return { providerConfigs };
} 
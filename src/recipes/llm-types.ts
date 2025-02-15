/**
 * LLM Types Module
 * Contains all type definitions for LLM-related objects
 */

import type { LLM } from './llm';
import type { LLMCapability } from '../types/llm';

/**
 * Unified settings for all LLM providers
 * The name field identifies which provider these settings belong to
 */
export interface LLMSettings {
  $type$: 'LLMSettings';
  $version$: number;
  name: string;  // Used for ID calculation by one.core
  type: 'cloud' | 'anthropic' | 'huggingface' | 'local' | 'openai';
  enabled: boolean;
  capabilities: LLMCapability[];
  lastUpdated: number;
  
  // Common settings
  temperature: number;
  maxTokens: number;
  model: string;
  
  // Provider-specific settings
  apiKey?: string;  // For OpenAI, Anthropic, HuggingFace, Cloud
  organization?: string;  // For OpenAI
  endpoint?: string;  // For HuggingFace, Cloud
  email?: string;  // For Anthropic
  modelPath?: string;  // For Local
  modelName?: string;  // For Local
  threads?: number;  // For Local
  batchSize?: number;  // For Local
}

/**
 * Type guard to check if settings are for a specific provider
 */
export const isProviderSettings = (
  settings: LLMSettings,
  type: LLMSettings['type']
): boolean => settings.type === type;

/**
 * Provider update commands
 */
export interface EnableProviderUpdate {
  enabled: boolean;
}

export type UpdateProviderSettingsCommand = {
  settings: Partial<LLMSettings>;
};

/**
 * Interface for LLM message processing status
 */
export interface LLMProcessingStatus {
  $type$: 'LLMProcessingStatus';
  messageId: string;
  provider: string;
  startTime: number;
}

/**
 * Interface for LLM response
 */
export interface LLMResponse {
  $type$: 'LLMResponse';
  messageId: string;
  provider: string;
  model: string;
  tokens: number;
  processingTime: number;
  content: string;
}

// Re-export types
export type { LLM, LLMCapability }; 
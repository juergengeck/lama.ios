/**
 * LLM Recipes Module
 * 
 * Defines interfaces for LLM-related objects in the system.
 * The actual recipes are imported from one.core.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from '../types/llm';

/**
 * Base settings for LLM configuration
 */
export interface BaseLLMSettings {
  temperature: number;
}

/**
 * Settings for local LLM models
 */
export interface LocalLLMSettings extends BaseLLMSettings {
  modelPath: string;
  modelName: string;
  threads: number;
  batchSize: number;
  nGpuLayers?: number;
}

/**
 * Settings for cloud LLM models
 */
export interface CloudLLMSettings extends BaseLLMSettings {
  endpoint: string;
  maxTokens: number;
  apiKey: string;
}

/**
 * Settings for Anthropic models
 */
export interface AnthropicSettings extends BaseLLMSettings {
  apiKey: string;
  model: 'claude3' | 'claude2' | 'claudeInstant';
  maxTokens: number;
}

/**
 * Settings for Hugging Face models
 */
export interface HuggingFaceSettings extends BaseLLMSettings {
  apiKey: string;
  endpoint: string;
  model: string;
  temperature: number;
  maxTokens: number;
}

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

/**
 * Interface for local LLM configuration
 */
export interface LocalLLMConfig {
  $type$: 'LocalLLMConfig';
  modelBlobHash: string;
  threads: number;
  batchSize: number;
  temperature: number;
}

/**
 * LLM Provider Configuration
 * Represents a single LLM provider's configuration
 */
export interface LLMProviderConfig {
  $type$: 'LLMProviderConfig';
  $version$: number;
  $id$: string;
  
  // Basic provider info
  name: string;
  modelName: string;  // Name of the model being used
  type: 'local' | 'cloud' | 'anthropic' | 'huggingface';
  enabled?: boolean;
  capabilities: string[];
  lastUpdated?: number;

  // Common settings
  temperature: number;
  maxTokens: number;
  
  // Provider-specific settings
  settings: CloudLLMSettings | AnthropicSettings | HuggingFaceSettings | LocalLLMSettings;

  personId?: string;
}

/**
 * Provider-specific configuration types
 */
export type CloudProviderConfig = Omit<LLMProviderConfig, 'type' | 'settings'> & {
  type: 'cloud';
  settings: CloudLLMSettings;
};

export type AnthropicProviderConfig = Omit<LLMProviderConfig, 'type' | 'settings'> & {
  type: 'anthropic';
  settings: AnthropicSettings;
};

export type HuggingFaceProviderConfig = Omit<LLMProviderConfig, 'type' | 'settings'> & {
  type: 'huggingface';
  settings: HuggingFaceSettings;
};

export type LocalProviderConfig = Omit<LLMProviderConfig, 'type' | 'settings'> & {
  type: 'local';
  settings: LocalLLMSettings;
};

/**
 * Update types for specific operations
 */
export type EnableProviderUpdate = {
  enabled: boolean;
};

export type UpdateProviderSettingsCommand<T extends LLMProviderConfig['type']> = {
  type: T;
  settings: T extends 'cloud' ? CloudLLMSettings :
           T extends 'anthropic' ? AnthropicSettings :
           T extends 'huggingface' ? HuggingFaceSettings :
           T extends 'local' ? LocalLLMSettings :
           never;
}; 
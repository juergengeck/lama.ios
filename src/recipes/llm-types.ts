/**
 * LLM Types Module
 * Contains all type definitions for LLM-related objects
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { LLM } from './llm';
import type { LLMCapability } from '../types/llm';

/**
 * Base LLM settings interface that all provider settings extend
 */
export interface BaseLLMSettings {
  /** 
   * Controls randomness in the model's output (0.0 to 1.0)
   * Lower values make output more focused and deterministic
   * Higher values make output more creative and varied
   * Optional - defaults to 1.0 if not specified
   */
  temperature?: number;

  /**
   * Maximum number of tokens to generate in the response
   * Required to prevent excessive token usage and ensure responses fit within context window
   */
  maxTokens: number;
}

/**
 * OpenAI provider settings
 */
export interface OpenAISettings extends BaseLLMSettings {
  apiKey: string;
  model: string;
  organization?: string;
}

/**
 * Cloud provider settings
 */
export interface CloudLLMSettings extends BaseLLMSettings {
  apiKey: string;
  endpoint: string;
}

/**
 * Anthropic provider settings
 */
export interface AnthropicSettings extends BaseLLMSettings {
  apiKey: string;
  email: string;
  model: string;
}

/**
 * HuggingFace provider settings
 */
export interface HuggingFaceSettings extends BaseLLMSettings {
  apiKey: string;
  endpoint: string;
  model: string;
}

/**
 * Local provider settings
 */
export interface LocalLLMSettings extends BaseLLMSettings {
  modelPath: string;
  modelName: string;
  threads: number;
  batchSize: number;
}

/**
 * Base configuration for all LLM providers
 */
export interface LLMProviderConfig {
  $type$: 'LLMProviderConfig';
  $version$: number;
  name: string;  // Used for ID calculation by one.core
  modelName: string;
  type: 'cloud' | 'anthropic' | 'huggingface' | 'local' | 'openai';
  enabled: boolean;
  capabilities: LLMCapability[];
  lastUpdated: number;
  temperature: number;
  maxTokens: number;
  settings: CloudLLMSettings | AnthropicSettings | HuggingFaceSettings | LocalLLMSettings | OpenAISettings;
}

/**
 * Provider-specific configurations
 */
export interface CloudProviderConfig extends LLMProviderConfig {
  type: 'cloud';
  settings: CloudLLMSettings;
}

export interface AnthropicProviderConfig extends LLMProviderConfig {
  type: 'anthropic';
  settings: AnthropicSettings;
}

export interface HuggingFaceProviderConfig extends LLMProviderConfig {
  type: 'huggingface';
  settings: HuggingFaceSettings;
}

export interface LocalProviderConfig extends LLMProviderConfig {
  type: 'local';
  settings: LocalLLMSettings;
}

export interface OpenAIProviderConfig extends LLMProviderConfig {
  type: 'openai';
  settings: OpenAISettings;
}

/**
 * Provider update commands
 */
export interface EnableProviderUpdate {
  enabled: boolean;
}

export type UpdateProviderSettingsCommand<T extends LLMProviderConfig['type']> = {
  settings: T extends 'openai' ? Partial<OpenAISettings> :
           T extends 'anthropic' ? Partial<AnthropicSettings> :
           T extends 'huggingface' ? Partial<HuggingFaceSettings> :
           T extends 'local' ? Partial<LocalLLMSettings> :
           T extends 'cloud' ? Partial<CloudLLMSettings> :
           never;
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

// Re-export types
export type { LLM, LLMCapability }; 
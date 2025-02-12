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
 * Settings for local LLM provider
 */
export interface LocalLLMSettings extends BaseLLMSettings {
  modelPath: string;
  modelName: string;
  threads: number;
  batchSize: number;
}

/**
 * Settings for cloud LLM provider
 */
export interface CloudLLMSettings extends BaseLLMSettings {
  apiKey: string;
  endpoint: string;
}

/**
 * Settings for Anthropic's Claude API
 * @see https://docs.anthropic.com/claude/reference/getting-started-with-the-api
 */
export interface AnthropicSettings extends BaseLLMSettings {
  /**
   * Anthropic API key for authentication
   * Required - obtain from https://console.anthropic.com/
   * Format: 'sk-ant-...'
   */
  apiKey: string;

  /**
   * Email address of the person responsible for this API key
   * Required for audit trail - tracks who is accountable for API key usage
   * This field is part of our compliance and security tracking
   */
  email: string;

  /**
   * Claude model identifier to use
   * Required - specifies which Claude model version to use
   * Common values: 'claude-3-opus', 'claude-3-sonnet', 'claude-3-haiku'
   * @see https://docs.anthropic.com/claude/docs/models-overview
   */
  model: string;
}

/**
 * Settings for HuggingFace provider
 */
export interface HuggingFaceSettings extends BaseLLMSettings {
  apiKey: string;
  endpoint: string;
  model: string;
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
 * Base configuration for all LLM providers
 */
export interface LLMProviderConfig {
  $type$: 'LLMProviderConfig';
  $version$: number;
  name: string;  // Used for ID calculation by one.core
  modelName: string;
  type: 'cloud' | 'anthropic' | 'huggingface' | 'local';
  enabled: boolean;
  capabilities: LLMCapability[];
  lastUpdated: number;
  temperature: number;
  maxTokens: number;
  settings: CloudLLMSettings | AnthropicSettings | HuggingFaceSettings | LocalLLMSettings;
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

/**
 * Command to enable/disable a provider
 */
export interface EnableProviderUpdate {
  enabled: boolean;
}

/**
 * Command to update provider settings
 */
export type UpdateProviderSettingsCommand<T extends LLMProviderConfig['type']> = {
  settings: T extends 'local' ? LocalLLMSettings :
           T extends 'cloud' ? CloudLLMSettings :
           T extends 'anthropic' ? AnthropicSettings :
           T extends 'huggingface' ? HuggingFaceSettings :
           never;
};

// Re-export types
export type { LLM, LLMCapability }; 
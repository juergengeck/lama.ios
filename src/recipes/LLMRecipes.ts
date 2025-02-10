/**
 * LLM Recipes Module
 * 
 * Defines the recipes and interfaces for LLM-related objects in the system.
 * This includes:
 * - LLM messages and responses
 * - Model configuration
 * - Processing status
 */

import type { Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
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
 * Recipe for LLM message processing status
 */
export const LLMProcessingStatusRecipe: Recipe = {
  name: 'LLMProcessingStatus' as OneObjectTypeNames,
  $type$: 'Recipe',
  rule: [
    {
      itemprop: 'messageId',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'provider',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'startTime',
      itemtype: { type: 'number' },
      optional: false
    }
  ]
};

/**
 * Recipe for LLM message response
 */
export const LLMResponseRecipe: Recipe = {
  name: 'LLMResponse' as OneObjectTypeNames,
  $type$: 'Recipe',
  rule: [
    {
      itemprop: 'messageId',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'provider',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'model',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'tokens',
      itemtype: { type: 'number' },
      optional: false
    },
    {
      itemprop: 'processingTime',
      itemtype: { type: 'number' },
      optional: false
    },
    {
      itemprop: 'content',
      itemtype: { type: 'string' },
      optional: false
    }
  ]
};

/**
 * Recipe for local LLM model configuration
 */
export const LocalLLMConfigRecipe: Recipe = {
  name: 'LocalLLMConfig' as OneObjectTypeNames,
  $type$: 'Recipe',
  rule: [
    {
      itemprop: 'modelBlobHash',
      itemtype: { type: 'string' },
      optional: false
    },
    {
      itemprop: 'threads',
      itemtype: { type: 'number' },
      optional: false
    },
    {
      itemprop: 'batchSize',
      itemtype: { type: 'number' },
      optional: false
    },
    {
      itemprop: 'temperature',
      itemtype: { type: 'number' },
      optional: false
    }
  ]
};

/**
 * Provider configuration for LLM
 */
export interface LLMProviderConfig {
  $type$: 'LLMProviderConfig';
  $version$: number;
  $id$: string;
  modelName: string;
  capabilities: string[];
  enabled: boolean;
  settings: LocalLLMSettings | CloudLLMSettings;
  lastUpdated: number;
}

export const LLMProviderConfigRecipe: Recipe = {
  name: 'LLMProviderConfig' as OneObjectTypeNames,
  $type$: 'Recipe',
  rule: [
    { itemprop: '$type$', itemtype: { type: 'string', regexp: /^LLMProviderConfig$/ } },
    { itemprop: '$version$', itemtype: { type: 'integer' } },
    { itemprop: '$id$', itemtype: { type: 'string' } },
    { itemprop: 'modelName', itemtype: { type: 'string' } },
    { itemprop: 'capabilities', itemtype: { type: 'array', item: { type: 'string' } } },
    { itemprop: 'enabled', itemtype: { type: 'boolean' } },
    { itemprop: 'settings', itemtype: { type: 'object', rules: [
      { itemprop: 'modelPath', itemtype: { type: 'string' }, optional: true },
      { itemprop: 'threads', itemtype: { type: 'integer' }, optional: true },
      { itemprop: 'batchSize', itemtype: { type: 'integer' }, optional: true },
      { itemprop: 'temperature', itemtype: { type: 'number' }, optional: true },
      { itemprop: 'endpoint', itemtype: { type: 'string' }, optional: true },
      { itemprop: 'maxTokens', itemtype: { type: 'integer' }, optional: true },
      { itemprop: 'apiKey', itemtype: { type: 'string' }, optional: true }
    ]}},
    { itemprop: 'lastUpdated', itemtype: { type: 'integer' } }
  ]
};

/**
 * Interface for LLM processing status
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
  modelBlobHash: BLOB;
  threads: number;
  batchSize: number;
  temperature: number;
}

export default [
  LLMProcessingStatusRecipe,
  LLMResponseRecipe,
  LocalLLMConfigRecipe,
  LLMProviderConfigRecipe
]; 
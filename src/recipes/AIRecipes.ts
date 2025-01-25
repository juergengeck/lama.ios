/**
 * AI Recipes Module
 * 
 * Defines the recipes and interfaces for AI-related objects in the system.
 * This includes:
 * - AI messages and responses
 * - Model configuration
 * - Processing status
 */

import { Recipe } from '@refinio/one.core/lib/recipes.js';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import type { LocalAISettings, CloudAISettings } from '../types/ai.js';

/**
 * Recipe for AI message processing status
 */
export const AIProcessingStatusRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AIProcessingStatus',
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
 * Recipe for AI message response
 */
export const AIResponseRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AIResponse',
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
 * Recipe for local AI model configuration
 */
export const LocalAIConfigRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'LocalAIConfig',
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
 * Interface for provider configuration
 */
export interface AIProviderConfig {
  $type$: 'AIProviderConfig';
  name: string;
  enabled: boolean;
  settings: LocalAISettings | CloudAISettings;
  lastUpdated: number;
}

export const AIProviderConfigRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'AIProviderConfig',
  rule: [
    { itemprop: '$type$', itemtype: { type: 'string', regexp: /^AIProviderConfig$/ } },
    { itemprop: 'name', itemtype: { type: 'string' } },
    { itemprop: 'enabled', itemtype: { type: 'boolean' } },
    { itemprop: 'settings', itemtype: { type: 'object', rules: [
      { itemprop: 'modelBlobHash', itemtype: { type: 'referenceToBlob' }, optional: true },
      { itemprop: 'threads', itemtype: { type: 'integer' }, optional: true },
      { itemprop: 'batchSize', itemtype: { type: 'integer' }, optional: true },
      { itemprop: 'temperature', itemtype: { type: 'number' }, optional: true }
    ]}},
    { itemprop: 'lastUpdated', itemtype: { type: 'integer' } }
  ]
};

// Type declarations for ONE system
declare module '@OneObjectInterfaces' {
  interface OneUnversionedObjectInterfaces {
    AIProcessingStatus: AIProcessingStatus;
    AIResponse: AIResponse;
    LocalAIConfig: LocalAIConfig;
    AIProviderConfig: AIProviderConfig;
  }
}

/**
 * Interface for AI processing status
 */
export interface AIProcessingStatus {
  $type$: 'AIProcessingStatus';
  messageId: string;
  provider: string;
  startTime: number;
}

/**
 * Interface for AI response
 */
export interface AIResponse {
  $type$: 'AIResponse';
  messageId: string;
  provider: string;
  model: string;
  tokens: number;
  processingTime: number;
  content: string;
}

/**
 * Interface for local AI configuration
 */
export interface LocalAIConfig {
  $type$: 'LocalAIConfig';
  modelBlobHash: BLOB;
  threads: number;
  batchSize: number;
  temperature: number;
}

export default [
  AIProcessingStatusRecipe,
  AIResponseRecipe,
  LocalAIConfigRecipe,
  AIProviderConfigRecipe
]; 
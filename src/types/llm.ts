import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';

/**
 * LLM Definition - Base configuration for a language model
export interface LLMDefinition {
  id: string;
  name: string;
  size: number;
  parameters: number;
  architecture: string;
  capabilities: string[];
  contextLength: number;
  quantization: string;
}
 */

/**
 * LLM - Main object type for language models
 * This interface should match the canonical definition in src/@OneObjectInterfaces.d.ts
 */
export interface LLM {
  $type$: 'LLM';
  name: string;
  filename: string;
  modelType: 'local' | 'cloud';
  active: boolean;
  deleted: boolean;
  creator: string;
  created: number;
  modified: number;
  createdAt: string;
  lastUsed: string;
  size: number;
  capabilities: Array<'chat' | 'inference'>;
  lastInitialized: number;
  usageCount: number;
  
  // Model parameters
  temperature?: number;
  maxTokens?: number;
  contextSize?: number;
  batchSize?: number;
  threads?: number;
  mirostat?: number;
  topK?: number;
  topP?: number;
  
  // Optional properties
  personId?: SHA256IdHash<Person>;
  architecture?: string;
  contextLength?: number;
  quantization?: string;
  checksum?: string;
  provider?: string;
  modelLoaded?: boolean;
  downloadUrl?: string;
  $versionHash$?: string;
}

/**
 * LLM UI Model - Used for display and selection in the UI
 * This is a UI-only representation, NOT a Recipe definition
 */
export interface LLMUIModel {
  id: string;
  displayName: string;
  description: string;
  isLocal: boolean;
  capabilities: string[];
  
  // Reference to the actual model for internal use
  modelRef?: string;
  
  // Additional UI display properties
  isAvailable?: boolean;
  isLoading?: boolean;
  icon?: string;
}

/**
 * Generation parameters for text generation
 */
export interface GenerationParameters {
  input: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopTokens?: string[];
}

/**
 * Generation result from text generation
 */
export interface GenerationResult {
  text: string;
  tokens?: number;
  timeToGenerate?: number;
} 
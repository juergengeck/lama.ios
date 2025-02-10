/**
 * Core LLM Types Module
 * Contains all type definitions for Large Language Models in the system
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Recipe, OneObjectTypeNames, BLOB, Person, RecipeRule } from '@refinio/one.core/lib/recipes.js'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent'
import type { LLMProviderConfig, BaseLLMSettings, LocalLLMSettings, CloudLLMSettings } from '../recipes/LLMRecipes'
import type { GenerateParams, GenerateResult } from '../models/ai/types'

/**
 * Configuration for summary generation
 */
export interface LLMSummaryConfig {
    enabled: boolean;
    maxTokens: number;
    temperature: number;
    topP: number;
    frequencyPenalty: number;
    presencePenalty: number;
}

/**
 * Topic configuration for LLM assistants
 */
export interface LLMAssistantTopic extends Topic {
    type: 'ai-assistant';
    capabilities: string[];
    summary: {
        config: LLMSummaryConfig;
        lastSummary?: {
            text: string;
            messageRange: [string, string];
            timestamp: number;
            provider: string;
        };
    };
    metadata: LLM;
}

/**
 * Backend type for model execution
 */
export type ModelBackend = 'mlx' | 'coreml' | 'llama';

/**
 * Base model configuration
 */
export interface BaseModelConfig {
    name: string;
    version: string;
    architecture: string;
    parameters: number;
    temperature: number;
    maxTokens: number;
    threads?: number;
    contextLength?: number;
    quantization?: string;
}

/**
 * Cloud model specific configuration
 */
export interface CloudModelConfig extends BaseModelConfig {
    endpoint: string;
    apiKey: string;
}

/**
 * Local model specific configuration
 */
export interface LocalModelConfig extends BaseModelConfig {
    path: string;
    loaded: boolean;
    backend?: ModelBackend;
}

/**
 * Core LLM definition - versioned object type
 */
export interface LLM {
    $type$: 'LLM';
    $version$: number;
    $id$: string;
    name: string;
    filename: string;
    modelType: 'local' | 'cloud';
    deleted: boolean;
    createdAt: string;
    size: number;
    capabilities: string[];
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    personId: SHA256IdHash<Person>;
    someoneId?: SHA256IdHash<Someone>;
    architecture: string;
    parameters: number;
    contextLength: number;
    threads: number;
    quantization?: string;
    backend?: ModelBackend;
    localModel?: {
        path: string;
        loaded: boolean;
        backend?: ModelBackend;
    };
}

/**
 * Runtime model information
 */
export interface ModelInfo {
    name?: string;
    path: string;
    size: number;
    backend: ModelBackend;
    device: string;
    capabilities: string[];
    memoryStats?: {
        memory: number;
        peakMemory: number;
        memoryLimit: number;
    };
}

/**
 * Provider capabilities
 */
export interface LLMCapability {
    isAvailable: boolean;
    requiresNetwork: boolean;
    maxContextSize?: number;
    supportsStreaming: boolean;
}

/**
 * Provider interface that all LLM providers must implement
 */
export interface LLMProvider {
    name: string;
    capabilities: LLMCapability;
    initialize(): Promise<void>;
    generate(params: GenerateParams): Promise<GenerateResult>;
    cleanup(): Promise<void>;
}

/**
 * UI representation of an LLM
 * Used for model selection and display in the UI
 */
export interface LLMUIModel extends Recipe {
    $type$: 'Recipe'
    type: 'LLM'
    id: string
    name: OneObjectTypeNames
    description: string
    isLocal: boolean
    capabilities: string[]
    rule: RecipeRule[]
}

// Export type aliases for backward compatibility
export type LocalLLMProviderConfig = LLMProviderConfig & { settings: LocalLLMSettings }
export type CloudLLMProviderConfig = LLMProviderConfig & { settings: CloudLLMSettings } 
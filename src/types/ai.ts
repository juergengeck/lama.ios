import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Recipe, RecipeRule, OneObjectTypeNames, BLOB, Person } from '@refinio/one.core/lib/recipes.js';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { LLM } from '../@OneObjectInterfaces';

/**
 * Type definitions for AI functionality that are not ONE objects
 * These are operational types used by the UI and business logic
 */

/**
 * Interface for managing LLM lifecycle
 */
export interface LLMManager {
    importFromUrl(url: string, knownModelId?: string): Promise<LLMSettings>;
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM>;
    deleteModel(modelId: string): Promise<void>;
    listModels(): Promise<LLM[]>;
    getModelPath(modelId: string): Promise<string>;
    getKnownModels(): LLMSettings[];
    findKnownModel(id: string): LLMSettings | undefined;
    validateAgainstKnown(metadata: VersionedObjectResult<LLM>): { valid: boolean; knownModel?: LLMSettings; issues: string[] };
}

/**
 * Base settings for LLM configuration
 */
export interface BaseAISettings {
    temperature: number;
    contactId?: string;
    topicId?: string;
}

/**
 * Settings for local LLM models
 */
export interface LocalAISettings extends BaseAISettings {
    modelPath?: string;
    modelName?: string;
    architecture?: string;
    threads: number;
    batchSize: number;
    nGpuLayers?: number;
    modelBlobHash?: SHA256Hash<BLOB>;
    lastSummary?: {
        text: string;
        timestamp: number;
    };
}

/**
 * Settings for cloud LLM models
 */
export interface CloudAISettings extends BaseAISettings {
    endpoint: string;
    maxTokens: number;
    apiKey: string;
}

/**
 * Base configuration for LLM models
 */
export interface BaseModelConfig {
    name: string;
    version: string;
    architecture: string;
    parameters: number;
    temperature: number;
    maxTokens: number;
}

/**
 * Configuration for local LLM models
 */
export interface LocalModelConfig extends BaseModelConfig {
    threads: number;
    batchSize: number;
    nGpuLayers?: number;
}

/**
 * Configuration for cloud LLM models
 */
export interface CloudModelConfig extends BaseModelConfig {
    endpoint: string;
    apiKey: string;
}

/**
 * Configuration for LLM providers
 */
export interface AIProviderConfig {
    $type$: 'AIProviderConfig';
    id: 'local' | 'cloud';
    name: string;
    model: string;
    capabilities: string[];
    enabled: boolean;
    lastUpdated: number;
    settings: LocalAISettings | CloudAISettings;
}

/**
 * Configuration for summary generation
 */
export interface AISummaryConfig {
    enabled: boolean;
    maxTokens: number;
    temperature: number;
    topP: number;
    frequencyPenalty: number;
    presencePenalty: number;
}

/**
 * Topic configuration for AI assistants
 */
export interface AIAssistantTopic extends Topic {
    type: 'ai-assistant';
    capabilities: string[];
    summary: {
        config: AISummaryConfig;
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
 * Settings for a Large Language Model
 */
export interface LLMSettings {
    id: string;
    name: string;
    size: number;
    parametersCount: number;
    // Flattened parameters
    temperature?: number;
    batchSize?: number;
    threads?: number;
    maxTokens?: number;
    contextSize?: number;
    mirostat?: number;
    topK?: number;
    topP?: number;
    // Flattened metadata
    architecture: string;
    version: string;
    isLoaded: boolean;
    capabilities: string[];
    filename: string;
    contextLength: number;
    quantization: string;
    downloadUrl?: string;
    path?: string;
    modelPath?: string;
}

// Export type aliases for backward compatibility
export type LocalAIProviderConfig = AIProviderConfig & { id: 'local', settings: LocalAISettings };
export type CloudAIProviderConfig = AIProviderConfig & { id: 'cloud', settings: CloudAISettings };

/**
 * UI representation of an LLM
 * Used for model selection and display in the UI
 */
export interface LLMUIModel extends Recipe {
    $type$: 'Recipe';
    type: 'LLM';
    id: string;
    name: OneObjectTypeNames;
    description: string;
    isLocal: boolean;
    capabilities: string[];
    rule: RecipeRule[];
}

/**
 * Model status states
 */
export enum ModelState {
    Offline = 'offline',
    Online = 'online',
    Loading = 'loading',
    Error = 'error'
}

/**
 * Parameters for generating text with an LLM
 */
export interface GenerateParams {
    prompt: string;
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
    topP?: number;
    topK?: number;
    stop?: string[];
}

/**
 * Result from generating text with an LLM
 */
export interface GenerateResult {
    text: string;
    tokens: number;
    timeToGenerate: number;
} 
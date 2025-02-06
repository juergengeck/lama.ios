import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Recipe, RecipeRule, OneObjectTypeNames, BLOB, Person, VersionNode } from '@refinio/one.core/lib/recipes.js'
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'

/**
 * Base settings for LLM configuration
 */
export interface BaseAISettings {
    temperature: number
    contactId?: string
    topicId?: string
}

/**
 * Base configuration for LLM models
 */
export interface BaseModelConfig {
    name: string
    version: string
    architecture: string
    parameters: number
    temperature: number
    maxTokens: number
}

/**
 * Settings for local LLM models
 */
export interface LocalAISettings extends BaseAISettings {
    modelPath?: string
    modelName?: string
    architecture?: string
    threads: number
    batchSize: number
    nGpuLayers?: number
    modelBlobHash?: SHA256Hash<BLOB>
    lastSummary?: {
        text: string
        timestamp: number
    }
}

/**
 * Configuration for local LLM models
 */
export interface LocalModelConfig extends BaseModelConfig {
    threads: number
    batchSize: number
    nGpuLayers?: number
}

/**
 * Settings for cloud LLM models
 */
export interface CloudAISettings extends BaseAISettings {
    endpoint: string
    maxTokens: number
    apiKey: string
}

/**
 * Configuration for cloud LLM models
 */
export interface CloudModelConfig extends BaseModelConfig {
    endpoint: string
    apiKey: string
}

/**
 * Configuration for LLM providers
 */
export interface AIProviderConfig {
    $type$: 'AIProviderConfig'
    id: 'local' | 'cloud'
    model: string
    capabilities: string[]
    enabled: boolean
    lastUpdated: number
    settings: LocalAISettings | CloudAISettings
}

/**
 * Configuration for summary generation
 */
export interface AISummaryConfig {
    enabled: boolean
    maxTokens: number
    temperature: number
    topP: number
    frequencyPenalty: number
    presencePenalty: number
}

/**
 * Topic configuration for AI assistants
 */
export interface AIAssistantTopic extends Topic {
    type: 'ai-assistant'
    capabilities: string[]
    summary: {
        config: AISummaryConfig
        lastSummary?: {
            text: string
            messageRange: [string, string]
            timestamp: number
            provider: string
        }
    }
    metadata: LLM
}

/**
 * Model backend types
 */
export type ModelBackend = 'mlx' | 'coreml' | 'llama';

/**
 * Definition of a Large Language Model
 */
export interface LLMDefinition {
    id: string
    name: string
    size: number
    parameters: number
    architecture: string
    version: string
    isLoaded: boolean
    capabilities: string[]
    metadata: {
        filename: string
        contextLength: number
        threads: number
        quantization: string
        downloadUrl?: string
        path?: string
        backend?: ModelBackend
    }
}

/**
 * Large Language Model metadata
 */
export interface LLM {
    $type$: 'LLM'
    name: string
    filename: string
    modelType: 'local' | 'cloud'
    deleted: boolean
    createdAt: string
    size: number
    capabilities: string[]
    lastInitialized: number
    lastUsed: string
    usageCount: number
    personId: SHA256IdHash<Person>
    architecture: string
    parameters: number
    contextLength: number
    threads: number
    quantization?: string
    localModel?: {
        path: string
        loaded: boolean
        backend?: ModelBackend
        importing?: boolean
    }
    $versionHash$?: SHA256Hash<VersionNode>
}

/**
 * Interface for managing LLM lifecycle
 */
export interface LLMManager {
    importFromUrl(url: string, knownModelId?: string): Promise<LLMDefinition>
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM>
    deleteModel(modelId: string): Promise<void>
    listModels(): Promise<LLM[]>
    getModelPath(modelId: string): Promise<string>
    getKnownModels(): LLMDefinition[]
    findKnownModel(id: string): LLMDefinition | undefined
    validateAgainstKnown(metadata: VersionedObjectResult<LLM>): { valid: boolean; knownModel?: LLMDefinition; issues: string[] }
}

// Export type aliases for backward compatibility
export type LocalAIProviderConfig = AIProviderConfig & { id: 'local', settings: LocalAISettings }
export type CloudAIProviderConfig = AIProviderConfig & { id: 'cloud', settings: CloudAISettings }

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
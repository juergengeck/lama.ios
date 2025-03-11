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
 * Provider configuration for AI services
 */
export interface AIProviderConfig {
    $type$: 'AIProviderConfig'
    id: 'local' | 'cloud'
    name: string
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
 * Definition of a Large Language Model
 */
export interface LLMDefinition {
    id: string
    name: string
    size: number
    parametersCount: number
    parameters: {
        temperature?: number
        batchSize?: number
        threads?: number
        maxTokens?: number
        contextSize?: number
        mirostat?: number
        topK?: number
        topP?: number
    }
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
    }
}

/**
 * Large Language Model metadata
 */
export interface LLM {
    $type$: 'LLM'
    name: string
    modelType: 'local' | 'cloud'
    filename: string
    personId?: string
    deleted: boolean
    active: boolean
    creator: string
    created: number
    modified: number
    createdAt: string
    lastUsed: string
    usageCount: number
    size: number
    parameters: {
        temperature?: number
        batchSize?: number
        threads?: number
        maxTokens?: number
        contextSize?: number
        mirostat?: number
        topK?: number
        topP?: number
    }
    capabilities: string[]
    architecture?: string
    checksum?: string
    provider?: string
    
    // Additional properties used in AIAssistantModel.ts
    threads?: number
    contextLength?: number
    quantization?: string
    localModel?: {
        path: string
        loaded: boolean
    }
    lastInitialized: number
    $versionHash$?: string // Version hash for object versioning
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
    prompt: string
    systemPrompt?: string
    temperature?: number
    maxTokens?: number
    topP?: number
    topK?: number
    stop?: string[]
}

/**
 * Result from generating text with an LLM
 */
export interface GenerateResult {
    text: string
    tokens: number
    timeToGenerate: number
}

/**
 * Summary configuration for AI models
 */
export interface AISummaryConfig {
    enabled: boolean
    maxTokens: number
    interval: number
    triggerMessageCount: number
} 
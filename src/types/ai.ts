import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from './one';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';

/**
 * Definition of a Large Language Model
 */
export interface LLMDefinition {
    id: string;
    name: string;
    size: number;
    parameters: number;
    architecture: string;
    version: string;
    isLoaded: boolean;
    capabilities: string[];
    metadata: {
        filename: string;
        contextLength: number;
        threads: number;
        quantization: string;
        downloadUrl?: string;
        path?: string;
    };
}

/**
 * Interface for managing LLM lifecycle
 */
export interface LLMManager {
    importFromUrl(url: string, knownModelId?: string): Promise<LLMDefinition>;
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM>;
    deleteModel(modelId: string): Promise<void>;
    listModels(): Promise<LLM[]>;
    getModelPath(modelId: string): Promise<string>;
    getKnownModels(): LLMDefinition[];
    findKnownModel(id: string): LLMDefinition | undefined;
    validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLMDefinition; issues: string[] };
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
export interface AIAssistantTopic {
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
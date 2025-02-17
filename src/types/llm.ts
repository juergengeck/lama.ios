/**
 * Core LLM Types Module
 * Contains all type definitions for Large Language Models in the system
 */

import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Recipe, OneObjectTypeNames, BLOB, Person, RecipeRule, ValueType } from '@refinio/one.core/lib/recipes.js'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { PropertyTreeSettingsType } from '../settings/types'
import type { AIAssistantModel } from '../models/AIAssistantModel'
import { LLMRecipe } from '../recipes/llm'

/**
 * Model state type
 */
export type ModelState = 'ready' | 'loading' | 'error' | 'offline';

/**
 * AI Context for enhanced topic understanding
 */
export interface AIContext {
    /** Semantic analysis of topic content */
    analysis: {
        /** Key concepts and entities */
        concepts: string[];
        /** Topic categories */
        categories: string[];
        /** Sentiment and tone */
        sentiment: 'positive' | 'neutral' | 'negative';
        /** Confidence score */
        confidence: number;
    };
    /** Generated metadata */
    metadata: {
        /** Brief topic summary */
        summary?: string;
        /** Extracted keywords */
        keywords?: string[];
        /** Related topics by semantic similarity */
        relatedTopics?: string[];
        /** Last analysis timestamp */
        lastAnalyzed: number;
    };
    /** Model information */
    model: {
        /** Model used for analysis */
        id: string;
        /** Analysis capabilities used */
        capabilities: LLMCapability[];
    };
}

/**
 * Types for LLM functionality
 */

/**
 * Base interface for LLM capabilities and configuration
 */
export interface LLMConfig {
    /** LLM-specific configuration */
    temperature: number;
    maxTokens: number;
    capabilities: LLMCapability[];
    backend?: LLMBackend;
}

/**
 * Provider-specific settings
 */
export interface ProviderConfig {
    /** Provider access configuration */
    apiKey?: string;
    organization?: string;
    endpoint?: string;
    email?: string;
    
    /** Local provider specific settings */
    modelPath?: string;
    threads?: number;
    batchSize?: number;
}

/**
 * Core LLM metadata interface - represents a specific LLM instance
 */
export interface LLM {
    $type$: 'LLM';
    $version$: number;
    
    /** Unique identifier for this LLM instance */
    id: string;
    
    /** Human readable name for display */
    name: string;
    
    /** Specific LLM identifier (e.g. 'claude-3-sonnet-20240229') */
    llmName: string;
    
    /** Technical specifications */
    architecture: string;
    parameters: number;
    contextLength: number;
    quantization: string;
    size?: number;
    threads?: number;
    path?: string;
    loaded?: boolean;
    
    /** LLM configuration */
    temperature: number;
    maxTokens: number;
    capabilities: LLMCapability[];
    backend?: LLMBackend;
    
    /** Provider information */
    modelType: 'local' | 'cloud' | 'anthropic' | 'huggingface' | 'openai';
    apiKeyOwner?: string;
    
    /** Identity and state */
    personId: SHA256IdHash<Person>;
    createdAt: string;
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    deleted: boolean;
}

/**
 * Provider settings with versioning
 */
export interface LLMSettings {
    $type$: 'LLMSettings';
    $version$: number;
    
    /** Provider identification */
    type: 'anthropic' | 'openai' | 'cloud' | 'local';
    name: string;
    enabled: boolean;
    lastUpdated: number;
    
    /** Model configuration */
    llmName: string;
    temperature: number;
    maxTokens: number;
    capabilities?: LLMCapability[];
    
    /** Provider-specific configuration */
    apiKey?: string;
    organization?: string;
    endpoint?: string;
    email?: string;
    modelPath?: string;
    threads?: number;
    batchSize?: number;
    backend?: 'llama' | 'gguf' | 'onnx';
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'LLMSettings': LLMSettings;
        'LLM': LLM;
    }

    interface OneVersionedObjectTypeNames {
        'LLMSettings': true;
        'LLM': true;
    }
}

// Register with @OneObjectInterfaces
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        'LLMSettings': LLMSettings;
        'LLM': LLM;
    }
}

/**
 * Recipe for LLM Settings
 * Defines validation rules for provider settings
 */
export const LLMSettingsRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMSettings' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLMSettings$/ }
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string', regexp: /^(local|cloud|anthropic|huggingface|openai)$/ }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'enabled',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'lastUpdated',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'temperature',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'maxTokens',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { type: 'array', item: { type: 'string' } },
            optional: true
        },
        {
            itemprop: 'apiKey',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'organization',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'endpoint',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'email',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'modelPath',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'batchSize',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'backend',
            itemtype: { type: 'string', regexp: /^(llama|gguf|onnx)$/ },
            optional: true
        }
    ]
};

/**
 * Configuration for summary generation
 */
export interface LLMSummaryConfig {
    enabled: boolean;
    maxLength: number;
    version: number;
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
 * Backend type for LLM execution
 */
export type LLMBackend = 'mlx' | 'coreml' | 'llama';

/**
 * Base LLM configuration
 */
export interface BaseLLMConfig extends LLMConfig {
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
 * Cloud LLM specific configuration
 */
export interface CloudLLMConfig extends BaseLLMConfig {
    endpoint: string;
    apiKey: string;
}

/**
 * Local LLM specific configuration
 */
export interface LocalLLMConfig extends BaseLLMConfig {
    path: string;
    loaded: boolean;
    backend?: LLMBackend;
}

/**
 * Runtime LLM information
 */
export interface LLMInfo {
    name?: string;
    path: string;
    size: number;
    backend: LLMBackend;
    device: string;
    capabilities: LLMCapability[];
    architecture?: string;
    parameters?: number;
    contextLength?: number;
    quantization?: string;
    threads?: number;
    memoryStats?: {
        memory: number;
        peakMemory: number;
        memoryLimit: number;
    };
}

/**
 * LLM capability types
 */
export type LLMCapability = 'chat' | 'inference' | 'tool_calling' | 'summarize' | 'code' | 'completion';

/**
 * LLM provider interface that all providers must implement
 */
export interface LLMProvider {
    name: string;
    capabilities: LLMCapability[];
    initialize(): Promise<void>;
    generate(params: GenerateParams): Promise<GenerateResult>;
    cleanup(): Promise<void>;
}

/**
 * UI representation of an LLM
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
 * Interface for managing LLM lifecycle
 */
export interface LLMManager {
    importFromUrl(url: string, knownModelId?: string): Promise<LLM>;
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void>;
    deleteLLM(llmId: string): Promise<void>;
    listLLMs(): Promise<LLM[]>;
    getLLMPath(llmId: string): Promise<string>;
    getKnownLLMs(): LLM[];
    findKnownLLM(id: string): LLM | undefined;
    validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownLLM?: LLM; issues: string[] };
    getLLMStatus(): Promise<{
        state: ModelState;
        isInitialized: boolean;
        metalEnabled: boolean;
        metalReason?: string;
    }>;
    getCurrentModel(): LLM | null;
    getModel(): Promise<AIAssistantModel>;
    cleanup(): Promise<void>;
    updateModel(metadata: LLM): Promise<void>;
    initializeBestModel(): Promise<void>;
}

/**
 * Types for generate parameters and results
 */
export interface GenerateParams {
    prompt: string;
    temperature?: number;
    maxTokens?: number;
    stopSequences?: string[];
}

export interface GenerateResult {
    text: string;
    tokens: number;
    processingTime: number;
}

/**
 * Provider update commands
 */
export interface EnableProviderUpdate {
    enabled: boolean;
}

export interface UpdateProviderSettingsCommand {
    settings: Partial<LLMSettings>;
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
 * Type guard to check if settings are for a specific provider
 */
export const isProviderSettings = (
    settings: LLMSettings,
    type: LLMSettings['type']
): boolean => settings.type === type;

// Export default recipe array to match one.models pattern
export default [LLMSettingsRecipe, LLMRecipe]; 
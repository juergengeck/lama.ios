/**
 * Core LLM Types Module
 * Contains all type definitions for Large Language Models in the system
 */

import type { Recipe, VersionNode } from '@refinio/one.core/lib/recipes.js'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Person } from '@refinio/one.core/lib/recipes.js'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { AIAssistantModel } from '../models/AIAssistantModel'
import type { ChannelInfo } from '@refinio/one.models/lib/recipes/ChannelRecipes.js'
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects'

// Type definitions
export type ModelState = 'ready' | 'loading' | 'error' | 'offline';
export type LLMCapability = 'chat' | 'inference' | 'tool_calling' | 'summarize' | 'code' | 'completion';
export type LLMBackend = 'llama' | 'gguf' | 'onnx' | 'mlx';

// Core interfaces
/**
 * Core LLM provider settings interface
 * Defines the complete structure for LLM settings in versioned storage
 */
export interface LLMSettings {
    $type$: 'LLMSettings';
    type: 'anthropic' | 'openai' | 'huggingface' | 'local';
    enabled: boolean;
    lastUpdated: number;
    llmName: string;
    temperature: number;
    maxTokens: number;
    organization?: string;
    endpoint?: string;
    modelPath?: string;
    threads?: number;
    batchSize?: number;
    backend?: 'llama' | 'gguf' | 'onnx';
    apiKeyOwner: string;
    /** Required identification field - must always be present in settings objects */
    hasApiKey: boolean;
    capabilities?: LLMCapability[];
}

export interface LLM {
    $type$: 'LLM';
    llmName: string;
    architecture: string;
    parameters: number;
    contextLength: number;
    quantization: string;
    size?: number;
    threads?: number;
    path?: string;
    loaded?: boolean;
    temperature: number;
    maxTokens: number;
    capabilities: LLMCapability[];
    backend?: LLMBackend;
    modelType: 'local' | 'huggingface' | 'anthropic' | 'openai';
    apiKeyOwner?: string;
    personId: SHA256IdHash<Person>;
    createdAt: string;
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    deleted: boolean;
}

export interface LLMProcessingStatus {
    messageId: string;
    provider: string;
    startTime: number;
}

export interface LLMResponse {
    messageId: string;
    provider: string;
    model: string;
    tokens: number;
    processingTime: number;
    content: string;
}

export interface LLMUIModel {
    id: string;
    llmName: string;
    description: string;
    isLocal: boolean;
    capabilities: string[];
}

// Recipes
/**
 * Recipe for LLM settings
 * Defines the structure and validation for LLM provider settings
 */
export const LLMSettingsRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMSettings',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'type',
            itemtype: { 
                type: 'string',
                regexp: /^(anthropic|openai|huggingface|local)$/
            }
        },
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'hasApiKey',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'enabled',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'maxTokens',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'temperature',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'lastUpdated',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'apiKeyOwner',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { 
                type: 'array',
                item: { type: 'string' }
            },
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
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

export const LLMRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLM',
    rule: [
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'architecture',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'parameters',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'contextLength',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'quantization',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'size',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'path',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'loaded',
            itemtype: { type: 'boolean' },
            optional: true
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
            itemtype: { 
                type: 'array',
                item: { type: 'string' }
            }
        },
        {
            itemprop: 'backend',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'modelType',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'apiKeyOwner',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'createdAt',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'lastInitialized',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'lastUsed',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'usageCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'deleted',
            itemtype: { type: 'boolean' }
        }
    ]
};

export const LLMProcessingStatusRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMProcessingStatus',
    rule: [
        {
            itemprop: 'messageId',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'provider',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'startTime',
            itemtype: { type: 'number' }
        }
    ]
};

export const LLMResponseRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMResponse',
    rule: [
        {
            itemprop: 'messageId',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'provider',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'model',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'tokens',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'processingTime',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'content',
            itemtype: { type: 'string' }
        }
    ]
};

export const LLMUIModelRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMUIModel',
    rule: [
        {
            itemprop: 'id',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'description',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'isLocal',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { 
                type: 'array',
                item: { type: 'string' }
            }
        }
    ]
};

// Helper interfaces
export interface LLMConfig {
    temperature: number;
    maxTokens: number;
    capabilities: LLMCapability[];
    backend?: LLMBackend;
}

export interface ProviderConfig {
    apiKey?: string;
    organization?: string;
    endpoint?: string;
    email?: string;
    modelPath?: string;
    threads?: number;
    batchSize?: number;
}

export interface LLMSummaryConfig {
    enabled: boolean;
    maxLength: number;
}

// Base interface for AI assistant topics
export interface LLMAssistantTopic {
    $type$: 'LLMAssistantTopic';
    type: 'ai-assistant';
    id: string;  // Required by base Topic interface
    name: string;  // Immutable database key for this LLMAssistantTopic
    channel: string;
    capabilities: string[];
    summaryConfigEnabled: boolean;
    summaryConfigMaxLength: number;
    summaryLastSummaryText: string | undefined;
    summaryLastSummaryMessageRange: string[] | undefined;
    summaryLastSummaryTimestamp: number | undefined;
    summaryLastSummaryProvider: string | undefined;
    metadata: SHA256IdHash<LLM>;  // Reference to the stored LLM object
}

// Recipe for LLMAssistantTopic
export const LLMAssistantTopicRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMAssistantTopic',
    rule: [
        {
            itemprop: 'type',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'id',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' },
            isId: true  // This field is the immutable database key
        },
        {
            itemprop: 'channel',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { type: 'array', item: { type: 'string' } }
        },
        {
            itemprop: 'summaryConfigEnabled',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'summaryConfigMaxLength',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'summaryLastSummaryText',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'summaryLastSummaryMessageRange',
            itemtype: { type: 'array', item: { type: 'string' } },
            optional: true
        },
        {
            itemprop: 'summaryLastSummaryTimestamp',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'summaryLastSummaryProvider',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'metadata',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['LLM']) }
        }
    ]
};

export interface BaseLLMConfig extends LLMConfig {
    llmName: string;
    architecture: string;
    parameters: number;
    temperature: number;
    maxTokens: number;
    threads?: number;
    contextLength?: number;
    quantization?: string;
}

export interface CloudLLMConfig extends BaseLLMConfig {
    endpoint: string;
    apiKey: string;
}

export interface LocalLLMConfig extends BaseLLMConfig {
    path: string;
    loaded: boolean;
    backend?: LLMBackend;
}

export interface LLMInfo {
    llmName?: string;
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

export interface LLMProvider {
    llmName: string;
    capabilities: LLMCapability[];
    initialize(): Promise<void>;
    generate(params: GenerateParams): Promise<GenerateResult>;
    cleanup(): Promise<void>;
}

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

export interface EnableProviderUpdate {
    enabled: boolean;
}

export interface UpdateProviderSettingsCommand {
    settings: Partial<LLMSettings>;
}

export const isProviderSettings = (
    settings: LLMSettings,
    type: LLMSettings['type']
): boolean => settings.type === type;

// Register with one.core recipes
declare module '@OneCoreTypes' {
    interface OneVersionedObjectInterfaces {
        'LLMSettings': LLMSettings;
        'Topic': Topic;
        'LLMAssistantTopic': LLMAssistantTopic;
    }
}

// Export all recipes
const LLMRecipes: Recipe[] = [
    LLMSettingsRecipe,
    LLMRecipe,
    LLMProcessingStatusRecipe,
    LLMResponseRecipe,
    LLMUIModelRecipe,
    LLMAssistantTopicRecipe
];

// Debug output for recipe loading
console.log('[LLMRecipes] Loading recipes:', {
    settingsRecipe: {
        name: LLMSettingsRecipe.name,
        rules: LLMSettingsRecipe.rule.map(r => r.itemprop)
    }
});

export default LLMRecipes;

/**
 * Convert a Topic to an LLMAssistantTopic
 * This ensures all required fields are present and correctly typed
 */
export async function convertToLLMAssistantTopic(topic: Topic, metadata: LLM): Promise<LLMAssistantTopic> {
    // First store the LLM object to get its hash
    const storedLLM = await storeVersionedObject(metadata);
    const llmHash = storedLLM.idHash;

    return {
        $type$: 'LLMAssistantTopic',
        type: 'ai-assistant',
        id: topic.id,  // Keep the base Topic id
        name: topic.name || metadata.llmName,  // Use name as our ID field
        channel: topic.channel,
        capabilities: metadata.capabilities,
        summaryConfigEnabled: false,
        summaryConfigMaxLength: 500,
        summaryLastSummaryText: undefined,
        summaryLastSummaryMessageRange: undefined,
        summaryLastSummaryTimestamp: undefined,
        summaryLastSummaryProvider: undefined,
        metadata: llmHash
    };
}

// Declare module augmentation for ONE object interfaces
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        LLMProcessingStatus: LLMProcessingStatus;
        LLMResponse: LLMResponse;
        LLMUIModel: LLMUIModel;
    }

    export interface OneIdObjectInterfaces {
        LLM: {
            $type$: 'LLM';
            llmName: string;  // Used for ID calculation
        };
        LLMSettings: { 
            $type$: 'LLMSettings';
            llmName: string;  // Used for ID calculation
        };
        LLMAssistantTopic: { 
            $type$: 'LLMAssistantTopic';
            name: string;  // Used for ID calculation
        };
    }

    export interface OneVersionedObjectInterfaces {
        LLM: LLM;
        LLMSettings: LLMSettings;
        LLMAssistantTopic: LLMAssistantTopic;
    }
}
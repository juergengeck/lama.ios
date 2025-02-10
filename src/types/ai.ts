import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from '../types/llm';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { LLMProviderConfig, LocalLLMSettings, CloudLLMSettings } from '../recipes/LLMRecipes';

/**
 * Predefined model definition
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
        contextLength: number;
        quantization: string;
        bundledPath: string;
        downloadUrl: string;
        description: string;
    };
}

/**
 * Interface for managing LLM lifecycle
 */
export interface LLMManager {
    importFromUrl(url: string, knownModelId?: string): Promise<LLM>;
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM>;
    deleteModel(modelId: string): Promise<void>;
    listModels(): Promise<LLM[]>;
    getModelPath(modelId: string): Promise<string>;
    getKnownModels(): LLM[];
    findKnownModel(id: string): LLM | undefined;
    validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLM; issues: string[] };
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
 * Topic configuration for LLM assistants
 */
export interface LLMAssistantTopic {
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
import type { LLM, LLMSettings } from '@src/recipes/llm';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ILLMModel } from './ILLMModel';

/**
 * Interface for LLM provider functionality
 * Abstracts provider-specific implementation details
 */
export interface ILLMProvider {
    /**
     * Get the current model configuration
     */
    getCurrentModel(): LLM | null;

    /**
     * Get the AI model instance
     */
    getModel(): Promise<ILLMModel>;

    /**
     * Update model configuration
     */
    updateModel(metadata: LLM): Promise<void>;

    /**
     * Clean up model resources
     */
    cleanup(): Promise<void>;

    /**
     * Import a model from a file
     */
    importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void>;

    /**
     * Creates a complete LLM contact with identity and topic
     */
    createLLMContact(config: LLMSettings): Promise<{
        personId: SHA256IdHash<Person>;
        topicId: string;
    }>;
} 
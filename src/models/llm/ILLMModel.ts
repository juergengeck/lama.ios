import type { GenerateParams, LLM } from '@src/recipes/llm';

/**
 * Interface for LLM model functionality
 */
export interface ILLMModel {
    /**
     * Generate text using the model
     */
    generate(params: GenerateParams): Promise<{ text: string; tokens: number }>;

    /**
     * Get current model configuration
     */
    getCurrentModel(): LLM | null;

    /**
     * Update model configuration
     */
    updateModel(metadata: LLM): Promise<void>;

    /**
     * Clean up model resources
     */
    cleanup(): Promise<void>;
} 
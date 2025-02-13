import { useEffect, useRef, useState } from 'react';
import type { GenerateParams, GenerateResult, ModelState, GenerationProgressEvent } from '../../models/ai/types';
import type { LLM } from '../../recipes/llm';
import { LLMManager } from '../../models/ai/LLMManager';
import { MLXModel } from '../../models/ai/MLXModel';
import { useOne } from '@src/providers/app/OneProvider';

/**
 * Options for the useLLM hook
 * @interface UseLLMOptions
 * @property {LLM} [model] - The LLM model configuration
 * @property {function} [onError] - Callback for error handling
 * @property {function} [onProgress] - Callback for generation progress updates
 */
interface UseLLMOptions {
  model?: LLM;
  onError?: (error: Error) => void;
  onProgress?: (event: { generatedTokens: number; partialText: string }) => void;
}

/**
 * React hook for managing LLM (Large Language Model) interactions
 * Handles model initialization, state management, and text generation
 * 
 * @param {UseLLMOptions} options - Configuration options for the hook
 * @returns {Object} Hook interface with model state and generation functions
 */
export function useLLM({ model, onError, onProgress }: UseLLMOptions) {
  // Get the global app model from context
  const { model: appModel } = useOne();
  
  // Track the current state of the model
  const [state, setState] = useState<ModelState>('loading');
  
  // Maintain reference to MLX model instance across renders
  const modelRef = useRef<MLXModel>();

  // Initialize the model when dependencies change
  useEffect(() => {
    const initialize = async () => {
      try {
        // Get the model manager
        const modelManager = appModel?.getModelManager();
        if (!modelManager) {
          throw new Error('LLM manager not available');
        }

        // Get current model from manager if none specified
        const models = await modelManager.listModels();
        const currentModel = model || models[0]; // Use first available model if none specified
        if (!currentModel) {
          throw new Error('No model available');
        }

        // Get model path and create implementation
        const modelPath = await modelManager.getModelPath(currentModel.name);
        const mlxModel = new MLXModel(modelPath, {
          contextSize: currentModel.contextLength,
          batchSize: 512
        });

        // Subscribe to progress events
        const unsubscribe = mlxModel.onProgress((event: GenerationProgressEvent) => {
          onProgress?.({
            generatedTokens: event.text.length,
            partialText: event.text
          });
        });

        modelRef.current = mlxModel;
        setState('ready');

        // Store unsubscribe function for cleanup
        return () => {
          unsubscribe();
          modelRef.current?.cleanup();
        };
      } catch (error) {
        setState('error');
        onError?.(error instanceof Error ? error : new Error('Failed to initialize model'));
      }
    };

    const cleanup = initialize();
    return () => {
      cleanup?.then(cleanupFn => cleanupFn?.());
    };
  }, [appModel, model]);

  /**
   * Generate chat responses using the model
   * @param {Array} messages - Array of chat messages with role and content
   * @returns {Promise<GenerateResult>} Generated response with timing information
   */
  const chat = async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!modelRef.current) {
      throw new Error('MLX model not initialized');
    }

    try {
      setState('generating');

      // Configure generation parameters for chat
      const params: GenerateParams = {
        messages: messages.map(m => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content })),
        maxTokens: 2048,        // Maximum length of generated response
        temperature: 0.7,       // Controls randomness (higher = more random)
        topP: 0.9,             // Nucleus sampling threshold
        stopTokens: ['</s>', '\nuser:', '\nassistant:']  // Stop generation at these tokens
      };

      const result = await modelRef.current.generate(params);
      setState('ready');
      return result;
    } catch (err) {
      setState('error');
      const error = err instanceof Error ? err : new Error('Chat failed');
      onError?.(error);
      throw error;
    }
  };

  /**
   * Generate summaries using the model
   * Uses lower temperature for more focused/deterministic output
   * 
   * @param {Array} messages - Array of messages to summarize
   * @returns {Promise<GenerateResult>} Generated summary with timing information
   */
  const summarize = async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!modelRef.current) {
      throw new Error('MLX model not initialized');
    }

    try {
      setState('generating');

      // Configure generation parameters for summarization
      const params: GenerateParams = {
        messages: messages.map(m => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content })),
        maxTokens: 512,         // Shorter output for summaries
        temperature: 0.3,       // Lower temperature for more focused output
        topP: 0.9,             // Nucleus sampling threshold
        stopTokens: ['</s>']    // Stop at end of sequence token
      };

      const result = await modelRef.current.generate(params);
      setState('ready');
      return result;
    } catch (err) {
      setState('error');
      const error = err instanceof Error ? err : new Error('Summarization failed');
      onError?.(error);
      throw error;
    }
  };

  // Return the hook interface
  return {
    state,                     // Current model state
    isInitialized: state === 'ready',  // Whether model is ready for use
    isGenerating: state === 'generating', // Whether model is currently generating
    chat,      // Function for chat generation
    summarize  // Function for summary generation
  };
} 
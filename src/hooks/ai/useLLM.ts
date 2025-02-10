import { useEffect, useRef, useState } from 'react';
import type { GenerateParams, GenerateResult, ModelState, GenerationProgressEvent } from '../../models/ai/types';
import type { LLM } from '@/types/llm';
import { LLMManager } from '../../models/ai/LLMManager';
import { MLXModel } from '../../models/ai/MLXModel';
import type { AIAssistantModel } from '../../models/AIAssistantModel';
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
  
  // Cast the model to AIAssistantModel type for compatibility
  const aiModel = model as unknown as AIAssistantModel;
  
  // Maintain reference to MLX model instance across renders
  const modelRef = useRef<MLXModel>();
  
  // Track the current state of the model
  const [state, setState] = useState<ModelState>('loading');

  // Initialize the model when dependencies change
  useEffect(() => {
    const initialize = async () => {
      try {
        // Verify required dependencies are available
        if (!aiModel || !appModel?.channelManager || !appModel?.leuteModel || !appModel?.topicModel) {
          throw new Error('No AI model, channel manager, leute model, or topic model configured');
        }

        // Get LLMManager instance for model management
        const llmManager = await LLMManager.getInstance(
          aiModel.ownerPersonId,
          appModel.channelManager,
          appModel.leuteModel,
          appModel.topicModel
        );

        // Get the filesystem path for the model weights
        const modelPath = await llmManager.getModelPath(model?.name || '');
        if (!modelPath) {
          throw new Error('Model path not found');
        }

        // Create new MLX model instance with configuration
        const mlxModel = new MLXModel(modelPath, {
          contextSize: 2048,  // Maximum context window size
          batchSize: 512,     // Batch size for inference
          useGPU: true        // Enable GPU acceleration
        });
        modelRef.current = mlxModel;

        // Set up progress event listener for token generation
        mlxModel.onProgress.listen(event => {
          if (onProgress) {
            onProgress({
              generatedTokens: event.text.split(/\s+/).length, // Approximate token count
              partialText: event.text                          // Generated text so far
            });
          }
        });

        // Set up state change listener for model status
        mlxModel.onStateChange.listen(event => {
          setState(event.state);
          if (event.state === 'error' && event.error) {
            onError?.(new Error(event.error));
          }
        });

        // Initialize the model (loads weights and prepares for inference)
        await mlxModel.initialize();
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error('Failed to initialize MLX model'));
      }
    };

    // Start initialization
    initialize();

    // Cleanup function to release model resources on unmount
    return () => {
      modelRef.current?.cleanup();
      modelRef.current = undefined;
    };
  }, [aiModel, onError, onProgress, model, appModel]);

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
      // Configure generation parameters for chat
      const params: GenerateParams = {
        messages: messages.map(m => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content })),
        maxTokens: 2048,        // Maximum length of generated response
        temperature: 0.7,       // Controls randomness (higher = more random)
        topP: 0.9,             // Nucleus sampling threshold
        stopTokens: ['</s>', '\nuser:', '\nassistant:']  // Stop generation at these tokens
      };

      return await modelRef.current.generate(params);
    } catch (err) {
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
      // Configure generation parameters for summarization
      const params: GenerateParams = {
        messages: messages.map(m => ({ role: m.role as 'system' | 'user' | 'assistant', content: m.content })),
        maxTokens: 512,         // Shorter output for summaries
        temperature: 0.3,       // Lower temperature for more focused output
        topP: 0.9,             // Nucleus sampling threshold
        stopTokens: ['</s>']    // Stop at end of sequence token
      };

      return await modelRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Summarization failed');
      onError?.(error);
      throw error;
    }
  };

  // Return the hook interface
  return {
    isInitialized: !!modelRef.current,  // Whether model is ready for use
    isGenerating: state === 'generating', // Whether model is currently generating
    chat,      // Function for chat generation
    summarize  // Function for summary generation
  };
} 
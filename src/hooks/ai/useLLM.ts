import { useCallback, useEffect, useRef, useState } from 'react';
import { useOne } from '@src/providers/app/OneProvider';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import type { GenerateParams, GenerateResult, GenerationProgressEvent, ModelState } from '../../models/ai/types';
import { LlamaProvider } from '../../models/ai/providers/LlamaProvider';
import type { AIAssistantModel } from '../../models/AIAssistantModel';
import type { LocalAISettings } from '@/types/ai';

interface UseLLMOptions {
  onError?: (error: Error) => void;
  onProgress?: (event: GenerationProgressEvent) => void;
}

function isLocalAISettings(settings: any): settings is LocalAISettings {
  return 'modelBlobHash' in settings;
}

export function useLLM({ onError, onProgress }: UseLLMOptions = {}) {
  const { model } = useOne();
  const aiModel = model?.topicModel as unknown as AIAssistantModel;
  const providerRef = useRef<LlamaProvider>();
  const [state, setState] = useState<ModelState>('loading');

  // Initialize provider with current settings
  useEffect(() => {
    const config = aiModel?.getProviderConfig('local');
    if (!config?.enabled || !config.settings || !isLocalAISettings(config.settings)) return;
    if (!config.settings.modelBlobHash) return;

    const provider = new LlamaProvider(config.settings.modelBlobHash as SHA256Hash<BLOB>);
    providerRef.current = provider;

    // Register event listeners
    provider.onProgress.listen(event => {
      onProgress?.(event);
    });

    provider.onStateChange.listen(event => {
      setState(event.state);
      if (event.state === 'error' && event.error) {
        onError?.(new Error(event.error));
      }
    });

    // Initialize provider
    provider.initialize()
      .catch(err => {
        onError?.(err instanceof Error ? err : new Error('Failed to initialize LLM provider'));
      });

    return () => {
      provider.cleanup();
      providerRef.current = undefined;
    };
  }, [aiModel, onError, onProgress]);

  const chat = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!providerRef.current) {
      throw new Error('LLM provider not initialized');
    }

    try {
      // Format messages into a prompt
      const prompt = messages.map(m => 
        `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`
      ).join('\n\n') + '\n\nAssistant:';

      const params: GenerateParams = {
        input: prompt,
        maxTokens: 1024,
        temperature: 0.7,
        topP: 0.95,
        stream: true
      };

      return await providerRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Chat failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  const summarize = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!providerRef.current) {
      throw new Error('LLM provider not initialized');
    }

    try {
      // Create a summarization prompt
      const conversationText = messages.map(m => 
        `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`
      ).join('\n\n');

      const prompt = `Please provide a concise summary of the following conversation:\n\n${conversationText}\n\nSummary:`;

      const params: GenerateParams = {
        input: prompt,
        maxTokens: 512, // Shorter for summaries
        temperature: 0.3, // Lower temperature for more focused output
        topP: 0.95,
        stream: true
      };

      return await providerRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Summarization failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  return {
    isInitialized: !!providerRef.current,
    isGenerating: state === 'generating',
    chat,
    summarize
  };
} 
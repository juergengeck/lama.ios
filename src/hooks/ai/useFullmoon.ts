import { useEffect, useRef, useCallback } from 'react';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel.js';
import { ExpoFullmoon, type FullmoonConfig, type GenerateParams, type GenerateResult, type GenerationProgressEvent } from 'expo-fullmoon';
import type { LocalAISettings } from '@/types/ai';

interface UseFullmoonOptions {
  onError?: (error: Error) => void;
  onProgress?: (event: GenerationProgressEvent) => void;
}

function isLocalAISettings(settings: any): settings is LocalAISettings {
  return 'modelBlobHash' in settings;
}

export function useFullmoon({ onError, onProgress }: UseFullmoonOptions = {}) {
  const { model } = useOne();
  const aiModel = model?.topicModel as unknown as AIAssistantModel;
  const fullmoonRef = useRef<ExpoFullmoon>();

  // Initialize Fullmoon with current settings
  useEffect(() => {
    const config = aiModel?.getProviderConfig('local');
    if (!config?.enabled || !config.settings || !isLocalAISettings(config.settings)) return;

    const fullmoon = new ExpoFullmoon();
    fullmoonRef.current = fullmoon;

    // Register event listeners
    fullmoon.onProgress.listen(event => {
      onProgress?.(event);
    });

    // Initialize with config
    const fullmoonConfig: FullmoonConfig = {
      modelPath: config.settings.modelBlobHash ?? '',
      nGpuLayers: config.settings.nGpuLayers ?? 0,
      threads: config.settings.threads ?? 4,
      batchSize: config.settings.batchSize ?? 512
    };

    fullmoon.initialize(fullmoonConfig).catch(err => {
      onError?.(err instanceof Error ? err : new Error('Failed to initialize Fullmoon'));
    });

    return () => {
      fullmoon.cleanup();
      fullmoonRef.current = undefined;
    };
  }, [aiModel, onError, onProgress]);

  const chat = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!fullmoonRef.current) {
      throw new Error('Fullmoon not initialized');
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

      return await fullmoonRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Chat failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  const summarize = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<GenerateResult> => {
    if (!fullmoonRef.current) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      // Format messages for summarization
      const content = messages.map(m => 
        `${m.role === 'user' ? 'Human' : 'Assistant'}: ${m.content}`
      ).join('\n\n');

      const prompt = `Summarize the following conversation:\n\n${content}\n\nSummary:`;

      const params: GenerateParams = {
        input: prompt,
        maxTokens: 256,
        temperature: 0.3,
        topP: 0.95,
        stream: true
      };

      return await fullmoonRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Summary failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  const complete = useCallback(async (
    prompt: string
  ): Promise<GenerateResult> => {
    if (!fullmoonRef.current) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      const params: GenerateParams = {
        input: prompt,
        maxTokens: 512,
        temperature: 0.7,
        topP: 0.95,
        stream: true
      };

      return await fullmoonRef.current.generate(params);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Completion failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  return {
    isInitialized: !!fullmoonRef.current,
    chat,
    summarize,
    complete
  };
} 
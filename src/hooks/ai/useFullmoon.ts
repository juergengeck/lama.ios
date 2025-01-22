import { useEffect, useRef, useCallback } from 'react';
import { useInstance } from '@refinio/one.core/lib/hooks.js';
import { AIAssistantModel } from '../../models/AIAssistantModel.js';
import { FullmoonBridge, type FullmoonConfig, type FullmoonResponse } from '../../native/FullmoonBridge.js';

interface UseFullmoonOptions {
  onError?: (error: Error) => void;
}

export function useFullmoon({ onError }: UseFullmoonOptions = {}) {
  const instance = useInstance();
  const model = instance.getModel(AIAssistantModel);
  const bridgeRef = useRef<FullmoonBridge>();

  // Initialize Fullmoon with current settings
  useEffect(() => {
    const config = model.getProviderConfig('local');
    if (!config?.enabled || !config.settings) return;

    const fullmoonConfig: FullmoonConfig = {
      threads: config.settings.threads ?? 4,
      batchSize: config.settings.batchSize ?? 512,
      temperature: config.settings.temperature ?? 0.7,
      modelPath: config.settings.modelPath ?? ''
    };

    const bridge = new FullmoonBridge(fullmoonConfig);
    bridgeRef.current = bridge;

    bridge.initialize().catch(err => {
      onError?.(err instanceof Error ? err : new Error('Failed to initialize Fullmoon'));
    });

    return () => {
      bridge.cleanup().catch(console.error);
      bridgeRef.current = undefined;
    };
  }, [model, onError]);

  // Update config when settings change
  useEffect(() => {
    const config = model.getProviderConfig('local');
    if (!config?.enabled || !config.settings || !bridgeRef.current) return;

    bridgeRef.current.updateConfig({
      threads: config.settings.threads,
      batchSize: config.settings.batchSize,
      temperature: config.settings.temperature,
      modelPath: config.settings.modelPath
    }).catch(err => {
      onError?.(err instanceof Error ? err : new Error('Failed to update Fullmoon config'));
    });
  }, [model, onError]);

  const chat = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<FullmoonResponse> => {
    if (!bridgeRef.current) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      return await bridgeRef.current.chat(messages);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Chat failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  const summarize = useCallback(async (
    messages: { role: string; content: string }[]
  ): Promise<FullmoonResponse> => {
    if (!bridgeRef.current) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      return await bridgeRef.current.summarize(messages);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Summary failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  const complete = useCallback(async (
    prompt: string
  ): Promise<FullmoonResponse> => {
    if (!bridgeRef.current) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      return await bridgeRef.current.complete(prompt);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Completion failed');
      onError?.(error);
      throw error;
    }
  }, [onError]);

  return {
    isInitialized: !!bridgeRef.current,
    chat,
    summarize,
    complete
  };
} 
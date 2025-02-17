import { useEffect, useState } from 'react';
import { useInstance } from '@src/providers/app/useInstance';
import { LLMManager } from '@src/models/llm/LLMManager';

export function useLLMSettings() {
  const { instance } = useInstance();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    const checkLLMManager = async () => {
      if (!instance?.topicModel || !instance?.leuteModel || !instance?.channelManager) {
        setError('Required models not available');
        setIsLoading(false);
        return;
      }

      try {
        // Get owner's identity
        const me = await instance.leuteModel.me();
        const profile = await me.mainProfile();
        if (!profile) {
          setError('Profile not available');
          setIsLoading(false);
          return;
        }

        // Initialize LLM manager
        const llmManager = await LLMManager.getInstance(
          profile.personId,
          instance.channelManager,
          instance.leuteModel,
          instance.topicModel,
          instance.settingsManager
        );

        if (!llmManager) {
          setError('LLM manager not ready');
          setIsLoading(true);
          return;
        }

        setError(undefined);
        setIsLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to initialize LLM manager');
        setIsLoading(false);
      }
    };

    checkLLMManager();
  }, [instance]);

  return {
    isLoading,
    error
  };
} 
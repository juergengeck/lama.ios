import { useInstance } from '@src/providers/app/useInstance';
import { useEffect, useState, useCallback } from 'react';
import type { LLMSummaryConfig } from '@src/types/llm';
import type { LLMProviderConfig, LocalLLMSettings } from '@src/recipes/LLMRecipes';
import { LLMManager } from '@src/models/ai/LLMManager';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';

/**
 * Hook for managing LLM settings
 */
export function useLLMSettings() {
  const { instance } = useInstance();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [llmManager, setLLMManager] = useState<LLMManager | null>(null);
  
  // Initialize LLM manager when instance is ready
  useEffect(() => {
    if (!instance?.topicModel || !instance?.leuteModel || !instance?.channelManager) {
      console.log('[useLLMSettings] Missing required models');
      return;
    }

    const initLLM = async () => {
      if (isLoading) return;
      setIsLoading(true);
      setError(null);
      
      try {
        // Get owner's identity
        const me = await instance.leuteModel.me();
        const profile = await me.mainProfile();
        if (!profile) {
          throw new Error('Profile not available');
        }

        // Initialize LLM manager
        const manager = await LLMManager.getInstance(
          profile.personId,
          instance.channelManager,
          instance.leuteModel,
          instance.topicModel
        );
        setLLMManager(manager);
        console.log('[useLLMSettings] LLM manager initialized');

      } catch (err) {
        console.error('[useLLMSettings] Failed to initialize LLM:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize LLM');
      } finally {
        setIsLoading(false);
      }
    };

    initLLM();
  }, [instance]);

  const handleUpdate = useCallback(async <T extends LLMProviderConfig['type']>(
    providerId: T, 
    config: Partial<LLMProviderConfig> & { type: T, settings?: any }
  ) => {
    if (!llmManager) {
      console.error('[useLLMSettings] LLM manager not ready');
      return;
    }
    
    try {
      setError(null);
      setIsLoading(true);

      // Store updated config
      await storeVersionedObject(config);

      // For Local LLM, validate and update the config
      if (providerId === 'local' && config.settings) {
        console.log('[useLLMSettings] Updating Local LLM config:', config);
        const models = await llmManager.listModels();
        const model = models.find(m => m.name === config.modelName);
        if (model && 'threads' in config.settings) {
          // Update model settings
          const localSettings = config.settings as LocalLLMSettings;
          model.threads = localSettings.threads;
          await storeVersionedObject(model);
        }
      }

    } catch (err) {
      console.error('[useLLMSettings] Failed to update provider:', err);
      setError(err instanceof Error ? err.message : 'Failed to update provider settings');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [llmManager]);

  const handleUpdateSummary = useCallback(async (config: Partial<LLMSummaryConfig>) => {
    if (!llmManager) {
      console.error('[useLLMSettings] LLM manager not ready');
      return;
    }
    
    try {
      setError(null);
      setIsLoading(true);
      
      // Update the local state
      // If summary is being enabled/disabled, update the local provider
      if (typeof config.enabled !== 'undefined') {
        const models = await llmManager.listModels();
        const model = models[0]; // Get first available model
        if (model) {
          // Update model capabilities
          model.capabilities = config.enabled 
            ? [...model.capabilities, 'summarize']
            : model.capabilities.filter(c => c !== 'summarize');
          await storeVersionedObject(model);
        }
      }
    } catch (err) {
      console.error('[useLLMSettings] Failed to update summary config:', err);
      setError(err instanceof Error ? err.message : 'Failed to update summary settings');
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [llmManager]);

  return {
    isLoading,
    error,
    handleUpdate,
    handleUpdateSummary
  };
} 
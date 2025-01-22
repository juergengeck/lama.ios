import { useCallback } from 'react';
import { useInstance } from '@refinio/one.core/lib/hooks.js';
import type { AIProviderConfig, AISummaryConfig } from '../../types/ai.js';
import { AIAssistantModel } from '../../models/AIAssistantModel.js';

export function useAISettings() {
  const instance = useInstance();
  const model = instance.getModel(AIAssistantModel);

  const updateProvider = useCallback(async (
    providerId: string, 
    config: Partial<AIProviderConfig>
  ) => {
    await model.updateProviderConfig(providerId, config);
  }, [model]);

  const updateSummary = useCallback(async (
    config: Partial<AISummaryConfig>
  ) => {
    await model.updateSummaryConfig(config);
  }, [model]);

  return {
    providerConfigs: model._topic.providerConfigs,
    summaryConfig: model._topic.summary.config,
    updateProvider,
    updateSummary
  };
} 
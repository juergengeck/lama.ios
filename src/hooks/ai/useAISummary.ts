import { useCallback, useEffect, useState } from 'react';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import { useLLM } from './useLLM';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes';
import type { LLMSummaryConfig } from '../../recipes/llm';
import type { LLM } from '../../recipes/llm';

interface UseAISummaryOptions {
  onError?: (error: Error) => void;
  onProgress?: (event: { generatedTokens: number; partialText: string; }) => void;
}

function isLocalLLM(model: LLM | null): model is LLM {
  return model !== null && model.modelType === 'local' && 'threads' in model;
}

export function useAISummary({ onError, onProgress }: UseAISummaryOptions = {}) {
  const { model } = useOne();
  const aiModel = model?.topicModel as unknown as AIAssistantModel;
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!aiModel) return;

    // Get current model
    const currentModel = aiModel.getCurrentModel();
    if (!currentModel || !isLocalLLM(currentModel)) return;

    // Update summary if needed
    const updateSummary = async () => {
      try {
        await aiModel.updateModel({
          ...currentModel,
          lastUsed: new Date().toISOString(),
          usageCount: currentModel.usageCount + 1
        });
      } catch (error) {
        onError?.(error as Error);
      }
    };

    updateSummary();
  }, [aiModel, onError]);

  const getSummary = useCallback(() => {
    if (!aiModel) return undefined;
    const currentModel = aiModel.getCurrentModel();
    if (!currentModel || !isLocalLLM(currentModel)) return undefined;
    return {
      text: '',
      messageRange: ['', ''],
      timestamp: currentModel.lastInitialized,
      provider: 'local'
    };
  }, [aiModel]);

  return {
    isGenerating,
    getSummary
  };
} 
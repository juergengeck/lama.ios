import { useCallback, useEffect, useState } from 'react';
import { useInstance } from '@refinio/one.core/lib/hooks.js';
import { AIAssistantModel } from '../../models/AIAssistantModel.js';
import { useFullmoon } from './useFullmoon.js';
import type { Message } from '@refinio/one.models/lib/models/Chat/Message.js';

interface UseAISummaryOptions {
  onError?: (error: Error) => void;
}

export function useAISummary({ onError }: UseAISummaryOptions = {}) {
  const instance = useInstance();
  const model = instance.getModel(AIAssistantModel);
  const fullmoon = useFullmoon({ onError });
  const [generating, setGenerating] = useState(false);

  // Check if we need to generate a new summary
  useEffect(() => {
    const config = model._topic.summary;
    if (!config.enabled || generating) return;

    const messages = model.getMessages();
    if (!messages.length) return;

    const lastSummary = config.lastSummary;
    const messageCount = messages.length;

    // Generate if we have no summary or passed the interval
    if (!lastSummary || messageCount >= config.config.interval) {
      generateSummary(messages).catch(console.error);
    }
  }, [model, fullmoon, generating]);

  const generateSummary = useCallback(async (messages: Message[]) => {
    if (!fullmoon.isInitialized) return;

    try {
      setGenerating(true);

      // Format messages for Fullmoon
      const formattedMessages = messages.map(msg => ({
        role: msg.sender === 'user' ? 'user' : 'assistant',
        content: msg.content
      }));

      // Generate summary
      const response = await fullmoon.summarize(formattedMessages);

      // Update model with new summary
      await model.generateSummary(messages, 'local');

      return response;
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to generate summary');
      onError?.(error);
      throw error;
    } finally {
      setGenerating(false);
    }
  }, [fullmoon, model, onError]);

  const getCurrentSummary = useCallback(() => {
    return model._topic.summary.lastSummary;
  }, [model]);

  return {
    generating,
    generateSummary,
    getCurrentSummary
  };
} 
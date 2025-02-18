/**
 * AI Chat Component
 * 
 * Extends the base Chat component with AI capabilities.
 * Supports both local and cloud AI providers.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type { AIAssistantModel } from '@src/models/AIAssistantModel';
import type { ModelState, LLMUIModel } from '@src/recipes/llm';
import type { ChatMessage } from '@src/models/chat/types';
import { Chat } from './Chat';
import { ChatHeader } from './ChatHeader';
import { useTranslation } from 'react-i18next';

interface AIChatProps {
  /**
   * Chat model instance
   */
  chatModel: ChatModel;

  /**
   * AI model instance
   */
  aiModel: AIAssistantModel;

  /**
   * Selected model
   */
  selectedModel: LLMUIModel | null;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Topic ID
   */
  topicId?: string;

  onError?: (error: Error) => void;
  onProgress?: (progress: { generatedTokens: number; partialText: string }) => void;
  onModelSelect?: (model: LLMUIModel) => void;
}

/**
 * AI Chat component that integrates with the chat UI
 * Uses AIAssistantModel for model management and message handling
 */
export function AIChat({
  chatModel,
  aiModel,
  selectedModel,
  loading = false,
  topicId,
  onError,
  onProgress,
  onModelSelect
}: AIChatProps) {
  const { t } = useTranslation();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [modelState, setModelState] = useState<ModelState>('loading');

  // Initialize topic room if topicId provided
  useEffect(() => {
    if (!topicId) return;

    aiModel.enterTopicRoom(topicId).catch(err => {
      onError?.(err instanceof Error ? err : new Error('Failed to enter topic room'));
    });
  }, [topicId, aiModel, onError]);

  // Handle model state changes
  useEffect(() => {
    if (!aiModel) return;

    const handleModelStatus = async () => {
      try {
        const status = await aiModel.getModelStatus();
        setModelState(status.state);
        if (status.state === 'error') {
          onError?.(new Error('Model initialization failed'));
        }
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error('Failed to get model status'));
      }
    };

    handleModelStatus();
    // Poll for status updates
    const interval = setInterval(handleModelStatus, 1000);
    return () => clearInterval(interval);
  }, [aiModel, onError]);

  const handleSendMessage = async (content: string) => {
    if (isProcessing) return;

    try {
      // Start processing
      setIsProcessing(true);
      setIsGenerating(true);
      setStreamingText('');

      // Send message through chat model
      await chatModel.sendMessage(content);

      // The ChatModel will handle the message sending and persistence
      // AIAssistantModel will pick up the message through channel updates
      // and process it automatically

    } catch (err) {
      onError?.(err instanceof Error ? err : new Error('Failed to send message'));
    } finally {
      setIsProcessing(false);
      setIsGenerating(false);
      setStreamingText('');
    }
  };

  const getStatusMessage = () => {
    if (!selectedModel) {
      return t('chat.status.selectModel');
    }
    if (modelState === 'loading') {
      return t('chat.status.initializing');
    }
    if (isGenerating) {
      return t('chat.status.generating');
    }
    return t('chat.status.ready');
  };

  return (
    <View style={{ flex: 1 }}>
      <ChatHeader
        topicName={selectedModel?.name || t('chat.defaultTitle')}
        topicDescription={getStatusMessage()}
        status={modelState === 'ready' ? 'connected' : 'connecting'}
        selectedModel={selectedModel}
        onModelSelect={onModelSelect}
      />
      <Chat
        chatModel={chatModel}
        onSendMessage={handleSendMessage}
        loading={isProcessing}
        streamingText={streamingText}
      />
    </View>
  );
} 
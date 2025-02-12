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
import type { LLMUIModel } from '@src/types/llm';
import type { LLM, LLMDefinition } from '@src/types/llm';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import { Chat } from './Chat';
import { ChatHeader } from './ChatHeader';
import { ModelSelector } from './ModelSelector';
import { useTranslation } from 'react-i18next';
import type { ModelStateEvent, GenerationProgressEvent } from '@src/models/ai/types';
import { LLMManager } from '../../models/ai/LLMManager';
import type { LamaOneModel } from '@src/models/ai/LamaOneModel';
import type { ClaudeService } from '@src/services/ClaudeService';

interface AIChatProps {
  /**
   * Chat model instance
   */
  chatModel: ChatModel;

  /**
   * AI model instance
   */
  aiModel: LamaOneModel;

  /**
   * Claude service instance
   */
  claudeService?: ClaudeService;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Topic ID
   */
  topicId?: string;

  onError?: (error: Error) => void;
  onProgress?: (event: { text: string; tokens: number }) => void;
}

/**
 * AI Chat component that integrates LamaOneModel and Claude with the chat UI
 * Handles streaming responses while maintaining compatibility with the chat architecture
 */
export function AIChat({
  chatModel,
  aiModel,
  claudeService,
  loading = false,
  topicId,
  onError,
  onProgress
}: AIChatProps) {
  const { t } = useTranslation();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [selectedModel, setSelectedModel] = useState<LLMUIModel | null>(null);
  const [availableModels, setAvailableModels] = useState<LLMUIModel[]>([]);
  const [status, setStatus] = useState(() => aiModel.getStatus());

  // Update status when model state changes
  useEffect(() => {
    const unsubscribe = aiModel.onStateChange.listen((event: ModelStateEvent) => {
      setStatus(aiModel.getStatus());
      if (event.error) {
        onError?.(new Error(event.error));
      }
    });
    return () => unsubscribe();
  }, [aiModel, onError]);

  // Handle streaming progress
  useEffect(() => {
    const unsubscribe = aiModel.onProgress.listen((event: GenerationProgressEvent) => {
      setStreamingText(prev => prev + event.partialText);
      onProgress?.({
        text: event.partialText,
        tokens: event.generatedTokens
      });
    });
    return () => unsubscribe();
  }, [aiModel, onProgress]);

  const handleModelSelect = useCallback(async (model: LLMUIModel) => {
    setSelectedModel(model);
    try {
      await aiModel.initialize();
    } catch (err) {
      onError?.(err instanceof Error ? err : new Error('Failed to initialize model'));
    }
  }, [aiModel, onError]);

  const handleSendMessage = async (content: string) => {
    if (isProcessing) return;

    try {
      // Start processing
      setIsProcessing(true);
      setIsGenerating(true);
      setStreamingText('');

      // First send user message
      await chatModel.sendMessage(content);

      // Generate response based on selected model
      if (selectedModel?.type === 'anthropic' && claudeService) {
        // Use Claude service
        const messages = [{ role: 'user', content }];
        const response = await claudeService.streamChat(
          messages,
          (token) => {
            setStreamingText(prev => prev + token);
            onProgress?.({
              text: token,
              tokens: 1 // Claude doesn't provide token count in streaming mode
            });
          },
          selectedModel.temperature || 0.7,
          selectedModel.maxTokens || 4096
        );

        // Send complete AI message
        await chatModel.sendMessage(response.content);
      } else {
        // Use local model
        const result = await aiModel.generate({
          input: content,
          maxTokens: selectedModel?.maxTokens || 2048,
          temperature: selectedModel?.temperature || 0.7,
          topP: 0.9,
          stopTokens: ['</s>', '\nuser:', '\nassistant:']
        });

        // Send complete AI message
        await chatModel.sendMessage(result.text);
      }

    } catch (err) {
      onError?.(err instanceof Error ? err : new Error('Failed to send message'));
    } finally {
      setIsProcessing(false);
      setIsGenerating(false);
      setStreamingText('');
    }
  };

  // Render status message
  const getStatusMessage = useCallback(() => {
    if (!selectedModel) {
      return t('chat.status.selectModel');
    }
    if (!status.isInitialized && selectedModel.type !== 'anthropic') {
      return t('chat.status.initializing');
    }
    if (isGenerating) {
      return t('chat.status.generating');
    }
    if (selectedModel.type === 'anthropic') {
      return t('chat.status.ready.claude');
    }
    if (status.metalEnabled) {
      return t('chat.status.ready.metal');
    }
    if (status.metalReason) {
      return t('chat.status.ready.cpu', { reason: status.metalReason });
    }
    return t('chat.status.ready.default');
  }, [status, isGenerating, selectedModel, t]);

  return (
    <View style={{ flex: 1 }}>
      <ChatHeader
        topicName={selectedModel?.name || t('chat.defaultTitle')}
        topicDescription={getStatusMessage()}
        status={status.isInitialized || selectedModel?.type === 'anthropic' ? 'connected' : 'connecting'}
        selectedModel={selectedModel}
        onModelSelect={handleModelSelect}
      />
      <ModelSelector
        selectedModel={selectedModel}
        models={availableModels}
        onSelect={handleModelSelect}
      />
      <Chat
        chatModel={chatModel}
        loading={loading || isProcessing}
        onSendMessage={handleSendMessage}
        streamingText={streamingText}
        isGenerating={isGenerating}
      />
    </View>
  );
} 
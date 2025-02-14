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
import type { LLMProviderConfig, BaseLLMSettings } from '@src/recipes/llm-types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import { Chat } from './Chat';
import { ChatHeader } from './ChatHeader';
import { ModelSelector } from './ModelSelector';
import { useTranslation } from 'react-i18next';
import type { ModelState, ModelStateEvent, GenerationProgressEvent } from '@src/models/ai/types';
import { LLMManager } from '../../models/ai/LLMManager';
import type { LamaOneModel } from '@src/models/ai/LamaOneModel';
import type { ClaudeService } from '@src/services/ClaudeService';
import type { LLM } from '@src/recipes/llm';
import type { LLMUIModel } from '@src/types/llm';

/**
 * Convert LLM to LLMUIModel for UI display
 */
function toLLMUIModel(llm: LLM): LLMUIModel {
  return {
    $type$: 'Recipe',
    type: 'LLM',
    id: llm.name, // Use name as ID since it's unique
    name: llm.name as OneObjectTypeNames,
    description: `${llm.name} (${llm.architecture})`,
    isLocal: llm.modelType === 'local',
    capabilities: llm.capabilities,
    rule: [] // No rules needed for UI display
  };
}

interface AIChatProps {
  /**
   * Chat model instance
   */
  chatModel: ChatModel;

  /**
   * AI model instance
   */
  aiModel?: LamaOneModel;

  /**
   * Claude service instance
   */
  claudeService?: ClaudeService;

  /**
   * Selected model
   */
  selectedModel?: LLM;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Topic ID
   */
  topicId?: string;

  onError?: (error: Error) => void;
  onProgress?: (event: GenerationProgressEvent) => void;
}

/**
 * AI Chat component that integrates LamaOneModel and Claude with the chat UI
 * Handles streaming responses while maintaining compatibility with the chat architecture
 */
export function AIChat({
  chatModel,
  aiModel,
  claudeService,
  selectedModel,
  loading = false,
  topicId,
  onError,
  onProgress
}: AIChatProps) {
  const { t } = useTranslation();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [availableModels, setAvailableModels] = useState<LLM[]>([]);
  const [modelState, setModelState] = useState<ModelState>('loading');

  // Update state when model state changes
  useEffect(() => {
    if (!aiModel) return;

    const handleStateChange = (event: ModelStateEvent) => {
      setModelState(event.state);
      if (event.error) {
        onError?.(new Error(event.error));
      }
    };

    const unsubscribe = aiModel.onStateChange.listen(handleStateChange);
    return () => {
      unsubscribe();
    };
  }, [aiModel, onError]);

  // Handle streaming progress
  useEffect(() => {
    if (!aiModel) return;

    const handleProgress = (event: GenerationProgressEvent) => {
      if (event.text) {
        setStreamingText(prev => prev + event.text);
        onProgress?.(event);
      }
    };

    const unsubscribe = aiModel.onProgress.listen(handleProgress);
    return () => {
      unsubscribe();
    };
  }, [aiModel, onProgress]);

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
      if (selectedModel?.modelType === 'anthropic' && claudeService) {
        // Get conversation history
        const history = chatModel.getMessages();
        
        // Convert messages to Claude format
        const messages = history.map(msg => ({
          role: msg.isUser ? 'user' as const : 'assistant' as const,
          content: msg.text
        }));

        // Add current message
        messages.push({ role: 'user' as const, content });

        // Use Claude service with history
        const response = await claudeService.streamChat(
          messages,
          (token) => {
            setStreamingText(prev => prev + token);
            onProgress?.({
              text: token,
              done: false
            });
          },
          0.7, // Default temperature
          4096 // Default max tokens
        );

        // Send complete AI message
        await chatModel.sendMessage(response.content);
      } else if (selectedModel?.modelType === 'local' && aiModel) {
        // Use local model
        const result = await aiModel.generate({
          prompt: content,
          maxTokens: 2048, // Default max tokens
          temperature: 0.7, // Default temperature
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

  const getStatusMessage = () => {
    if (!selectedModel) {
      return t('chat.status.selectModel');
    }
    if (modelState === 'loading' && selectedModel.modelType !== 'anthropic') {
      return t('chat.status.initializing');
    }
    if (isGenerating) {
      return t('chat.status.generating');
    }
    if (selectedModel.modelType === 'anthropic') {
      return t('chat.status.ready.claude');
    }
    return t('chat.status.ready');
  };

  // Convert LLM models to UI models
  const uiSelectedModel = selectedModel ? toLLMUIModel(selectedModel) : null;
  const uiAvailableModels = availableModels.map(toLLMUIModel);

  // Handle model selection
  const handleUIModelSelect = (model: LLMUIModel) => {
    // Find the corresponding LLM model
    const llmModel = availableModels.find(m => m.name === model.id);
    if (llmModel && onModelSelect) {
      onModelSelect(llmModel);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ChatHeader
        topicName={selectedModel?.name || t('chat.defaultTitle')}
        topicDescription={getStatusMessage()}
        status={modelState === 'ready' || selectedModel?.modelType === 'anthropic' ? 'connected' : 'connecting'}
        selectedModel={uiSelectedModel}
        onModelSelect={handleUIModelSelect}
        availableModels={uiAvailableModels}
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
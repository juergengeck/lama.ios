/**
 * AI Chat Component
 * 
 * Extends the base Chat component with AI capabilities.
 * Supports both local and cloud AI providers.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { Chat } from './Chat';
import { ChatHeader } from './ChatHeader';
import { LLMSelector } from './AIModelSelector';
import type { LLMUIModel, LLM, LLMDefinition } from '@src/types/llm';
import type { OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import type { GenerationProgressEvent } from '../../models/ai/types';
import { LLMManager } from '@src/models/ai/LLMManager';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel';

/**
 * Interface for the AIAssistantModel as used in this component
 */
interface AIAssistantModelInterface {
  // Properties
  ownerPersonId: SHA256IdHash<Person>;
  channelManager: ChannelManager;
  leuteModel: LeuteModel;
  
  // Methods
  initializeAITopics(): Promise<void>;
  enterTopicRoom(topicId: string): Promise<void>;
  getModelStatus(): Promise<{
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }>;
  setupAIAssistant(model: LLM): Promise<void>;
  getAIContacts(): Promise<any[]>; // Returns SomeoneModels
  createNewTopic(name: string): Promise<string>;
  setModel(model: LLM): Promise<void>;
  generate(params: {
    input: string;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    stopTokens?: string[];
  }): Promise<{
    text: string;
    tokens?: number;
    timeToGenerate?: number;
  }>;
}

interface AIChatProps {
  /**
   * Chat model instance
   */
  chatModel: ChatModel;

  /**
   * AI model instance
   */
  aiModel: AIAssistantModelInterface;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Topic ID
   */
  topicId: string;

  onError?: (error: Error) => void;
  onProgress?: (event: GenerationProgressEvent) => void;
}

export function AIChat({
  chatModel,
  aiModel,
  loading = false,
  topicId,
  onError,
  onProgress
}: AIChatProps) {
  const { t } = useTranslation();
  const [selectedModel, setSelectedModel] = useState<LLMUIModel | null>(null);
  const [availableModels, setAvailableModels] = useState<LLMUIModel[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState<{
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }>({
    isInitialized: false,
    metalEnabled: false
  });

  // Initialize AI model and get available models
  useEffect(() => {
    const initialize = async () => {
      try {
        // Get LLM manager instance
        const llmManager = await LLMManager.getInstance({
          channelManager: aiModel.channelManager,
          leuteModel: aiModel.leuteModel,
          ownerPersonId: aiModel.ownerPersonId
        });
        
        // Get known models and convert to UI format
        const knownModels = llmManager.getKnownModels();
        const uiModels: LLMUIModel[] = knownModels.map((model: LLMDefinition) => ({
          $type$: 'Recipe',
          type: 'LLM',
          id: model.id,
          name: model.name as OneObjectTypeNames,
          description: `${model.parameters.toLocaleString()} parameters, ${(model.size / 1024 / 1024).toFixed(1)}MB`,
          isLocal: true,
          capabilities: model.capabilities,
          rule: []
        }));
        
        setAvailableModels(uiModels);

        // Initialize AI topics if needed
        await aiModel.initializeAITopics();

        // Enter topic room if we have a topic ID
        if (topicId) {
          await aiModel.enterTopicRoom(topicId);
        }
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error('Failed to initialize topic'));
      }
    };
    initialize();
  }, [topicId, aiModel]);

  // Get model status on mount
  useEffect(() => {
    const checkStatus = async () => {
      try {
        const modelStatus = await aiModel.getModelStatus();
        setStatus({
          isInitialized: modelStatus.isInitialized,
          metalEnabled: modelStatus.metalEnabled,
          metalReason: modelStatus.metalReason
        });
      } catch (err) {
        onError?.(err instanceof Error ? err : new Error('Failed to get model status'));
      }
    };
    checkStatus();
  }, [aiModel, onError]);

  const handleModelSelect = async (model: LLMUIModel) => {
    try {
      setSelectedModel(model);
      setIsProcessing(true);

      // Convert LLMUIModel to LLM
      const now = new Date().toISOString();
      const currentTime = Date.now();
      const llmModel: LLM = {
        $type$: 'LLM',
        filename: model.name,
        modelType: model.isLocal ? 'local' : 'cloud',
        active: true,
        deleted: false,
        creator: 'system',
        created: currentTime,
        modified: currentTime,
        createdAt: now,
        lastUsed: now,
        name: model.name,
        capabilities: model.capabilities,
        size: 0,
        lastInitialized: currentTime,
        usageCount: 0,
        personId: aiModel.ownerPersonId,
        parameters: {
          temperature: 0.7,
          maxTokens: 2048,
          threads: 4
        }
      };

      // Set up AI assistant for this model
      await aiModel.setupAIAssistant(llmModel);

      // Get AI contacts after setup
      const contacts = await aiModel.getAIContacts();
      for (const contact of contacts) {
        const name = await contact.getMainProfileDisplayName();
        if (name === model.name) {
          // Create a new topic for this model if we don't have one
          if (!topicId) {
            const newTopicId = await aiModel.createNewTopic(name);
            await aiModel.enterTopicRoom(newTopicId);
          }
          break;
        }
      }

      await aiModel.setModel(llmModel);
    } catch (err) {
      onError?.(err instanceof Error ? err : new Error('Failed to select model'));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendMessage = async (content: string) => {
    if (isProcessing) return;

    try {
      setIsProcessing(true);
      setIsGenerating(true);

      // Generate response
      const result = await aiModel.generate({
        input: content,
        maxTokens: 2048,
        temperature: 0.7,
        topP: 0.9,
        stopTokens: ['</s>', '\nuser:', '\nassistant:']
      });

      // Send messages through chat model
      await chatModel.sendMessage(content);
      await chatModel.sendMessage(result.text);

    } catch (err) {
      onError?.(err instanceof Error ? err : new Error('Failed to send message'));
    } finally {
      setIsProcessing(false);
      setIsGenerating(false);
    }
  };

  // Render status message
  const getStatusMessage = useCallback(() => {
    if (!status.isInitialized) {
      return t('chat.status.initializing');
    }
    if (isGenerating) {
      return t('chat.status.generating');
    }
    if (status.metalEnabled) {
      return t('chat.status.ready.metal');
    }
    if (status.metalReason) {
      return t('chat.status.ready.cpu', { reason: status.metalReason });
    }
    return t('chat.status.ready.default');
  }, [status, isGenerating, t]);

  return (
    <View style={{ flex: 1 }}>
      <ChatHeader
        topicName={selectedModel?.name || t('chat.defaultTitle')}
        topicDescription={getStatusMessage()}
        status={status.isInitialized ? 'connected' : 'connecting'}
        selectedModel={selectedModel}
        onModelSelect={handleModelSelect}
      />
      <LLMSelector
        selectedModel={selectedModel}
        models={availableModels}
        onSelect={handleModelSelect}
      />
      <Chat
        chatModel={chatModel}
        loading={loading || isProcessing}
        onSendMessage={handleSendMessage}
      />
    </View>
  );
} 
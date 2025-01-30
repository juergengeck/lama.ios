/**
 * AI Chat Component
 * 
 * Extends the base Chat component with AI capabilities.
 * Supports both local and cloud AI providers.
 */

import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type { AIAssistantModel } from '@src/models/AIAssistantModel';
import type { AIModel } from '@src/types/ai';
import { Chat } from './Chat';
import { ChatHeader } from './ChatHeader';
import { AIModelSelector } from './AIModelSelector';

interface AIChatProps {
  /**
   * The chat model instance
   */
  chatModel: ChatModel;

  /**
   * The AI assistant model instance
   */
  aiModel: AIAssistantModel;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Topic ID for the chat
   */
  topicId: string;
}

export function AIChat({
  chatModel,
  aiModel,
  loading = false,
  topicId,
}: AIChatProps) {
  const [selectedModel, setSelectedModel] = useState<AIModel | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Initialize AI model when topic changes
  useEffect(() => {
    const initialize = async () => {
      try {
        await aiModel.enterTopicRoom(topicId);
        const provider = aiModel.getEnabledAIProvider();
        if (provider) {
          const config = aiModel.getProviderConfig(provider);
          if (config) {
            setSelectedModel({
              $type$: 'Recipe',
              type: 'AIModel',
              id: config.id,
              name: config.name,
              description: config.name,
              isLocal: config.id === 'local',
              capabilities: config.capabilities,
              rule: []
            });
          }
        }
      } catch (error) {
        console.error('Error initializing AI chat:', error);
      }
    };

    if (topicId) {
      initialize();
    }
  }, [topicId, aiModel]);

  const handleModelSelect = async (model: AIModel) => {
    try {
      await aiModel.setProviderEnabled(model.id, true);
      setSelectedModel(model);
    } catch (error) {
      console.error('Error selecting model:', error);
    }
  };

  const handleSendMessage = async (content: string) => {
    if (!content.trim()) return;
    
    setIsProcessing(true);
    try {
      // Process with AI model
      const result = await aiModel.processMessage({
        text: content.trim(),
        sender: 'user'
      });

      if (result) {
        // Send AI response through chat model
        await chatModel.sendMessage(result.content);
      }
    } catch (error) {
      console.error('Error processing message:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ChatHeader
        topicName="AI Chat"
        status={selectedModel ? 'connected' : 'connecting'}
        selectedModel={selectedModel}
        onModelSelect={handleModelSelect}
      />
      <Chat
        chatModel={chatModel}
        loading={loading || isProcessing}
        onSendMessage={handleSendMessage}
      />
    </View>
  );
} 
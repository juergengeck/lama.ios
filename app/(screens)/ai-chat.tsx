import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { Chat } from '@src/components/chat/Chat';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { AIModelManager } from '@src/models/ai/AIModelManager';
import { ChatModel } from '@src/models/chat/ChatModel';
import { AIChat } from '@src/components/chat/AIChat';

export default function AIChatScreen() {
  const { instance } = useInstance();
  const [chatModel, setChatModel] = useState<ChatModel>();
  const [aiModel, setAiModel] = useState<AIAssistantModel>();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();
  const { t } = useTranslation();

  useEffect(() => {
    async function initAI() {
      try {
        console.log('[AIChat] Starting AI initialization');
        
        if (!instance) {
          console.error('[AIChat] No instance available');
          throw new Error('Instance not available');
        }

        if (!instance.topicModel || !instance.leuteModel || !instance.channelManager) {
          console.error('[AIChat] Required models not available:', {
            topicModel: !!instance.topicModel,
            leuteModel: !!instance.leuteModel,
            channelManager: !!instance.channelManager
          });
          throw new Error('Required models not available');
        }

        console.log('[AIChat] Creating chat model instance');
        const chat = new ChatModel(
          instance.topicModel,
          instance.channelManager,
          instance.leuteModel
        );

        console.log('[AIChat] Creating AI model instance');
        const model = new AIAssistantModel(
          instance.topicModel,
          instance.leuteModel,
          instance.channelManager
        );

        console.log('[AIChat] Checking available models before topic initialization');
        const modelManager = await AIModelManager.getInstance();
        const models = await modelManager.listModels();
        console.log('[AIChat] Available models before initialization:', models);

        console.log('[AIChat] Initializing AI topics');
        try {
          await model.initializeAITopics();
          console.log('[AIChat] AI topics initialized successfully');
        } catch (topicError) {
          console.error('[AIChat] Error initializing AI topics:', topicError);
          throw topicError;
        }

        console.log('[AIChat] Creating new topic for AI');
        const topicId = await model.createNewTopic('AI Assistant');
        console.log('[AIChat] Created topic:', topicId);
        
        console.log('[AIChat] Entering topic room');
        await model.enterTopicRoom(topicId);
        await chat.enterTopicRoom(topicId);

        console.log('[AIChat] Checking available models again');
        const currentModels = await modelManager.listModels();
        console.log('[AIChat] Currently available models:', currentModels);
        
        if (currentModels.length === 0) {
          console.log('[AIChat] No models available');
          setInfo('No AI models available. Please import a model in Settings to use AI chat.');
          setIsLoading(false);
          return;
        }

        console.log('[AIChat] Enabling local provider');
        try {
          await model.setProviderEnabled('local', true);
          console.log('[AIChat] Local provider enabled successfully');
        } catch (providerError) {
          console.error('[AIChat] Error enabling local provider:', providerError);
          throw providerError;
        }

        console.log('[AIChat] AI initialization complete');
        setAiModel(model);
        setChatModel(chat);
        setIsLoading(false);
      } catch (err) {
        console.error('[AIChat] Error initializing AI:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize AI');
        setIsLoading(false);
      }
    }

    initAI();
  }, [instance]);

  if (error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Text>Error: {error}</Text>
      </View>
    );
  }

  if (info) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Text>{info}</Text>
      </View>
    );
  }

  if (!chatModel || !aiModel || isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Text>Loading AI chat...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <AIChat
        chatModel={chatModel}
        aiModel={aiModel}
        loading={isLoading}
        topicId={chatModel.getCurrentTopicRoom() || ''}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  loadingText: {
    marginTop: 16,
    textAlign: 'center',
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
  },
}); 
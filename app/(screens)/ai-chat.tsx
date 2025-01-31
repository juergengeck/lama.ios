import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { Chat } from '@src/components/chat/Chat';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { AIModelManager } from '@src/models/ai/AIModelManager';
import { ChatModel } from '@src/models/chat/ChatModel';

export default function AIChat() {
  const { instance, isAuthenticated } = useInstance();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [aiModel, setAiModel] = useState<AIAssistantModel>();
  const [chatModel, setChatModel] = useState<ChatModel>();
  const { t } = useTranslation();

  useEffect(() => {
    async function initAI() {
      try {
        if (!instance) {
          throw new Error('Instance not available');
        }

        if (!instance.topicModel || !instance.leuteModel || !instance.channelManager) {
          throw new Error('Required models not available');
        }

        // Create chat model instance
        const chat = new ChatModel(
          instance.topicModel,
          instance.channelManager,
          instance.leuteModel
        );

        // Create AI model instance
        const model = new AIAssistantModel(
          instance.topicModel,
          instance.leuteModel,
          instance.channelManager
        );

        // Create a new topic for AI if none exists
        const topicId = await model.createNewTopic('AI Assistant');
        await model.enterTopicRoom(topicId);
        await chat.enterTopicRoom(topicId);

        // Check if we have any models available
        const modelManager = await AIModelManager.getInstance();
        const models = await modelManager.listModels();
        
        if (models.length === 0) {
          // Not an error, just inform the user they need to import models
          setInfo('No AI models available. Please import a model in Settings to use AI chat.');
          setIsLoading(false);
          return;
        }

        // Enable local provider by default
        await model.setProviderEnabled('local', true);

        setAiModel(model);
        setChatModel(chat);
        setIsLoading(false);
      } catch (err) {
        console.error('[AIChat] Error initializing AI:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize AI');
        setIsLoading(false);
      }
    }

    if (isAuthenticated) {
      initAI();
    }
  }, [instance, isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Text>{t('common.errors.unauthorized')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>{t('common.status.loading')}</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  if (!instance?.topicModel || !instance?.leuteModel || !instance?.channelManager || !aiModel || !chatModel) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{t('common.errors.modelsNotAvailable')}</Text>
      </View>
    );
  }

  const handleSendMessage = async (content: string) => {
    try {
      const result = await aiModel.processMessage({
        text: content,
        sender: 'user'
      });

      if (result) {
        // The AI response will be automatically sent through the topic room
        console.log('[AIChat] AI response:', result);
      }
    } catch (error) {
      console.error('[AIChat] Error processing message:', error);
      setError(error instanceof Error ? error.message : 'Failed to process message');
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          headerShown: false,
        }}
      />
      <Chat
        chatModel={chatModel}
        loading={isLoading}
        onSendMessage={handleSendMessage}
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
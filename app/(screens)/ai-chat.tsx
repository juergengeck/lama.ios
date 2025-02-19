import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme, Text } from 'react-native-paper';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import { ChatHeader } from '@src/components/chat/ChatHeader';
import { useInstance } from '@src/providers/app';
import { ChatModel } from '@src/models/chat/ChatModel';
import { useChatModel } from '@src/hooks/chat/useChatModel';
import type { AppModel } from '@src/models/AppModel';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes';
import type { LLMChannelData } from '@src/models/TopicModelExtended';
import { TopicModelExtended } from '@src/models/TopicModelExtended';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';

/**
 * AI Chat Screen
 * 
 * Uses ONE's infrastructure for chat:
 * - AIAssistantModel for managing AI topics and message routing
 * - ChatModel for UI state and message handling
 * - ONE's channel system for message storage and sync
 */
export default function AIChatScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const { instance } = useInstance();
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [chatModel, setChatModel] = React.useState<ChatModel | null>(null);

  // Initialize chat model and enter AI topic room
  React.useEffect(() => {
    async function initChat() {
      if (!instance) {
        setError('Instance not available');
        return;
      }

      try {
        setInfo('Initializing AI chat...');

        // Wait for model manager to be ready
        const appModel = instance as unknown as AppModel;
        if (!appModel.modelManager) {
          await new Promise<void>((resolve) => {
            appModel.onModelManagerReady.onListen(() => resolve());
          });
        }

        // Create chat model
        const model = new ChatModel(
          instance.topicModel,
          instance.channelManager,
          instance.leuteModel
        );

        // Initialize AI topics if needed
        const modelManager = await appModel.getModelManager();
        await modelManager.initializeDefaultProviders();

        // Get AI topics by checking channel data
        const topics = await instance.topicModel.topics;
        let aiTopic: Topic | undefined;

        for (const topic of Object.values(topics)) {
          if (!topic || typeof topic === 'function') continue;
          
          // Check if this topic has LLM channel data
          const llmData = await (instance.topicModel as TopicModelExtended).getLLMData(topic as Topic);
          if (llmData) {
            aiTopic = topic as Topic;
            break;
          }
        }

        if (!aiTopic) {
          // Create new AI topic
          const modelManager = await appModel.getModelManager();
          const model = await modelManager.getCurrentModel();
          if (!model) {
            setError('No AI model available');
            return;
          }

          // Create LLM topic with channel data
          aiTopic = await (instance.topicModel as TopicModelExtended).createLLMTopic(
            instance.profile.personId,
            model.personId,
            {
              llmName: model.llmName,
              modelType: model.modelType,
              capabilities: model.capabilities,
              personId: model.personId,
              temperature: model.temperature,
              maxTokens: model.maxTokens,
              lastInitialized: Date.now()
            },
            instance.profile.personId
          );
        }

        // Enter topic room
        await model.enterTopicRoom(aiTopic.id);
        setChatModel(model);
        setInfo(null);
        setIsLoading(false);
      } catch (error) {
        console.error('Failed to initialize AI chat:', error);
        setError(error instanceof Error ? error.message : 'Failed to initialize AI chat');
      }
    }

    initChat();
  }, [instance]);

  // Get chat state and actions
  const [{ messages, isGenerating, connectionStatus }, actions] = useChatModel(
    chatModel || new ChatModel(
      instance!.topicModel,
      instance!.channelManager,
      instance!.leuteModel
    )
  );

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  if (info || isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text style={styles.infoText}>{info || t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 44 + insets.top : 0}
    >
      <Stack.Screen
        options={{
          header: () => (
            <ChatHeader
              topicName={t('ai.assistant')}
              status={connectionStatus}
              onBack={() => router.back()}
            />
          )
        }}
      />

      <View style={styles.messageList}>
        <MessageList
          messages={messages}
          emptyMessage={t('ai.startChat')}
          loadingMessage={t('ai.initializing')}
          isGenerating={isGenerating}
        />
      </View>

      <InputToolbar
        onSend={actions.sendMessage}
        isProcessing={isGenerating}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  messageList: {
    flex: 1,
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
    padding: 16,
  },
  infoText: {
    textAlign: 'center',
    padding: 16,
  },
}); 
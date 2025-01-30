import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from 'react-native-paper';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import type { ChatMessage } from '@src/models/chat/types';
import { Namespaces } from '@src/i18n/namespaces';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { ChatHeader } from '@src/components/chat/ChatHeader';
import type { Model } from '@src/models/chat/types';
import { AI_MODEL_NAMES } from '@src/types/ai';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { AIModel, AIParticipant } from '@src/types/ai';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// TODO: Move to hooks directory
const useChatMessages = (
  topicId: string,
  leuteModel: any,
  channelManager: any
) => {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = React.useState(true);
  const [channelOwner, setChannelOwner] = React.useState<SHA256IdHash<Person>>();

  const loadMessages = React.useCallback(async () => {
    if (!channelManager || !topicId) return [];

    try {
      const messages = await channelManager.getObjectsWithType('ChatMessage', {
        channelId: topicId,
        orderBy: Order.Descending
      });

      return messages.map((msg: ObjectData<ChatMessage>) => ({
        id: msg.channelEntryHash,
        text: msg.data.text,
        sender: msg.data.sender,
        authorIdHash: msg.data.sender,
        content: msg.data.text,
        timestamp: Date.now(), // We'll use current time as we don't have message timestamp
        attachments: msg.data.attachments
      }));
    } catch (error) {
      console.error('Error loading messages:', error);
      return [];
    }
  }, [topicId, channelManager]);

  React.useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  return [messages, loadMessages, hasMore, loadMessages, channelOwner] as const;
};

export default function TopicScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [topicRoom, setTopicRoom] = React.useState<TopicRoom | null>(null);
  const [aiModel, setAiModel] = React.useState<AIAssistantModel>();
  const [selectedModel, setSelectedModel] = React.useState<AIModel>();
  const [isGenerating, setIsGenerating] = React.useState(false);

  // Get messages and topic room
  const [chatMessages, loadNextBatch, hasNewMessages, reloadMessages, channelOwner] = useChatMessages(
    id as string,
    instance?.leuteModel,
    instance?.channelManager
  );

  // Initialize topic room and AI model
  React.useEffect(() => {
    const initialize = async () => {
      if (!id || !instance?.leuteModel || !instance?.topicModel) return;
      
      try {
        // Enter topic room
        const room = await instance.topicModel.enterTopicRoom(id as string);
        setTopicRoom(room);
        
        // Initialize AI model
        const model = new AIAssistantModel(
          instance.topicModel,
          instance.leuteModel,
          instance.channelManager
        );
        await model.enterTopicRoom(id as string);
        setAiModel(model);
        
        // Set up the AI model
        const aiProviders = model.getEnabledAIProvider();
        if (aiProviders) {
          const config = model.getProviderConfig(aiProviders);
          if (config) {
            const aiModel: AIModel = {
              $type$: 'Recipe',
              type: 'AIModel',
              id: config.model,
              name: config.name,
              description: config.capabilities.join(', '),
              isLocal: aiProviders === 'local',
              capabilities: config.capabilities,
              rule: []
            };
            setSelectedModel(aiModel);
          }
        } else {
          // If no provider is enabled, try to enable DeepSeek
          const deepseekConfig = model.getProviderConfig('deepseek');
          if (deepseekConfig) {
            await model.setProviderEnabled('deepseek', true);
            const aiModel: AIModel = {
              $type$: 'Recipe',
              type: 'AIModel',
              id: deepseekConfig.model,
              name: deepseekConfig.name,
              description: deepseekConfig.capabilities.join(', '),
              isLocal: false,
              capabilities: deepseekConfig.capabilities,
              rule: []
            };
            setSelectedModel(aiModel);
          }
        }
      } catch (error) {
        console.error('Error initializing chat:', error);
      }
    };

    initialize();
  }, [id, instance]);

  const handleSendMessage = React.useCallback(async (content: string) => {
    if (!content.trim() || !topicRoom || !instance?.leuteModel) return;

    setIsGenerating(true);
    try {
      // Send message through topic room
      await topicRoom.sendMessage(content);

      // If AI is enabled, get response
      if (aiModel && selectedModel) {
        const myId = await instance.leuteModel.myMainIdentity();
        const response = await aiModel.processMessage({
          sender: myId.toString(),
          text: content
        });
        if (response) {
          await topicRoom.sendMessage(response.content || '');
        }
      }
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setIsGenerating(false);
    }
  }, [topicRoom, aiModel, selectedModel, instance?.leuteModel]);

  const handleModelSelect = React.useCallback((model: AIModel) => {
    setSelectedModel(model);
  }, []);

  const handleBack = React.useCallback(() => {
    router.back();
  }, [router]);

  // Convert provider config to model list
  const availableModels = React.useMemo(() => {
    if (!aiModel) return [];
    
    const provider = aiModel.getEnabledAIProvider();
    if (!provider) return [];
    
    const config = aiModel.getProviderConfig(provider);
    if (!config) return [];
    
    const models: AIModel[] = [{
      $type$: 'Recipe',
      type: 'AIModel',
      id: config.model,
      name: config.name,
      description: config.capabilities.join(', '),
      isLocal: provider === 'local',
      capabilities: config.capabilities,
      rule: []
    }];

    return models;
  }, [aiModel]);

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
              topicName={topicRoom?.topic.name || t('unnamed')}
              selectedModel={selectedModel || availableModels[0]}
              availableModels={availableModels}
              onModelSelect={handleModelSelect}
              status={aiModel ? 'connected' : 'disconnected'}
              onBack={handleBack}
            />
          )
        }}
      />

      <View style={styles.messageList}>
        <MessageList
          messages={chatMessages}
          onLoadMore={loadNextBatch}
          emptyMessage={t('empty')}
          loadingMessage={t('loading')}
          isGenerating={isGenerating}
        />
      </View>

      <InputToolbar
        onSend={handleSendMessage}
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
}); 
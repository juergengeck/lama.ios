import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Text, ActivityIndicator } from 'react-native-paper';
import { Chat } from '@src/components/chat/Chat';
import { useInstance } from '@src/providers/app';
import { Stack, useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StatusBar } from 'expo-status-bar';
import { ChatModel } from '@src/models/chat/ChatModel';

/**
 * Dynamic chat route component that handles individual chat rooms
 * Accepts a topic ID parameter and renders the chat interface
 */
export default function ChatRoom() {
  const { id } = useLocalSearchParams();
  const { instance, isAuthenticated, authState, models } = useInstance();
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const { t } = useTranslation();
  const [chatModel, setChatModel] = React.useState<ChatModel | null>(null);
  const navigation = useNavigation();

  // Enhanced debug logging for diagnosis
  React.useEffect(() => {
    console.log(`[ChatRoom] Component mounted, auth state: ${authState}, authenticated: ${isAuthenticated}`);
    console.log(`[ChatRoom] Topic ID: ${String(id)}`);
    
    if (instance) {
      console.log(`[ChatRoom] Instance state: ${instance.state.currentState}`);
      console.log('[ChatRoom] Available instance properties:', Object.keys(instance));
      
      // Check if models are available from the enhanced hook
      console.log('[ChatRoom] Models from hook available:', !!models);
      if (models) {
        const modelStatus = {
          topicModel: !!models.topicModel,
          channelManager: !!models.channelManager,
          leuteModel: !!models.leuteModel,
          llmManager: !!models.llmManager,
          aiAssistantModel: !!models.aiAssistantModel
        };
        console.log('[ChatRoom] Models availability from hook:', modelStatus);
      }
    } else {
      console.warn('[ChatRoom] Instance not available');
    }
  }, [instance, isAuthenticated, authState, models, id]);

  // Add a proper back handler
  const handleBackPress = React.useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  // Add message handler to send messages to the AI assistant
  const handleSendMessage = React.useCallback(async (content: string) => {
    if (!chatModel || !models?.aiAssistantModel) {
      console.error('[ChatRoom] Cannot send message - chat model or AI assistant model not available');
      throw new Error('Message handling not available');
    }
    
    try {
      console.log(`[ChatRoom] Sending message to topic ${chatModel.currentTopic}: ${content}`);
      
      // First send the message through the chat model
      await chatModel.sendMessage(content);
      
      // Then inform AI assistant model to handle message generation
      if (chatModel.currentTopic) {
        await models.aiAssistantModel.handleTopicMessage(chatModel.currentTopic, content);
      }
    } catch (error) {
      console.error('[ChatRoom] Error handling message:', error);
      throw error;
    }
  }, [chatModel, models?.aiAssistantModel]);

  React.useEffect(() => {
    async function initChat() {
      try {
        console.log('[ChatRoom] Starting chat initialization...');
        
        // Skip if we already have a ChatModel for this topic ID
        if (chatModel && chatModel.currentTopic === String(id)) {
          console.log(`[ChatRoom] ChatModel already exists for topic ${String(id)}, skipping initialization`);
          setIsLoading(false);
          return;
        }
        
        if (!instance) {
          console.error('[ChatRoom] Instance not available');
          throw new Error('Instance not available');
        }
        
        // Check if models are ready instead of initializing
        console.log(`[ChatRoom] Checking instance state: ${instance.state.currentState}`);
        if (instance.state.currentState !== 'Initialised') {
          console.error(`[ChatRoom] Instance not initialized: ${instance.state.currentState}`);
          throw new Error('Instance not initialized');
        }

        // Use the properly typed models from the hook if available
        if (!models) {
          console.error('[ChatRoom] Models not available from hook');
          throw new Error('Models not available');
        }
        
        const { topicModel, channelManager, leuteModel, llmManager, aiAssistantModel } = models;
        
        console.log('[ChatRoom] Required models availability:', {
          topicModel: !!topicModel,
          channelManager: !!channelManager,
          leuteModel: !!leuteModel,
          llmManager: !!llmManager
        });
        
        if (!topicModel || !channelManager || !leuteModel || !llmManager) {
          console.error('[ChatRoom] Required models not available:', {
            topicModel: !!topicModel,
            channelManager: !!channelManager,
            leuteModel: !!leuteModel,
            llmManager: !!llmManager
          });
          
          // Additional logging for missing models
          if (!topicModel) console.error('[ChatRoom] TopicModel is missing from instance');
          if (!channelManager) console.error('[ChatRoom] ChannelManager is missing from instance');
          if (!leuteModel) console.error('[ChatRoom] LeuteModel is missing from instance');
          if (!llmManager) console.error('[ChatRoom] LLMManager is missing from instance');
          
          throw new Error('Required models not available');
        }
        
        // CRITICAL: Ensure all topics have welcome messages to prevent the initialization loop
        // This must be called before creating the ChatModel
        // Note: AIAssistantModel is only needed for chats with LLM participants
        if (aiAssistantModel) {
          try {
            console.log('[ChatRoom] Ensuring all topics have welcome messages...');
            await aiAssistantModel.ensureTopicsForModels();
            console.log('[ChatRoom] Topic welcome messages verified');
          } catch (ensureError) {
            console.error('[ChatRoom] Error ensuring topics have welcome messages:', ensureError);
            // Continue anyway - better to attempt chat creation than fail
          }
        } else {
          console.debug('[ChatRoom] AIAssistantModel not available (normal for regular person-to-person chats)');
        }
        
        // Create the ChatModel instance
        // Note: AI services connect externally as endpoints, like chums
        const model = new ChatModel(
          topicModel,
          channelManager,
          leuteModel,
          {
            llmManager: llmManager,
          }
        );
        
        console.log('[ChatRoom] ChatModel created successfully');
        
        // Set topic ID
        if (id) {
          console.log(`[ChatRoom] Setting topic: ${String(id)}`);
          await model.setTopic(String(id));
          console.log(`[ChatRoom] Topic set successfully: ${String(id)}`);
        }
        
        setChatModel(model);
        setIsLoading(false);
        console.log('[ChatRoom] Initialization complete');
      } catch (err) {
        console.error('[ChatRoom] Error initializing chat:', err);
        setError(err instanceof Error ? err.message : 'Failed to initialize chat');
        setIsLoading(false);
      }
    }

    if (isAuthenticated) {
      console.log('[ChatRoom] User authenticated, initializing chat...');
      initChat();
    } else {
      console.log('[ChatRoom] User not authenticated, skipping initialization');
    }
  }, [instance, models, isAuthenticated, id, chatModel]);

  // Handle back button
  React.useEffect(() => {
    // Listen for navigation events
    return navigation.addListener('beforeRemove', () => {
      console.log('[ChatRoom] Navigating away from chat screen');
    });
  }, [navigation]);

  // Simplify title and model name approach
  const getDisplayInfo = React.useCallback(() => {
    if (!chatModel?.currentTopic) {
      return { title: 'Chat', modelName: undefined };
    }
    
    const topicId = chatModel.currentTopic;
    
    // For AI chats
    if (topicId && topicId.startsWith('chat-with-')) {
      // Extract model name from topic ID
      const modelIdPart = topicId.replace('chat-with-', '');
      const displayName = modelIdPart.split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
        // Remove common suffixes
        .replace(/ Q4 K M$/, '')
        .replace(/ Distill$/, '');
      
      return { 
        title: 'AI Assistant', 
        modelName: displayName 
      };
    }
    
    // For regular chats
    return { 
      title: 'Chat', 
      modelName: undefined 
    };
  }, [chatModel?.currentTopic]);
  
  // Get display information
  const { title: topicTitle, modelName } = getDisplayInfo();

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
        <Text style={styles.errorDescription}>
          {instance?.state.currentState !== 'Initialised'
            ? `App model state: ${instance?.state.currentState}`
            : 'Model initialization failed'}
        </Text>
      </View>
    );
  }

  if (!chatModel) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{t('common.errors.modelsNotAvailable')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Configure native header to be completely hidden */}
      <Stack.Screen
        options={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { 
            backgroundColor: 'transparent',
          }
        }}
      />
      {/* Our Chat component will handle its own header through ChatHeader */}
      <StatusBar style="auto" />
      <Chat 
        chatModel={chatModel}
        onBackPress={handleBackPress}
        onSendMessage={handleSendMessage}
        topicTitle={topicTitle}
        modelName={modelName}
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
    marginTop: 24,
    fontSize: 16,
  },
  errorDescription: {
    color: '#666',
    textAlign: 'center',
    marginTop: 8,
    fontSize: 14,
    paddingHorizontal: 24,
  },
}); 
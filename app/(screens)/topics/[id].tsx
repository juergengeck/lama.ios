import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { ChatModel } from '@src/models/chat/ChatModel';
import { Chat } from '@src/components/chat/Chat';
import { getAppModelInstance } from '@src/models/AppModel';
// Import ONE core types for proper typing
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { LLM } from '@src/@OneObjectInterfaces';

export default function TopicScreen() {
  // Unique ID to track component instances for debugging
  const instanceId = React.useRef(`topic-screen-${Math.random().toString(36).substring(2, 10)}`);
  console.log(`[TopicScreen] CREATING COMPONENT INSTANCE: ${instanceId.current}`);
  
  const { id } = useLocalSearchParams();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.CHAT);
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  // Initialize chat model
  const [chatModel] = React.useState(() => {
    if (!instance?.topicModel || !instance?.channelManager || !instance?.leuteModel) {
      console.error("[TopicScreen] Missing required models for chat initialization");
      return null;
    }
    console.log("[TopicScreen] Creating ChatModel instance");
    const newChatModel = new ChatModel(
      instance.topicModel,
      instance.channelManager,
      instance.leuteModel
    );
    
    // Connect chat model with AI assistant if available
    const appModelInstance = getAppModelInstance ? getAppModelInstance() : null;
    console.log("[TopicScreen] **DIAGNOSTIC** AppModelInstance available:", !!appModelInstance);
    
    if (appModelInstance) {
      console.log("[TopicScreen] **DIAGNOSTIC** AppModelInstance methods:", 
        Object.getOwnPropertyNames(appModelInstance)
          .filter(prop => typeof (appModelInstance as any)[prop] === 'function')
          .join(', ')
      );
      console.log("[TopicScreen] **DIAGNOSTIC** connectChatWithAI method available:", 
        typeof appModelInstance.connectChatWithAI === 'function'
      );
      console.log("[TopicScreen] **DIAGNOSTIC** aiAssistantModel available:", 
        !!appModelInstance.aiAssistantModel
      );
    }
    
    if (appModelInstance?.connectChatWithAI) {
      console.log("[TopicScreen] Connecting ChatModel with AIAssistantModel");
      try {
        appModelInstance.connectChatWithAI(newChatModel);
        console.log("[TopicScreen] **DIAGNOSTIC** ChatModel successfully connected with AIAssistantModel");
      } catch (error) {
        console.error("[TopicScreen] Error connecting ChatModel with AI:", error);
      }
    } else {
      console.warn("[TopicScreen] Cannot connect ChatModel with AI: AppModel instance not available");
    }
    
    return newChatModel;
  });

  // Effect to load topic
  React.useEffect(() => {
    const loadTopic = async () => {
      if (!chatModel || !id || typeof id !== 'string') {
        setError(t('errors.invalidTopic'));
        setIsLoading(false);
        return;
      }

      try {
        console.log(`[TopicScreen] Starting to load topic: ${id}`);
        
        // Enter the topic room
        console.log(`[TopicScreen] Entering topic room: ${id}`);
        const room = await chatModel.enterTopicRoom(id);
        
        // Load the topic name if available
        // We get topic info from the room instead of looking up separately
        const topicName = room?.topic?.name || id;
        
        // Check if this is an AI chat by checking if the topic ID follows AI chat naming pattern
        const isAIChat = id.startsWith('chat-with-') || topicName.includes('Chat with ');
        console.log(`[TopicScreen] Is this an AI chat? ${isAIChat}`);
        
        if (isAIChat) {
          console.log(`[TopicScreen] This appears to be an AI chat, ensuring AI model is initialized`);
          const appModelInstance = getAppModelInstance ? getAppModelInstance() : null;
          
          if (appModelInstance && appModelInstance.aiAssistantModel) {
            console.log(`[TopicScreen] Getting AI assistant model`);
            const aiAssistant = appModelInstance.getAIAssistantModel();
            
            if (aiAssistant) {
              console.log(`[TopicScreen] AIAssistantModel available, checking if it's initialized`);
              
              // Parse model name from topic ID or name
              let modelName = '';
              if (id.startsWith('chat-with-')) {
                modelName = id.replace('chat-with-', '').split('-').join(' ');
              } else if (topicName.includes('Chat with ')) {
                modelName = topicName.replace('Chat with ', '');
              }
              
              console.log(`[TopicScreen] Extracted model name: "${modelName}"`);
              
              // Get LLM manager to ensure model is loaded
              const llmManager = appModelInstance.getModelManager?.();
              
              if (llmManager) {
                console.log(`[TopicScreen] LLMManager available, looking for model: ${modelName}`);
                
                try {
                  // Find model by name or get first available model
                  const models = await llmManager.listModels();
                  console.log(`[TopicScreen] Found ${models.length} LLM models`);
                  
                  let activeModel = models.find(m => m.name === modelName) as LLM | undefined;
                  if (!activeModel && models.length > 0) {
                    activeModel = models[0] as LLM;
                  }
                  
                  if (activeModel) {
                    console.log(`[TopicScreen] Found matching model: ${activeModel.name}`);
                    // Ensure model is loaded - this is critical for the AI chat to work
                    console.log(`[TopicScreen] Ensuring model is loaded`);
                    
                    try {
                      // Calculate the ID hash directly from the model object using ONE core
                      // This is the proper content-addressed approach
                      console.log(`[TopicScreen] Calculating ID hash directly from model object`);
                      
                      // Import from ONE core with proper types
                      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
                      
                      // Calculate the ID hash - only considers ID properties
                      // For a ONE object, this creates a hash based on only the object's identity properties
                      const idHash: SHA256IdHash<LLM> = await calculateIdHashOfObj(activeModel);
                      
                      // Convert the ID hash to a string for use with ensureModelLoaded
                      // SHA256IdHash has toString() method that returns the hex representation
                      const idHashStr = idHash.toString();
                      
                      console.log(`[TopicScreen] Calculated ID hash: ${idHashStr}`);
                      
                      // Now use the ID hash with ensureModelLoaded
                      console.log(`[TopicScreen] Loading model with ID hash: ${idHashStr}`);
                      await llmManager.ensureModelLoaded(idHashStr);
                      console.log(`[TopicScreen] Model loaded successfully!`);
                      
                      // This will wait a brief moment to ensure the model is fully ready
                      await new Promise(resolve => setTimeout(resolve, 500));
                    } catch (modelError) {
                      console.error(`[TopicScreen] Error loading model:`, modelError);
                    }
                  } else {
                    console.warn(`[TopicScreen] No matching model found`);
                  }
                } catch (modelsError) {
                  console.error(`[TopicScreen] Error getting models:`, modelsError);
                }
              }
            }
          }
        }
        
        console.log(`[TopicScreen] Successfully loaded topic: ${topicName}`);
        setIsLoading(false);
      } catch (err) {
        console.error(`[TopicScreen] Error loading topic:`, err);
        setError(
          err instanceof Error
            ? err.message
            : t('errors.failedToLoadTopic')
        );
        setIsLoading(false);
      }
    };

    loadTopic();
  }, [chatModel, id, t]);

  // Handle message sending
  const handleSendMessage = async (content: string) => {
    console.log(`[TopicScreen] handleSendMessage called on instance ${instanceId.current}`);
    console.log('Content:', content);
    
    if (!chatModel) {
      console.error('[TopicScreen] Chat model not available for sending message');
      return;
    }
    
    try {
      console.log('[TopicScreen] Sending message through ChatModel');
      await chatModel.sendMessage(content);
      console.log('[TopicScreen] Message sent successfully');
    } catch (error) {
      console.error('[TopicScreen] Error sending message:', error);
    }
  };

  // Show loading state
  if (isLoading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: t('topics.loading') }} />
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" />
          <Text style={styles.loadingText}>{t('topics.loading')}</Text>
        </View>
      </View>
    );
  }

  // Show error state
  if (error) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: t('topics.error') }} />
        <View style={styles.centerContent}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      </View>
    );
  }

  // Show error if chat model is not available
  if (!chatModel) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: t('topics.error') }} />
        <View style={styles.centerContent}>
          <Text style={styles.errorText}>{t('errors.chatModelUnavailable')}</Text>
        </View>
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
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 10,
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
  },
}); 
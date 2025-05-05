import React, { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, Button } from 'react-native-paper';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { ChatModel } from '@src/models/chat/ChatModel';
import { Chat } from '@src/components/chat/Chat';
import { getAppModelInstance } from '@src/models/AppModel';
import { LoadingSpinner } from '@src/components/LoadingSpinner';
// Remove the isTopicEntryPending import
// Import ONE core types for proper typing
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
// Fix LLM import to use local type
import type { LLM } from '@src/types/llm';

// Import proper types to avoid type errors
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

// Define a proper interface for the instance to avoid type errors
interface AppInstance {
  topicModel: TopicModel;
  channelManager: ChannelManager;
  leuteModel: LeuteModel;
}

export default function TopicScreen() {
  // Router for navigation
  const router = useRouter();
  
  // Unique ID to track component instances for debugging
  const instanceId = React.useRef(`topic-screen-${Math.random().toString(36).substring(2, 10)}`);
  
  // Log component creation only once on mount
  React.useEffect(() => {
    console.log(`[TopicScreen] Component instance ${instanceId.current} mounted`);
    return () => {
      console.log(`[TopicScreen] Component instance ${instanceId.current} unmounted`);
    };
  }, []);
  
  const { id } = useLocalSearchParams();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.CHAT);
  
  // State for UI and error handling
  const [error, setError] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadingPhase, setLoadingPhase] = React.useState<string>('entering');
  const [loadingMessage, setLoadingMessage] = React.useState<string>(() => {
    // Initialize with properly translated message
    const key = 'topics.loadingPhases.entering';
    const translated = t(key);
    return translated && translated !== key ? translated : t('topics.loading');
  });
  const [isAITopicLoading, setIsAITopicLoading] = React.useState(false);
  // Track if we've already attempted to load this topic to prevent duplicates
  const [topicLoadAttempted, setTopicLoadAttempted] = React.useState(false);

  // Check if this is an AI chat topic
  const isAITopic = id && typeof id === 'string' && id.startsWith('chat-with-');
  
  // Update loading phase with logging
  const updateLoadingPhase = (phase: string) => {
    console.log(`[TopicScreen] Loading phase: ${phase}`);
    setLoadingPhase(phase);
    
    // Map of technical phase names to user-friendly descriptions
    const phaseDescriptions: Record<string, string> = {
      'entering': 'Preparing to load chat...',
      'checkingConnection': 'Checking connection...',
      'loadingUser': 'Loading your profile...',
      'initializingChat': 'Setting up the chat environment...',
      'loadingTopic': 'Retrieving chat history...',
      'calculatingHash': 'Processing secure identifiers...',
      'ensuringLoaded': 'Verifying data integrity...',
      'initializingAI': 'Preparing AI assistant...',
      'connecting': 'Connecting to chat service...',
      'loadingMessages': 'Retrieving your messages...',
      'configuring': 'Finalizing setup...',
    };
    
    // The translation key should match the structure in the JSON file
    const translationKey = `topics.loadingPhases.${phase}`;
    const translatedMessage = t(translationKey);
    
    console.log(`[TopicScreen] Translation key: ${translationKey}, result: ${translatedMessage}`);
    
    // Priority order: 1. Translations, 2. Custom descriptions, 3. Formatted phase names
    if (translatedMessage && translatedMessage !== translationKey) {
      // Use translation if available
      setLoadingMessage(translatedMessage);
    } else if (phaseDescriptions[phase]) {
      // Use our custom description if available
      setLoadingMessage(phaseDescriptions[phase]);
    } else {
      // Fall back to formatted technical name
      const readablePhase = phase.charAt(0).toUpperCase() + phase.slice(1)
        .replace(/([A-Z])/g, ' $1')
        .replace(/([A-Z])([A-Z])/g, '$1 $2');
      
      setLoadingMessage(`${readablePhase}...`);
    }
  };

  // Initialize chat model
  const [chatModel] = React.useState(() => {
    // Type-cast instance to our known interface to avoid type errors
    const typedInstance = instance as unknown as AppInstance;
    
    if (!typedInstance?.topicModel || !typedInstance?.channelManager || !typedInstance?.leuteModel) {
      console.error("[TopicScreen] Missing required models for chat initialization");
      return null;
    }
    console.log("[TopicScreen] Creating ChatModel instance");
    
    // Get the AppModel instance first to access LLMManager
    const appModelInstance = getAppModelInstance ? getAppModelInstance() : null;
    
    if (!appModelInstance) {
      console.error("[TopicScreen] AppModelInstance not available, cannot initialize ChatModel properly");
      return null;
    }
    
    // Get LLMManager from AppModel
    const llmManager = appModelInstance.getModelManager();
    
    if (!llmManager) {
      console.error("[TopicScreen] LLMManager not available from AppModel, cannot initialize ChatModel properly");
      return null;
    }

    // Get AIAssistantModel if available
    const aiAssistantModel = appModelInstance.getAIAssistantModel?.();
    
    // Create ChatModel with all required dependencies including LLMManager and AIAssistantModel
    const newChatModel = new ChatModel(
      typedInstance.topicModel,
      typedInstance.channelManager,
      typedInstance.leuteModel,
      { 
        llmManager,
        aiAssistantModel // Pass the AIAssistantModel directly
      }
    );
    
    // Connect chat model with AI assistant if available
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

  // Effect to load topic - run ONCE only when first mounting, then only if id changes
  React.useEffect(() => {
    // Skip if we've already attempted to load this topic
    if (topicLoadAttempted && id) {
      console.log(`[TopicScreen] Already attempted to load topic ${id}, skipping duplicate load`);
      return;
    }

    const loadTopic = async () => {
      if (!chatModel || !id || typeof id !== 'string') {
        setError(t('errors.invalidTopic'));
        setIsLoading(false);
        return;
      }

      // If we're already in this topic, don't reload
      if (chatModel.getCurrentTopicRoom() === id) {
        console.log(`[TopicScreen] Already in topic room ${id}, skipping duplicate loading`);
        setIsLoading(false);
        return;
      }

      try {
        // Mark that we've attempted to load this topic
        setTopicLoadAttempted(true);
        
        updateLoadingPhase('entering');
        console.log(`[TopicScreen] Starting to load topic: ${id}`);
        
        // Enter the topic room
        console.log(`[TopicScreen] Entering topic room: ${id}`);
        const room = await chatModel.enterTopicRoom(id);
        
        // Topic room is entered, we can show the UI even if AI is still initializing
        setIsLoading(false);
        
        updateLoadingPhase('loadingInfo');
        // Load the topic name if available
        // We get topic info from the room instead of looking up separately
        const topicName = room?.topic?.name || id;
        
        // Check if this is an AI chat by checking if the topic ID follows AI chat naming pattern
        const isAIChat = id.startsWith('chat-with-') || topicName.includes('Chat with ');
        console.log(`[TopicScreen] Is this an AI chat? ${isAIChat}`);
        
        if (isAIChat) {
          updateLoadingPhase('initializingAI');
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
                updateLoadingPhase('loadingModel');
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
                    
                    // This will be handled by the AIAssistantModel and isAITopicLoading
                    // We shouldn't block the UI on this
                  }
                } catch (modelsError) {
                  console.error(`[TopicScreen] Error getting models:`, modelsError);
                }
              }
            }
          }
        }
        
        updateLoadingPhase('finalizing');
        console.log(`[TopicScreen] Successfully loaded topic: ${topicName}`);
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
  
  // Reset the load attempt flag when id changes
  React.useEffect(() => {
    if (id) {
      console.log(`[TopicScreen] Topic ID changed to ${id}, resetting load attempt flag`);
      setTopicLoadAttempted(false);
    }
  }, [id]);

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

  // Effect to check and track AI topic loading state
  // This hook MUST always be called in the same order, even if isAITopic is false
  React.useEffect(() => {
    // Only execute the effect logic if this is an AI topic
    if (!isAITopic || !id || typeof id !== 'string' || !getAppModelInstance) {
      return; // Early return without doing anything if conditions aren't met
    }
    
    const appModelInstance = getAppModelInstance();
    if (!appModelInstance || !appModelInstance.aiAssistantModel) {
      return; // Early return if model instance isn't available
    }
    
    const aiModel = appModelInstance.getAIAssistantModel();
    if (!aiModel) {
      return; // Early return if AI model isn't available
    }
    
    // Check if AIModel has the needed methods
    if (typeof (aiModel as any).isTopicLoading !== 'function' || 
        !(aiModel as any).onTopicLoadingStateChanged) {
      console.warn('[TopicScreen] AIModel does not have required methods for loading state tracking');
      return;
    }
    
    // Check initial loading state
    const initialLoading = (aiModel as any).isTopicLoading(id);
    setIsAITopicLoading(initialLoading);
    
    // Listen for loading state changes
    const unsubscribe = (aiModel as any).onTopicLoadingStateChanged.listen((topicId: string, isLoading: boolean) => {
      if (topicId === id) {
        setIsAITopicLoading(isLoading);
      }
    });
    
    return () => {
      if (unsubscribe && typeof unsubscribe.remove === 'function') {
        unsubscribe.remove();
      }
    };
  }, [id, isAITopic, getAppModelInstance]);

  // Show loading state
  if (isLoading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ 
          title: "Chat",
          headerLeft: () => (
            <Button 
              icon="arrow-left" 
              onPress={() => router.back()} 
              mode="text" 
              compact
            >
              Back
            </Button>
          ),
        }} />
        <View style={styles.centerContent}>
          <LoadingSpinner
            message="Loading Chat"
            subtitle={loadingMessage}
          />
        </View>
      </View>
    );
  }

  // Show error state
  if (error) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: "Error" }} />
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
        <Stack.Screen options={{ title: "Error" }} />
        <View style={styles.centerContent}>
          <Text style={styles.errorText}>Chat model unavailable. Please restart the app.</Text>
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
        loading={isAITopicLoading}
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
    marginTop: 16,
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
  loadingPhase: {
    marginTop: 8,
    fontSize: 14,
    color: '#666',
    opacity: 0.8,
    fontStyle: 'italic',
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
  },
}); 
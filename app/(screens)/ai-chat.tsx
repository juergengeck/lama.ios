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
import { AppModel } from '@src/models/AppModel';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes';
import type { LLM } from '@src/@OneObjectInterfaces';

// Topic with AI assistant properties
interface AIAssistantTopic extends Topic {
  type: 'ai-assistant';
}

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
        
        // Cast to AppModel safely
        const appModel = instance as unknown as AppModel;

        // Wait for models to be ready
        if (!appModel.isModelManagerReady()) {
          setInfo('Waiting for model manager...');
          await new Promise<void>((resolve) => {
            appModel.onModelManagerReady.listen(() => resolve());
          });
        }
        
        // Create chat model
        const model = new ChatModel(
          instance.topicModel,
          instance.channelManager,
          instance.leuteModel
        );

        // Ensure we have AI assistant initialized
        await appModel.aiAssistantModel.initializeAITopics();
        
        // Get AI topics
        setInfo('Finding AI topics...');
        const topics = await instance.topicModel.topics;
        const aiTopics = Object.values(topics).filter(t => {
          if (!t || typeof t === 'function') return false;
          const topic = t as any;
          return topic.type === 'ai-assistant';
        });
        
        if (aiTopics.length === 0) {
          // No AI-assistant topics found, try to mark existing model topics
          setInfo('No AI topics found, trying to fix...');
          const topicId = await fixAITopics(appModel);
          
          if (!topicId) {
            // If we still couldn't find a topic, try to create one
            setInfo('Creating new AI topic...');
            const newTopicId = await createAITopicWithAvailableModel(appModel);
            
            if (!newTopicId) {
              setError('Failed to create AI topic. Please import an AI model in Settings first.');
              return;
            }
            
            // Enter topic room
            await model.enterTopicRoom(newTopicId);
          } else {
            // Enter the fixed topic room
            await model.enterTopicRoom(topicId);
          }
        } else {
          // Use the first available AI topic
          await model.enterTopicRoom((aiTopics[0] as any).id);
        }
        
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

/**
 * Try to fix existing AI topics by marking them with the proper type
 * 
 * @param appModel The AppModel instance
 * @returns The ID of a fixed topic or null if none could be fixed
 */
async function fixAITopics(appModel: AppModel): Promise<string | null> {
  try {
    console.log('[fixAITopics] Looking for model topics without proper type');
    
    // Get model manager
    const llmManager = appModel.getModelManager();
    if (!llmManager) {
      console.error('[fixAITopics] Model manager not available');
      return null;
    }
    
    // Get models with their personIds
    const models = await llmManager.listModels();
    if (!models || models.length === 0) {
      console.error('[fixAITopics] No models available');
      return null;
    }
    
    // Create map of personIds to model names for quick lookup
    const modelPersonIds = new Map<string, string>();
    for (const model of models) {
      if (model.personId) {
        modelPersonIds.set(model.personId, model.name);
      }
    }
    
    // Look through all topics for ones that have an AI model as participant but no type
    const topics = await appModel.topicModel.topics;
    const potentialAITopics = Object.values(topics).filter(t => {
      if (!t || typeof t === 'function') return false;
      
      const topic = t as any;
      if (topic.type === 'ai-assistant') return false; // Already typed properly
      
      // Check if any participant is an AI model
      if (topic.participants && Array.isArray(topic.participants)) {
        return topic.participants.some((p: string) => modelPersonIds.has(p));
      }
      
      return false;
    });
    
    console.log(`[fixAITopics] Found ${potentialAITopics.length} potential AI topics to fix`);
    
    if (potentialAITopics.length === 0) {
      return null;
    }
    
    // Fix each topic by setting its type to 'ai-assistant'
    for (const topic of potentialAITopics) {
      try {
        const topicObj = topic as any;
        console.log(`[fixAITopics] Fixing topic ${topicObj.id}`);
        
        // Enter the topic room to update its properties
        const topicRoom = await appModel.topicModel.enterTopicRoom(topicObj.id);
        if (!topicRoom) {
          console.error(`[fixAITopics] Failed to enter topic room for ${topicObj.id}`);
          continue;
        }
        
        // Set the type property
        await (topicRoom as any).setTopicProperty('type', 'ai-assistant');
        console.log(`[fixAITopics] Successfully fixed topic ${topicObj.id}`);
        
        // Return the first successfully fixed topic
        return topicObj.id;
      } catch (error) {
        console.error(`[fixAITopics] Error fixing topic:`, error);
      }
    }
    
    // No topics could be fixed
    return null;
  } catch (error) {
    console.error('[fixAITopics] Error fixing AI topics:', error);
    return null;
  }
}

/**
 * Create an AI topic using any available model
 * 
 * @param appModel The AppModel instance
 * @returns The ID of the created topic or null if no model is available
 */
async function createAITopicWithAvailableModel(appModel: AppModel): Promise<string | null> {
  try {
    console.log('[createAITopicWithAvailableModel] Attempting to create AI topic');
    
    // Get model manager
    const llmManager = appModel.getModelManager();
    if (!llmManager) {
      console.error('[createAITopicWithAvailableModel] Model manager not available');
      return null;
    }
    
    // Get AI assistant model
    const aiModel = appModel.getAIAssistantModel();
    if (!aiModel) {
      console.error('[createAITopicWithAvailableModel] AI Assistant Model not available');
      return null;
    }
    
    // Get available models
    const models = await llmManager.listModels();
    if (!models || models.length === 0) {
      console.error('[createAITopicWithAvailableModel] No models available');
      return null;
    }
    
    // Find a suitable model (prefer local if available)
    let selectedModel = models.find(model => model.isLocal === true);
    if (!selectedModel) {
      // Fall back to any available model
      selectedModel = models[0];
    }
    
    console.log(`[createAITopicWithAvailableModel] Selected model: ${selectedModel.name}`);
    
    // Create AI contact with topic
    const result = await aiModel.createAIContact(
      selectedModel,
      selectedModel.name,
      {
        createTopic: true,
        topicName: `Chat with ${selectedModel.name}`
      }
    );
    
    if (!result || !result.topicId) {
      console.error('[createAITopicWithAvailableModel] Failed to create AI topic');
      return null;
    }
    
    // Set the topic type to 'ai-assistant' since createAIContact doesn't do this
    try {
      const topicRoom = await appModel.topicModel.enterTopicRoom(result.topicId);
      if (topicRoom) {
        await (topicRoom as any).setTopicProperty('type', 'ai-assistant');
        console.log(`[createAITopicWithAvailableModel] Successfully set topic type to ai-assistant`);
      }
    } catch (error) {
      console.error('[createAITopicWithAvailableModel] Failed to set topic type:', error);
      // Continue anyway since we created the topic
    }
    
    console.log(`[createAITopicWithAvailableModel] Successfully created AI topic: ${result.topicId}`);
    return result.topicId;
  } catch (error) {
    console.error('[createAITopicWithAvailableModel] Error creating AI topic:', error);
    return null;
  }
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
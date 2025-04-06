import React, { useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { List, Text, IconButton, useTheme } from 'react-native-paper';
import { useNavigation } from '@react-navigation/native';
import { router } from 'expo-router';
import { useTopics } from '../../hooks/chat/topicHooks';
import { useModel } from '../../hooks/model';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import type { Model } from '@src/models/Model';
import { LoadingSpinner } from '@src/components/LoadingSpinner';
import { useAITopics } from '../../hooks/chat/useAITopics';
import { format } from 'date-fns';
import type { TopicListItem } from '@/types/chat';
import { Alert } from 'react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 */
export function TopicsCard() {
  const [expanded, setExpanded] = useState(true);
  const [loadingTopics, setLoadingTopics] = useState<Set<string>>(new Set());
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  
  // Safely access the model with error handling
  let model: Model | undefined;
  try {
    const oneContext = useModel();
    model = oneContext.model;
  } catch (error) {
    console.log('Model not yet initialized:', error);
    model = undefined;
  }
  
  // Only get the topic model and channel manager if the model is initialized
  const isModelInitialized = model?.state?.currentState === 'Initialised';
  const topicModel = isModelInitialized ? model?.topicModel : undefined;
  const channelManager = isModelInitialized ? (model as any)?._channelManager : undefined;
  
  // Get topics with a limit of 5 for the home screen
  const topics = useTopics(topicModel, channelManager, 5);
  
  // Extract regular topics and AI topics
  const regularTopics = topics.filter(topic => !topic.isAITopic);
  const aiTopics = topics.filter(topic => topic.isAITopic);
  
  // Log topic counts for debugging
  console.log('[TopicsCard] Regular topics:', regularTopics.length, regularTopics.map(t => t.id));
  console.log('[TopicsCard] AI topics:', aiTopics.length, aiTopics.map(t => t.id));
  
  // Combine and deduplicate topics
  const mergedTopics = useMemo(() => {
    if (!regularTopics.length) {
      // If there are no regular topics but we need to ensure system topics are shown, 
      // create fallback system topics
      const systemFallbacks = [
        {
          id: 'EveryoneTopic',
          name: 'Everyone',
          lastMessageTimestamp: new Date().getTime() + 10000,
          participants: [],
          participantCount: 1,
          isSystemTopic: true
        },
        {
          id: 'GlueTopic',
          name: 'Glue',
          lastMessageTimestamp: new Date().getTime() + 9000,
          participants: [],
          participantCount: 1,
          isSystemTopic: true
        }
      ];
      
      // Only include AI topics that are available
      const validAiTopics = aiTopics
        .filter(aiTopic => !aiTopic.isLoading || true) // Include all AI topics, filtering happens elsewhere
        .map(aiTopic => ({
          id: aiTopic.id,
          name: aiTopic.name,
          lastMessageTimestamp: new Date().getTime(),
          participants: [],
          participantCount: 2,
          lastMessage: aiTopic.isLoading ? "Loading..." : "",
          isAITopic: true,
          isLoading: aiTopic.isLoading
        }));
      
      // Combine system fallbacks with AI topics
      return [
        ...systemFallbacks,
        ...validAiTopics
      ];
    }
    
    // Normal case with regular topics
    // Only include AI topics that are properly initialized
    const convertedAiTopics = aiTopics
      .filter(aiTopic => true) // Include all AI topics, isLoading flag handles availability
      .map(aiTopic => ({
        id: aiTopic.id,
        name: aiTopic.name,
        lastMessageTimestamp: new Date().getTime(), // Use number timestamp
        participants: [],
        participantCount: 2, // User + AI
        lastMessage: aiTopic.isLoading ? "Loading..." : "",
        isAITopic: true,
        isLoading: aiTopic.isLoading
      }));
    
    // Create a map of existing topic IDs to avoid duplicates
    const topicMap = new Map(regularTopics.map(topic => [topic.id, topic]));
    
    // Add AI topics that don't already exist in topics
    convertedAiTopics.forEach(aiTopic => {
      if (!topicMap.has(aiTopic.id)) {
        topicMap.set(aiTopic.id, aiTopic);
      }
    });
    
    // Ensure system topics exist even if not in regularTopics
    if (!topicMap.has('EveryoneTopic')) {
      topicMap.set('EveryoneTopic', {
        id: 'EveryoneTopic',
        name: 'Everyone',
        lastMessageTimestamp: new Date().getTime() + 10000,
        participants: [],
        participantCount: 1,
        isSystemTopic: true
      });
    } else {
      // Ensure the existing topic has the isSystemTopic flag
      const everyoneTopic = topicMap.get('EveryoneTopic');
      if (everyoneTopic) {
        everyoneTopic.isSystemTopic = true;
        // Boost timestamp to ensure it appears at the top
        everyoneTopic.lastMessageTimestamp = new Date().getTime() + 10000;
      }
    }
    
    if (!topicMap.has('GlueTopic')) {
      topicMap.set('GlueTopic', {
        id: 'GlueTopic',
        name: 'Glue',
        lastMessageTimestamp: new Date().getTime() + 9000,
        participants: [],
        participantCount: 1,
        isSystemTopic: true
      });
    } else {
      // Ensure the existing topic has the isSystemTopic flag
      const glueTopic = topicMap.get('GlueTopic');
      if (glueTopic) {
        glueTopic.isSystemTopic = true;
        // Boost timestamp to ensure it appears at the top
        glueTopic.lastMessageTimestamp = new Date().getTime() + 9000;
      }
    }
    
    // Convert map back to array
    const allTopics = Array.from(topicMap.values());
    
    // Separate system topics to prioritize them
    const systemTopics = allTopics.filter(topic => 
      topic.isSystemTopic || 
      topic.id === 'EveryoneTopic' || 
      topic.id === 'GlueTopic'
    );
    
    const nonSystemTopics = allTopics.filter(topic => 
      !topic.isSystemTopic && 
      topic.id !== 'EveryoneTopic' && 
      topic.id !== 'GlueTopic'
    );
    
    // Sort non-system topics by timestamp
    nonSystemTopics.sort((a, b) => {
      if (!a.lastMessageTimestamp) return 1;
      if (!b.lastMessageTimestamp) return -1;
      return b.lastMessageTimestamp - a.lastMessageTimestamp;
    });
    
    // Return system topics first, then sorted non-system topics
    return [...systemTopics, ...nonSystemTopics];
  }, [regularTopics, aiTopics]);

  // Set up listeners for topic loading states
  useEffect(() => {
    if (!model?.aiAssistantModel) return;
    
    const aiModel = model.aiAssistantModel;
    
    // Store current topic IDs in a ref for stability
    const topicIds = mergedTopics.map(topic => topic.id);
    
    // Initial loading states - only update if there's a change
    const newLoadingTopics = new Set<string>();
    let hasChanges = false;
    
    topicIds.forEach(topicId => {
      if (topicId.startsWith('chat-with-') && aiModel.isTopicLoading(topicId)) {
        newLoadingTopics.add(topicId);
        if (!loadingTopics.has(topicId)) {
          hasChanges = true;
        }
      }
    });
    
    // Only update state if there's a change to avoid re-renders
    if (hasChanges || loadingTopics.size !== newLoadingTopics.size) {
      setLoadingTopics(newLoadingTopics);
    }
    
    // Listen for loading state changes
    const unsubscribe = aiModel.onTopicLoadingStateChanged.listen((topicId: string, isLoading: boolean) => {
      // Only update if the topic is in our current list
      if (topicIds.includes(topicId)) {
        setLoadingTopics(prev => {
          const newSet = new Set(prev);
          if (isLoading) {
            newSet.add(topicId);
          } else {
            newSet.delete(topicId);
          }
          return newSet;
        });
      }
    });
    
    return () => {
      if (unsubscribe && typeof unsubscribe.remove === 'function') {
        unsubscribe.remove();
      }
    };
  }, [model, mergedTopics.length]); // Only depend on length to reduce re-renders

  // If no topics are available yet (but the model is loaded),
  // show at least the system topics with loading status
  useEffect(() => {
    if (model && topicModel && mergedTopics.length === 0) {
      console.log('[TopicsCard] Checking for system topics...');
      // Force a check for system topics
      if (model.everyoneTopic) {
        console.log('[TopicsCard] Everyone topic exists in model');
      }
      if (model.glueTopic) {
        console.log('[TopicsCard] Glue topic exists in model');
      }
    }
  }, [model, topicModel, mergedTopics.length]);

  const handleTopicPress = async (topicId: string) => {
    // Skip navigation for non-existent or loading AI topics
    const aiTopic = aiTopics.find(topic => topic.id === topicId);
    
    // Check if this is an AI topic that doesn't exist yet
    if (topicId.startsWith('chat-with-')) {
      // If the topic doesn't exist yet but is a valid AI topic, try to create it
      if (aiTopic && !aiTopic.exists) {
        if (!model?.aiAssistantModel) {
          console.log(`[TopicsCard] AI assistant model not available, can't create topic`);
          Alert.alert(
            "Error",
            "AI system not ready. Please try again later.",
            [{ text: "OK" }]
          );
          return;
        }
        
        // This will create the topic and update the loading state
        const modelName = aiTopic.name.replace('Chat with ', '');
        const created = await model.aiAssistantModel.ensureTopicExists(topicId, modelName);
        
        if (!created) {
          console.log(`[TopicsCard] Failed to create topic ${topicId}`);
          Alert.alert(
            "Error",
            "Could not create the AI chat topic. Please try again later.",
            [{ text: "OK" }]
          );
          return;
        }
        
        console.log(`[TopicsCard] Topic ${topicId} created successfully, navigating`);
      } else if (aiTopic && aiTopic.isLoading) {
        console.log(`[TopicsCard] Topic ${topicId} is loading, showing alert`);
        Alert.alert(
          "Model Loading",
          "This AI model is still preparing. Please wait a moment.",
          [{ text: "OK" }]
        );
        return;
      }
    }
    
    // Regular navigation for existing topics
    router.push(`/(screens)/topics/${topicId}`);
  };

  const handleAddTopic = () => {
    router.push('/(screens)/topics/new');
  };

  // Check if a topic is currently loading
  const isTopicLoading = (topicId: string): boolean => {
    return loadingTopics.has(topicId);
  };

  // If model is not initialized, show a loading state
  if (!model) {
    return (
      <View style={themedStyles.collapsibleSection}>
        <View style={themedStyles.collapsibleHeader}>
          <Text style={themedStyles.collapsibleHeaderText}>Topics</Text>
        </View>
        <View style={[themedStyles.collapsibleContent, styles.loadingContainer]}>
          <LoadingSpinner 
            message="Loading Topics" 
            size="small"
          />
        </View>
      </View>
    );
  }

  return (
    <View style={themedStyles.collapsibleSection}>
      <TouchableOpacity onPress={() => setExpanded(!expanded)} style={themedStyles.collapsibleHeader}>
        <Text style={themedStyles.collapsibleHeaderText}>Topics</Text>
        <IconButton
          icon={expanded ? 'chevron-up' : 'chevron-down'}
          onPress={() => setExpanded(!expanded)}
          size={20}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={themedStyles.collapsibleContent}>
          {mergedTopics.length === 0 ? (
            <TouchableOpacity
              onPress={handleAddTopic}
              style={themedStyles.actionButton}
            >
              <Text style={themedStyles.actionButtonText}>Add Topic</Text>
            </TouchableOpacity>
          ) : (
            <View>
              {mergedTopics.map((topic: TopicListItem, index: number) => {
                // Determine if this is a system topic for special styling
                const isSystemTopic = 
                  topic.isSystemTopic || 
                  topic.id === 'EveryoneTopic' || 
                  topic.id === 'GlueTopic';
                
                const isLastItem = index === mergedTopics.length - 1;
                
                return (
                  <TouchableOpacity
                    key={topic.id}
                    onPress={() => handleTopicPress(topic.id)}
                    style={[
                      styles.topicItem, 
                      isSystemTopic && styles.systemTopic,
                      isLastItem && styles.lastTopicItem
                    ]}
                  >
                    <View style={styles.topicContent}>
                      <Text style={[themedStyles.itemTitle, styles.topicTitle, isSystemTopic && styles.systemTopicText]} numberOfLines={1} ellipsizeMode="tail">
                        {topic.name}
                        {isSystemTopic && <Text style={styles.systemBadge}> (System)</Text>}
                      </Text>
                      <Text style={[themedStyles.itemDescription, styles.topicDescription]} numberOfLines={2} ellipsizeMode="tail">
                        {topic.lastMessage || (topic.id.startsWith('chat-with-') && isTopicLoading(topic.id) ? 'Preparing model...' : '')}
                      </Text>
                    </View>
                    <View style={styles.rightContent}>
                      <Text style={styles.participantCount}>
                        {topic.participantCount} {topic.participantCount === 1 ? 'participant' : 'participants'}
                      </Text>
                      {topic.id.startsWith('chat-with-') && isTopicLoading(topic.id) && (
                        <ActivityIndicator size="small" style={styles.loadingIndicator} />
                      )}
                      <IconButton icon="chevron-right" size={20} />
                    </View>
                  </TouchableOpacity>
                );
              })}
              
              {/* Add Topic button after the list */}
              <TouchableOpacity
                onPress={handleAddTopic}
                style={themedStyles.actionButton}
              >
                <Text style={themedStyles.actionButtonText}>Add Topic</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topicItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.29)',
  },
  systemTopic: {
    // Remove the gray background
    // backgroundColor: 'rgba(60, 60, 67, 0.05)',
  },
  systemTopicText: {
    fontWeight: '600',
  },
  systemBadge: {
    fontSize: 12,
    opacity: 0.7,
    fontWeight: 'normal',
  },
  topicContent: {
    flex: 1,
    maxWidth: '75%', // Limit width to 75% of container
  },
  topicTitle: {
    fontSize: 16,
  },
  topicDescription: {
    fontSize: 14,
    opacity: 0.6,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  participantCount: {
    opacity: 0.6,
    marginRight: 8,
    fontSize: 13,
  },
  loadingContainer: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  loadingIndicator: {
    marginRight: 4
  },
  addTopicButton: {
    marginTop: 16, // Add space between the last topic and Add Topic button
  },
  lastTopicItem: {
    borderBottomWidth: 0, // Remove border for the last topic item
  },
}); 
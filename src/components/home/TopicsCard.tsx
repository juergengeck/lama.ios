import React, { useState, useEffect, useMemo, useCallback } from 'react';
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

  // Extract AI topics from useAITopics hook - this now directly uses AIAssistantModel.getAITopicsInfo()
  const aiTopics = useAITopics();
  console.log(`[TopicsCard] AI topics: ${aiTopics.length}`);
    
  // Extract all topics using the standard useTopics hook
  const allTopics = useTopics();
  console.log(`[TopicsCard] All topics: ${allTopics.length}`);
  
  // Create the TopicLoadingState hook once
  const { isTopicLoading } = useModel()?.model?.aiAssistantModel || { isTopicLoading: () => false };
  
  // Sort topics by type and timestamp
  const sortedTopics = useMemo(() => {
    // Apply priority scores for sorting
    return [...allTopics].sort((a, b) => {
      // System topics always on top
      if (a.isSystemTopic && !b.isSystemTopic) return -1;
      if (!a.isSystemTopic && b.isSystemTopic) return 1;
      
      // Then sort by timestamp
      if (!a.lastMessageTimestamp) return 1;
      if (!b.lastMessageTimestamp) return -1;
      return b.lastMessageTimestamp - a.lastMessageTimestamp;
    });
  }, [allTopics]);
  
  // Check if a topic is currently loading
  const checkTopicLoading = useCallback((topicId: string): boolean => {
    // LLM topics may need loading state checks
    if (topicId.startsWith('chat-with-') && isTopicLoading) {
      return isTopicLoading(topicId);
    }
    return false;
  }, [isTopicLoading]);

  const handleTopicPress = async (topicId: string) => {
    // Check if this is a loading LLM topic
    if (checkTopicLoading(topicId)) {
      console.log(`[TopicsCard] Topic ${topicId} is loading, showing alert`);
      Alert.alert(
        "Model Loading",
        "This AI model is still preparing. Please wait a moment.",
        [{ text: "OK" }]
      );
      return;
    }
    
    // Regular navigation for existing topics
    router.push(`/(screens)/topics/${topicId}`);
  };

  const handleAddTopic = () => {
    router.push('/(screens)/topics/new');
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
          {sortedTopics.length === 0 ? (
            <TouchableOpacity
              onPress={handleAddTopic}
              style={themedStyles.actionButton}
            >
              <Text style={themedStyles.actionButtonText}>Add Topic</Text>
            </TouchableOpacity>
          ) : (
            <View>
              {sortedTopics.map((topic: TopicListItem, index: number) => {
                // Determine if this is a system topic for special styling
                const isSystemTopic = 
                  topic.isSystemTopic || 
                  topic.id === 'EveryoneTopic' || 
                  topic.id === 'GlueTopic' ||
                  topic.id === 'GlueOneTopic';
                
                const isLastItem = index === sortedTopics.length - 1;
                
                return (
                  <TouchableOpacity
                    key={topic.id}
                    onPress={() => handleTopicPress(topic.id)}
                    style={[
                      styles.topicItem, 
                      isSystemTopic && styles.systemTopic,
                      isLastItem && styles.lastTopicItem,
                      checkTopicLoading(topic.id) && styles.loadingTopicItem
                    ]}
                    disabled={checkTopicLoading(topic.id)}
                  >
                    <View style={styles.topicContent}>
                      <Text style={[themedStyles.itemTitle, styles.topicTitle]} numberOfLines={1} ellipsizeMode="tail">
                        {topic.name}
                        {isSystemTopic && <Text style={styles.systemBadge}> (System)</Text>}
                      </Text>
                      <Text style={[themedStyles.itemDescription, styles.topicDescription]} numberOfLines={2} ellipsizeMode="tail">
                        {checkTopicLoading(topic.id) ? 'Preparing model...' : topic.lastMessage}
                      </Text>
                    </View>
                    <View style={styles.rightContent}>
                      <Text style={styles.participantCount}>
                        {topic.participantCount} {topic.participantCount === 1 ? 'participant' : 'participants'}
                      </Text>
                      {checkTopicLoading(topic.id) && (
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
  loadingTopicItem: {
    opacity: 0.5,
  },
}); 
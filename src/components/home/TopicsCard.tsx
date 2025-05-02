import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Text, useTheme as usePaperTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useTopics } from '../../hooks/chat/topicHooks';
import { useModel } from '../../hooks/model';
import { useTheme } from '@src/providers/app/AppTheme';
import type { Model } from '@src/models/Model';
import { LoadingSpinner } from '@src/components/LoadingSpinner';
import { useAITopics } from '../../hooks/chat/useAITopics';
import type { TopicListItem } from '@/types/chat';
import { Alert } from 'react-native';
import { Card, ActionButton } from '@src/components/layout';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 */
export function TopicsCard() {
  const [expanded, setExpanded] = useState(true);
  const paperTheme = usePaperTheme();
  const { styles: themedStyles } = useTheme();
  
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
      <Card title="Topics">
        <View style={styles.loadingContainer}>
          <LoadingSpinner 
            message="Loading Topics" 
            size="small"
          />
        </View>
      </Card>
    );
  }

  return (
    <Card 
      title="Topics"
      expandable={true}
      expanded={expanded}
      onToggleExpand={() => setExpanded(!expanded)}
    >
      {sortedTopics.length === 0 ? (
        <ActionButton
          label="Add Topic"
          onPress={handleAddTopic}
          variant="full-width"
        />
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
                  <Text style={[styles.topicTitle, { color: paperTheme.colors.onSurface }]} numberOfLines={1} ellipsizeMode="tail">
                    {topic.name}
                    {isSystemTopic && <Text style={styles.systemBadge}> (System)</Text>}
                  </Text>
                  <Text style={[styles.topicDescription, { color: paperTheme.colors.onSurfaceVariant }]} numberOfLines={2} ellipsizeMode="tail">
                    {checkTopicLoading(topic.id) ? 'Preparing model...' : topic.lastMessage}
                  </Text>
                </View>
                <View style={styles.rightContent}>
                  <Text style={[styles.participantCount, { color: paperTheme.colors.onSurfaceVariant }]}>
                    {topic.participantCount} {topic.participantCount === 1 ? 'participant' : 'participants'}
                  </Text>
                  {checkTopicLoading(topic.id) && (
                    <ActivityIndicator size="small" style={styles.loadingIndicator} />
                  )}
                  <TouchableOpacity 
                    onPress={() => handleTopicPress(topic.id)} 
                    hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
                  >
                    <MaterialCommunityIcons name="chevron-right" size={24} color={paperTheme.colors.onSurfaceVariant} />
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          })}
          
          {/* Add Topic button after the list */}
          <ActionButton
            label="Add Topic"
            onPress={handleAddTopic}
            variant="full-width"
            style={{ marginTop: 16 }}
          />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  topicItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.29)',
  },
  systemTopic: {
    // Remove the gray background
    // backgroundColor: 'rgba(60, 60, 67, 0.05)',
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
    fontWeight: '500',
  },
  topicDescription: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 2,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  participantCount: {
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
  lastTopicItem: {
    borderBottomWidth: 0, // Remove border for the last topic item
  },
  loadingTopicItem: {
    opacity: 0.5,
  },
}); 
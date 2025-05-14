import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useTopics } from '../../hooks/chat/topicHooks';
import { useModel } from '../../hooks/model';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useTranslation } from 'react-i18next';
import { LoadingSpinner } from '@src/components/LoadingSpinner';
import { useAITopics } from '../../hooks/chat/useAITopics';
import { format } from 'date-fns';
import type { TopicListItem } from '@/types/chat';
import { Alert } from 'react-native';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 * Using the same display style as the Messages screen
 */
export function TopicsCard() {
  const [expanded, setExpanded] = useState(true);
  const [loadingTopics, setLoadingTopics] = useState<Set<string>>(new Set());
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  const { t } = useTranslation();
  
  // Safely access the model with error handling
  let model: any;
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
  const channelManager = isModelInitialized ? model?._channelManager : undefined;

  // Get topics with last messages and participant counts using properly typed models
  const topics = useTopics(
    topicModel, 
    channelManager, 
    10, // Limit to 10 topics
    true // Include system topics
  );
  
  // Create the isTopicLoading function using a safe approach
  const checkAITopicLoading = useCallback((topicId: string): boolean => {
    try {
      if (model?.aiAssistantModel?.isTopicLoading && typeof model.aiAssistantModel.isTopicLoading === 'function') {
        return model.aiAssistantModel.isTopicLoading(topicId);
      }
      return false;
    } catch (error) {
      return false;
    }
  }, [model]);
  
  // Sort topics by type and timestamp (same as MessagesScreen)
  const sortedTopics = useMemo(() => {
    return [...topics].sort((a, b) => {
      // System topics always on top
      if (a.isSystemTopic && !b.isSystemTopic) return -1;
      if (!a.isSystemTopic && b.isSystemTopic) return 1;
      
      // Then sort by timestamp
      if (!a.lastMessageTimestamp) return 1;
      if (!b.lastMessageTimestamp) return -1;
      return b.lastMessageTimestamp - a.lastMessageTimestamp;
    });
  }, [topics]);

  const handleTopicPress = async (topicId: string) => {
    // Check if this is a loading LLM topic
    if (checkAITopicLoading(topicId)) {
      console.log(`[TopicsCard] Topic ${topicId} is loading, showing alert`);
      Alert.alert(
        "Model Loading",
        "This AI model is still preparing. Please wait a moment.",
        [{ text: "OK" }]
      );
      return;
    }
    
    // Regular navigation for existing topics
    router.push(`/(screens)/chat/${topicId}`);
  };

  const handleAddTopic = () => {
    router.push('/(screens)/chat/new');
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
        <Text style={themedStyles.collapsibleHeaderText}>
          {t('topics.title', { defaultValue: 'Topics' })}
        </Text>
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
              <Text style={themedStyles.actionButtonText}>
                {t('topics.add', { defaultValue: 'Add Topic' })}
              </Text>
            </TouchableOpacity>
          ) : (
            <View>
              {sortedTopics.map((topic: TopicListItem, index: number) => (
                <TouchableOpacity
                  key={topic.id}
                  onPress={() => handleTopicPress(topic.id)}
                  style={styles.topicItem}
                  disabled={checkAITopicLoading(topic.id)}
                >
                  <View style={styles.topicContent}>
                    <View style={styles.topicMainContent}>
                      <Text style={styles.topicTitle} numberOfLines={1} ellipsizeMode="tail">
                        {topic.name}
                        {topic.isSystemTopic && <Text style={styles.systemBadge}> (System)</Text>}
                      </Text>
                      {topic.lastMessage && (
                        <Text style={styles.topicDescription} numberOfLines={2} ellipsizeMode="tail">
                          {checkAITopicLoading(topic.id) ? 'Preparing model...' : topic.lastMessage}
                        </Text>
                      )}
                    </View>
                  </View>
                  <View style={styles.rightContent}>
                    <Text style={styles.participantCount}>
                      {topic.participantCount === 1 
                        ? t('topics.participantCount_one', { count: 1, defaultValue: '1 participant' }) 
                        : t('topics.participantCount_other', { count: topic.participantCount, defaultValue: `${topic.participantCount} participants` })}
                    </Text>
                    {checkAITopicLoading(topic.id) && (
                      <ActivityIndicator size="small" style={styles.loadingIndicator} />
                    )}
                    <IconButton icon="chevron-right" size={20} />
                  </View>
                </TouchableOpacity>
              ))}
              
              {/* Add Topic button after the list */}
              <TouchableOpacity
                onPress={handleAddTopic}
                style={themedStyles.actionButton}
              >
                <Text style={themedStyles.actionButtonText}>
                  {t('topics.add', { defaultValue: 'Add Topic' })}
                </Text>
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
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(60, 60, 67, 0.29)',
  },
  topicContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  topicMainContent: {
    flex: 1,
    paddingRight: 8,
  },
  topicTitle: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 4,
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
    fontSize: 12,
    opacity: 0.6,
    marginRight: 8,
  },
  loadingIndicator: {
    marginRight: 8,
  },
  systemBadge: {
    fontSize: 12,
    opacity: 0.7,
    fontWeight: 'normal',
  },
  loadingContainer: {
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  }
}); 
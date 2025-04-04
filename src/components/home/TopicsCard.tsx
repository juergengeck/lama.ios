import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useTopics, type TopicListItem } from '@/hooks/chat/topicHooks';
import { useModel } from '@/hooks/model';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import type { Model } from '@src/models/Model';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 */
export function TopicsCard() {
  const [expanded, setExpanded] = useState(true);
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  
  // Safely access the model with error handling
  let model: Model | undefined;
  try {
    const oneContext = useModel();
    model = oneContext.model;
  } catch (error) {
    console.log('Model not yet initialized:', error);
    model = undefined;
  }
  
  const topics = useTopics(model?.topicModel, model?.channelManager, 10); // Limit to 10 entries

  const handleTopicPress = (topicId: string) => {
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
        <View style={themedStyles.collapsibleContent}>
          <Text>Loading topics...</Text>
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
          {topics.length === 0 ? (
            <TouchableOpacity
              onPress={handleAddTopic}
              style={themedStyles.actionButton}
            >
              <Text style={themedStyles.actionButtonText}>Add Topic</Text>
            </TouchableOpacity>
          ) : (
            <View>
              {topics.map((topic: TopicListItem) => (
                <TouchableOpacity
                  key={topic.id}
                  onPress={() => handleTopicPress(topic.id)}
                  style={styles.topicItem}
                >
                  <View style={styles.topicContent}>
                    <Text style={[themedStyles.itemTitle, styles.topicTitle]} numberOfLines={1} ellipsizeMode="tail">
                      {topic.name}
                    </Text>
                    <Text style={[themedStyles.itemDescription, styles.topicDescription]} numberOfLines={2} ellipsizeMode="tail">
                      {topic.lastMessage}
                    </Text>
                  </View>
                  <View style={styles.rightContent}>
                    <Text style={styles.participantCount}>
                      {topic.participantCount} {topic.participantCount === 1 ? 'participant' : 'participants'}
                    </Text>
                    <IconButton icon="chevron-right" size={20} />
                  </View>
                </TouchableOpacity>
              ))}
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
}); 
import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Card, List, Text, IconButton, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useTopics, type TopicListItem } from '@/hooks/chat/topicHooks';
import { useModel } from '@/hooks/model';
import { Button } from '@/components/Button';
import type { Model } from '@src/models/Model';

/**
 * Component for displaying recent topics in a collapsible card on the home screen
 */
export function TopicsCard() {
  const [expanded, setExpanded] = useState(true);
  const theme = useTheme();
  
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
    router.push(`/chat/${topicId}`);
  };

  const handleAddTopic = () => {
    router.push('/chat/new');
  };

  // If model is not initialized, show a loading state
  if (!model) {
    return (
      <Card style={styles.card}>
        <Card.Title title="Topics" />
        <Card.Content>
          <Text>Loading topics...</Text>
        </Card.Content>
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <TouchableOpacity onPress={() => setExpanded(!expanded)}>
        <Card.Title
          title="Topics"
          right={(props) => (
            <IconButton
              {...props}
              icon={expanded ? 'chevron-up' : 'chevron-down'}
              onPress={() => setExpanded(!expanded)}
            />
          )}
        />
      </TouchableOpacity>

      {expanded && (
        <Card.Content>
          {topics.length === 0 ? (
            <Button
              title="Add Topic"
              onPress={handleAddTopic}
              mode="outlined"
              style={styles.addButton}
              textStyle={{ color: theme.colors.primary }}
            />
          ) : (
            <List.Section>
              {topics.map((topic: TopicListItem) => (
                <List.Item
                  key={topic.id}
                  title={topic.name}
                  description={topic.lastMessage}
                  right={(props) => (
                    <View style={styles.rightContent}>
                      <Text style={styles.participantCount}>
                        {topic.participantCount} participants
                      </Text>
                      <IconButton {...props} icon="chevron-right" />
                    </View>
                  )}
                  onPress={() => handleTopicPress(topic.id)}
                />
              ))}
              <List.Item
                title="Add Topic"
                left={props => <List.Icon {...props} icon="plus" />}
                onPress={handleAddTopic}
              />
            </List.Section>
          )}
        </Card.Content>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    margin: 16,
  },
  addButton: {
    marginVertical: 8,
    borderRadius: 8,
    height: 48,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  participantCount: {
    opacity: 0.6,
    marginRight: 8,
  },
}); 
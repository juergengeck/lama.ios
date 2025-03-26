/**
 * TopicList Component
 * 
 * Displays a searchable and sortable list of chat topics.
 * Supports LRU (Least Recently Used) ordering and filtering.
 */

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Searchbar, List, Text, useTheme } from 'react-native-paper';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';

interface TopicListProps {
  topicModel: TopicModel;
  channelManager: ChannelManager;
  onTopicSelect: (topicId: string) => void;
}

interface TopicListItem {
  id: string;
  name: string;
  lastMessage?: string;
  lastMessageTimestamp?: number;
  participantCount: number;
}

export function TopicList({ topicModel, channelManager, onTopicSelect }: TopicListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [topics, setTopics] = useState<TopicListItem[]>([]);
  const theme = useTheme();

  useEffect(() => {
    const loadTopics = async () => {
      try {
        // Get all topics through the topic model's content-addressed storage
        const allTopics = await Promise.resolve(topicModel.topics);
        
        // Get topic details and messages in parallel
        const topicItems = await Promise.all(
          Object.entries(allTopics).map(async ([id, topicObj]) => {
            if (!topicObj || typeof topicObj === 'function') return null;
            
            // Enter the room to get the latest topic state
            const room = await topicModel.enterTopicRoom(id);
            if (!room) return null;

            // Get last message
            const messages = await channelManager.getObjectsWithType(
              'ChatMessage',
              { channelId: id, orderBy: Order.Descending }
            );
            const lastMessage = messages[0];

            // Get channel info to get participant count
            const channelData = await channelManager.getObjectsWithType(
              'ChannelInfo',
              { channelId: id }
            );
            const channelInfo = channelData[0];

            const item: TopicListItem = {
              id: room.topic.id,
              name: room.topic.name || 'Untitled Topic',
              lastMessage: lastMessage?.data?.text || '',
              lastMessageTimestamp: lastMessage?.creationTime?.getTime() || 0,
              participantCount: channelInfo?.sharedWith?.length || 0
            };
            return item;
          })
        );

        // Filter out nulls and sort by timestamp
        const validTopics = topicItems
          .filter((item): item is TopicListItem => item !== null)
          .sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0));

        setTopics(validTopics);
      } catch (error) {
        console.error('Error loading topics:', error);
      }
    };

    loadTopics();
    
    // Subscribe to topic updates
    const unsubscribe = topicModel.onUpdated(() => {
      loadTopics();
    });

    return () => {
      unsubscribe();
    };
  }, [topicModel, channelManager]);

  // Filter topics based on search query
  const filteredTopics = topics.filter(topic => 
    topic.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    topic.lastMessage?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Sort topics based on last message timestamp
  const sortedTopics = [...filteredTopics].sort((a, b) => {
    const timeA = a.lastMessageTimestamp || 0;
    const timeB = b.lastMessageTimestamp || 0;
    return sortOrder === 'desc' ? timeB - timeA : timeA - timeB;
  });

  return (
    <View style={styles.container}>
      <Searchbar
        placeholder="Search topics"
        onChangeText={setSearchQuery}
        value={searchQuery}
        style={styles.searchBar}
      />
      <FlatList
        data={sortedTopics}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <List.Item
            title={item.name}
            description={item.lastMessage}
            onPress={() => onTopicSelect(item.id)}
            right={() => (
              <Text style={styles.participantCount}>
                {item.participantCount} participants
              </Text>
            )}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    margin: 16,
  },
  participantCount: {
    alignSelf: 'center',
    marginRight: 16,
    opacity: 0.6,
  },
}); 

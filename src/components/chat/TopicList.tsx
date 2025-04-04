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
        console.log('[TopicList] Loading topics...');
        
        // Get all topics through the topic model's content-addressed storage
        const allTopics = await topicModel.topics.all();
        console.log(`[TopicList] Found ${allTopics.length} topics from topicModel.topics.all()`);
        
        // Debug log all topic IDs and names
        console.log('[TopicList] Topic IDs:');
        allTopics.forEach(topic => {
          console.log(`  - ${topic.id}: ${topic.name || 'Unnamed'}`);
        });
        
        // Check for system topics
        console.log('[TopicList] Checking for system topics...');
        try {
          const allTopicIds = allTopics.map(topic => topic.id);
          const hasEveryone = allTopicIds.includes('EveryoneTopic');
          const hasGlue = allTopicIds.includes('GlueTopic') || allTopicIds.includes('GlueOneTopic');
          
          console.log(`[TopicList] EveryoneTopic: ${hasEveryone ? 'Found' : 'Not found'}`);
          console.log(`[TopicList] GlueTopic/GlueOneTopic: ${hasGlue ? 'Found' : 'Not found'}`);
        } catch (error) {
          console.warn('[TopicList] Error checking for system topics:', error);
        }
        
        // Get topic details and messages in parallel
        const topicItems = await Promise.all(
          allTopics.map(async (topic) => {
            try {
              // Enter the room to get the latest topic state
              console.log(`[TopicList] Entering topic room for ${topic.id}`);
              const room = await topicModel.enterTopicRoom(topic.id);
              if (!room) {
                console.log(`[TopicList] Could not enter room for ${topic.id}`);
                return null;
              }

              // Get last message
              const messages = await channelManager.getObjectsWithType(
                'ChatMessage',
                { channelId: topic.id, orderBy: Order.Descending }
              );
              
              // Get channel info to get participant count
              const channelData = await channelManager.getObjectsWithType(
                'ChannelInfo',
                { channelId: topic.id }
              );
              const channelInfo = channelData[0];

              // Calculate correct participant count based on topic type
              let participantCount = 0;
              if (topic.id === 'EveryoneTopic' || topic.id === 'GlueOneTopic') {
                // System topics always have the owner as participant
                participantCount = 1;
              } else if (topic.id.startsWith('chat-with-')) {
                // AI chat topics always have the owner and the AI assistant
                participantCount = 2;
              } else {
                // Normal topics have the owner plus any shared users
                participantCount = (channelInfo?.sharedWith?.length || 0) + 1;
              }

              const item: TopicListItem = {
                id: topic.id,
                name: topic.name || 'Untitled Topic',
                lastMessage: messages[0]?.data?.text || '',
                lastMessageTimestamp: messages[0]?.creationTime?.getTime() || 0,
                participantCount
              };
              
              console.log(`[TopicList] Processed topic: ${item.name} (${item.id})`);
              return item;
            } catch (error) {
              console.error(`[TopicList] Error processing topic ${topic.id}:`, error);
              return null;
            }
          })
        );

        // Filter out nulls and sort by timestamp
        const validTopics = topicItems
          .filter((item): item is TopicListItem => item !== null)
          .sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0));

        console.log(`[TopicList] Loaded ${validTopics.length} valid topics out of ${topicItems.length} total`);
        
        // Log topic details for debugging
        validTopics.forEach(topic => {
          console.log(`[TopicList] Topic: ${topic.name} (${topic.id}), Participants: ${topic.participantCount}`);
        });
        
        setTopics(validTopics);
      } catch (error) {
        console.error('[TopicList] Error loading topics:', error);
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
                {item.participantCount} {item.participantCount === 1 ? 'participant' : 'participants'}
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

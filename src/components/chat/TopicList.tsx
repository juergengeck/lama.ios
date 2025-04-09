/**
 * TopicList Component
 * 
 * Displays a searchable and sortable list of chat topics.
 * Supports LRU (Least Recently Used) ordering and filtering.
 */

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Searchbar, List, Text, useTheme, ActivityIndicator } from 'react-native-paper';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { useModel } from '@/hooks/model';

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
  isAITopic?: boolean;
}

export function TopicList({ topicModel, channelManager, onTopicSelect }: TopicListProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [topics, setTopics] = useState<TopicListItem[]>([]);
  const [loadingTopics, setLoadingTopics] = useState<Set<string>>(new Set());
  const theme = useTheme();
  const oneContext = useModel();
  const appModel = oneContext?.model;

  // Set up listeners for topic loading states
  useEffect(() => {
    if (!appModel?.aiAssistantModel) return;
    
    const aiModel = appModel.aiAssistantModel;
    
    // Initial loading states
    const newLoadingTopics = new Set<string>();
    
    // Listen for loading state changes
    const unsubscribe = aiModel.onTopicLoadingStateChanged.listen((topicId: string, isLoading: boolean) => {
      if (isLoading) {
        setLoadingTopics(prev => {
          const newSet = new Set(prev);
          newSet.add(topicId);
          return newSet;
        });
      } else {
        setLoadingTopics(prev => {
          const newSet = new Set(prev);
          newSet.delete(topicId);
          return newSet;
        });
      }
    });
    
    return () => {
      if (unsubscribe && typeof unsubscribe.remove === 'function') {
        unsubscribe.remove();
      }
    };
  }, [appModel]);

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
          
          // Log system topic information
          const systemTopics = allTopics.filter(t => 
            t.id === 'EveryoneTopic' || 
            t.id === 'GlueTopic' || 
            t.id === 'GlueOneTopic'
          );
          
          console.log(`[TopicList] System topics: ${systemTopics.length}`);
          systemTopics.forEach(topic => {
            console.log(`[TopicList] System topic: ${topic.name} (ID: ${topic.id})`);
          });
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
                // For LLM topics, get actual count from channelInfo
                if (channelInfo?.sharedWith?.length) {
                  participantCount = channelInfo.sharedWith.length + 1; // owner + shared participants
                  console.log(`[TopicList] LLM topic ${topic.id} has ${participantCount} participants (${channelInfo.sharedWith.length} shared + owner)`);
                } else {
                  // Default to 2 for LLM topics (owner + LLM) if we can't get real count
                  participantCount = 2;
                  console.log(`[TopicList] LLM topic ${topic.id} defaulting to 2 participants (owner + LLM)`);
                }
              } else {
                // Normal topics have the owner plus any shared users
                participantCount = (channelInfo?.sharedWith?.length || 0) + 1;
              }

              const item: TopicListItem = {
                id: topic.id,
                name: topic.name || 'Untitled Topic',
                lastMessage: messages[0]?.data?.text || '',
                lastMessageTimestamp: messages[0]?.creationTime?.getTime() || 0,
                participantCount,
                isAITopic: topic.id.startsWith('chat-with-')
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
    
    // Subscribe to multiple sources of updates
    const unsubscribers = [];
    
    // 1. Subscribe to topic updates from the TopicModel
    const topicUpdateUnsubscriber = topicModel.onUpdated(() => {
      console.log('[TopicList] Topic model updated, refreshing topics');
      loadTopics();
    });
    unsubscribers.push(topicUpdateUnsubscriber);

    // 2. Subscribe to channel manager updates which will catch topic channel changes
    if (channelManager && channelManager.onUpdated) {
      const channelUpdateUnsubscriber = channelManager.onUpdated.listen((channelInfoIdHash, channelId, channelOwner, timeOfEarliestChange) => {
        console.log(`[TopicList] Channel updated: ${channelId}, refreshing topics`);
        loadTopics();
      });
      unsubscribers.push(channelUpdateUnsubscriber);
    }

    // 3. If available, subscribe to model updates from LLM manager
    if (appModel?.llmManager?.onModelsUpdated) {
      const modelUpdateUnsubscriber = appModel.llmManager.onModelsUpdated.listen(() => {
        console.log('[TopicList] LLM models updated, refreshing topics');
        loadTopics();
      });
      unsubscribers.push(modelUpdateUnsubscriber);
    }

    // 4. If available, subscribe to AI Assistant model topic changes
    if (appModel?.aiAssistantModel?.onAITopicsChanged) {
      const aiTopicsUnsubscriber = appModel.aiAssistantModel.onAITopicsChanged.listen(() => {
        console.log('[TopicList] AI topics changed, refreshing topics');
        loadTopics();
      });
      unsubscribers.push(aiTopicsUnsubscriber);
    }

    return () => {
      // Clean up all subscriptions
      unsubscribers.forEach(unsubscribe => {
        if (typeof unsubscribe === 'function') {
          unsubscribe();
        } else if (unsubscribe && typeof unsubscribe.remove === 'function') {
          unsubscribe.remove();
        }
      });
    };
  }, [topicModel, channelManager, appModel]);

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

  // Check if a topic is currently loading
  const isTopicLoading = (topicId: string): boolean => {
    return loadingTopics.has(topicId);
  };

  const handleTopicSelect = async (topicId: string) => {
    // If this is an AI topic that's not ready yet, try to create it first
    if (topicId.startsWith('chat-with-') && appModel?.aiAssistantModel) {
      const topic = topics.find(t => t.id === topicId);
      if (topic && isTopicLoading(topicId)) {
        console.log(`[TopicList] Topic ${topicId} is still loading, waiting before selection`);
        // We'll still allow selection but log a warning
      }
      
      // Try to ensure the topic exists (will create it if needed)
      if (topic && appModel.aiAssistantModel.ensureTopicExists) {
        const modelName = topic.name.replace('Chat with ', '');
        try {
          await appModel.aiAssistantModel.ensureTopicExists(modelName);
        } catch (error) {
          console.error(`[TopicList] Error creating topic for model ${modelName}:`, error);
          // Continue with selection even if creation failed - the parent will handle errors
        }
      }
    }
    
    // Call the parent's selection handler
    onTopicSelect(topicId);
  };

  const renderItem = ({ item }: { item: TopicListItem }) => (
    <List.Item
      title={item.name}
      description={
        item.isAITopic && isTopicLoading(item.id)
          ? "Preparing model..."
          : item.lastMessage || "No messages yet"
      }
      onPress={() => handleTopicSelect(item.id)}
      right={props => (
        <View style={styles.rightContent}>
          {item.isAITopic && isTopicLoading(item.id) && (
            <ActivityIndicator 
              animating={true} 
              size="small" 
              color={theme.colors.primary}
              style={styles.loadingIndicator} 
            />
          )}
          <Text style={styles.participantCount}>
            {item.participantCount} {item.participantCount === 1 ? 'participant' : 'participants'}
          </Text>
        </View>
      )}
    />
  );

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
        renderItem={renderItem}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    marginHorizontal: 16,
    marginVertical: 8,
  },
  participantCount: {
    fontSize: 12,
    opacity: 0.6,
    alignSelf: 'center',
    marginRight: 8,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  loadingIndicator: {
    marginLeft: 4
  }
}); 

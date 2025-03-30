/**
 * Hooks for chat topic management
 */

import { useEffect, useState } from 'react';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { useModelState } from '../useModelState';

export interface TopicListItem {
  id: string;
  name: string;
  lastMessage?: string;
  lastMessageTimestamp?: number;
  participantCount: number;
}

/**
 * Hook to get the topic ID for a chat between two users
 */
export function useTopicId(
  topicModel: TopicModel,
  myPersonId?: SHA256IdHash<Person>,
  otherPersonId?: SHA256IdHash<Person>
): string | undefined {
  const [topicId, setTopicId] = useState<string>();

  useEffect(() => {
    if (!myPersonId || !otherPersonId) return;

    async function createTopic() {
      try {
        // Get the ChannelManager from the TopicModel
        const channelManager = (topicModel as any).channelManager;
        if (!channelManager) {
          console.error('ChannelManager not available from TopicModel');
          return;
        }

        // Try to create the topic safely, which will return existing topic if it exists
        // This is the reliable way to get a topic - createOneToOneTopic is idempotent
        // and will return existing topic if found
        const topic = await topicModel.createOneToOneTopic(
          myPersonId as SHA256IdHash<Person>, 
          otherPersonId as SHA256IdHash<Person>
        );
        setTopicId(topic.id);
      } catch (error) {
        console.error('Error creating one-to-one topic:', error);
      }
    }

    createTopic();
  }, [topicModel, myPersonId, otherPersonId]);

  return topicId;
}

/**
 * Hook to get a topic room by channel ID using content-addressed storage pattern
 */
export function useTopicRoomByChannelId(
  topicModel: TopicModel,
  channelId?: string
): TopicRoom | undefined {
  const [topicRoom, setTopicRoom] = useState<TopicRoom>();

  useEffect(() => {
    if (!channelId) return;
    const id = channelId; // Create a stable reference to the non-undefined value

    let disconnect: (() => void) | undefined;
    let isSubscribed = true;

    async function enterRoom() {
      try {
        // Get the topic hash first
        const topicHash = await topicModel.topics.queryHashById(id);
        if (!topicHash) {
          console.error('Topic not found:', id);
          return;
        }

        // Get the topic object
        const topic = await topicModel.topics.queryById(id);
        if (!topic) {
          console.error('Topic data not found:', id);
          return;
        }

        // Enter the room with verified topic
        const room = await topicModel.enterTopicRoom(id);
        if (isSubscribed) {
          setTopicRoom(room);

          // Subscribe to new messages using a stable callback
          const onNewMessage = () => {
            // Handle new message
          };
          disconnect = room.onNewMessageReceived(onNewMessage);
        }
      } catch (error) {
        console.error('Error entering topic room:', error);
      }
    }

    enterRoom();

    // Cleanup when unmounting or channelId changes
    return () => {
      isSubscribed = false;
      if (disconnect) {
        disconnect();
      }
    };
  }, [channelId, topicModel]);

  return topicRoom;
}

/**
 * Hook to get a list of recent topics with their last messages and participant counts
 * using content-addressed storage pattern
 */
export function useTopics(
  topicModel?: TopicModel,
  channelManager?: ChannelManager,
  limit: number = 10
): TopicListItem[] {
  const [topics, setTopics] = useState<TopicListItem[]>([]);
  const { isReady } = useModelState(topicModel, 'TopicModel');

  useEffect(() => {
    if (!topicModel || !channelManager || !isReady) return;

    let isSubscribed = true;

    const loadTopics = async () => {
      try {
        console.log('[useTopics] Loading topics...');
        
        // Get all topics - the model is initialized by AppModel so we can use it directly
        const allTopics = await Promise.resolve(topicModel.topics);
        console.log(`[useTopics] Found ${Object.keys(allTopics).length} topics in topicModel.topics`);
        
        // Debug list all topic IDs
        console.log('[useTopics] All topic IDs:', Object.keys(allTopics));
        
        const rooms = await Promise.all(
          Object.entries(allTopics)
            .filter(([id, topic]) => {
              // Filter out functions and system topics
              if (typeof topic === 'function') return false;
              // Keep all user topics (don't filter system topics anymore)
              return true;
            })
            .map(async ([id]) => {
              try {
                // Get topic hash and verify existence
                const topic = await topicModel.topics.queryById(id);
                if (!topic) return null;

                return await topicModel.enterTopicRoom(id);
              } catch (error) {
                console.error('[useTopics] Error loading topic:', id, error);
                return null;
              }
            })
        );

        // Get last message and participants for each room
        const topicItems = await Promise.all(
          rooms.filter((room): room is TopicRoom => room !== null).map(async (room) => {
            try {
              // Get last message
              const messages = await channelManager.getObjectsWithType(
                'ChatMessage',
                { channelId: room.topic.id, orderBy: Order.Descending }
              );
              const lastMessage = messages[0];

              // Get channel info to get participant count
              // Use getObjectsWithType to get channel info as getChannelInfo might not exist
              const channelInfoObjects = await channelManager.getObjectsWithType(
                'ChannelInfo',
                { channelId: room.topic.id }
              );
              const channelInfo = channelInfoObjects[0];
              
              console.log(`[useTopics] Topic ${room.topic.id} (${room.topic.name}): ${
                messages.length > 0 ? 'Has messages' : 'No messages'}, Participants: ${
                channelInfo?.sharedWith?.length || 0}`);

              const item: TopicListItem = {
                id: room.topic.id,
                name: room.topic.name || 'Untitled Topic',
                lastMessage: lastMessage?.data?.text || '',
                lastMessageTimestamp: lastMessage?.creationTime?.getTime() || Date.now(),
                participantCount: channelInfo?.sharedWith?.length || 0
              };
              return item;
            } catch (error) {
              console.error('[useTopics] Error getting topic details:', room.topic.id, error);
              return null;
            }
          })
        );

        // Sort by last message timestamp and limit to specified number
        if (isSubscribed) {
          const validTopics = topicItems.filter((item): item is TopicListItem => item !== null);
          const sortedTopics = validTopics
            .sort((a, b) => ((b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0)))
            .slice(0, limit);
          
          console.log(`[useTopics] Loaded ${sortedTopics.length} topics`);
          setTopics(sortedTopics);
        }
      } catch (error) {
        console.error('[useTopics] Error loading topics:', error);
        if (isSubscribed) {
          setTopics([]);
        }
      }
    };

    // Initial load
    loadTopics().catch(error => {
      console.error('[useTopics] Error in initial topics load:', error);
    });

    // Subscribe to topic updates from the topic model
    let unsubscribe = () => {};
    if (typeof topicModel.onUpdated?.listen === 'function') {
      const unsub = topicModel.onUpdated.listen(() => {
        console.log('[useTopics] Topic model updated, refreshing topics');
        loadTopics().catch(error => {
          console.error('[useTopics] Error refreshing topics after update:', error);
        });
      });
      if (typeof unsub === 'function') {
        unsubscribe = unsub;
      }
    }

    // Also listen to channel updates since topics use channels
    let channelUnsubscribe = () => {};
    if (typeof channelManager.onUpdated?.listen === 'function') {
      const unsub = channelManager.onUpdated.listen(() => {
        console.log('[useTopics] Channel updated, refreshing topics');
        loadTopics().catch(error => {
          console.error('[useTopics] Error refreshing topics after channel update:', error);
        });
      });
      if (typeof unsub === 'function') {
        channelUnsubscribe = unsub;
      }
    }

    return () => {
      isSubscribed = false;
      unsubscribe();
      channelUnsubscribe();
    };
  }, [topicModel, channelManager, isReady, limit]);

  return topics;
} 
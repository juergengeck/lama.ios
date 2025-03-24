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
 * Hook to get a topic room by channel ID
 */
export function useTopicRoomByChannelId(
  topicModel: TopicModel,
  channelId?: string
): TopicRoom | undefined {
  const [topicRoom, setTopicRoom] = useState<TopicRoom>();

  useEffect(() => {
    if (!channelId) return;

    let disconnect: (() => void) | undefined;

    async function enterRoom() {
      try {
        // Type assertion since we already checked channelId is defined
        const room = await topicModel.enterTopicRoom(channelId as string);
        setTopicRoom(room);

        // Subscribe to new messages
        disconnect = room.onNewMessageReceived(() => {
          // Handle new message
        });
      } catch (error) {
        console.error('Error entering topic room:', error);
      }
    }

    enterRoom();

    // Cleanup when unmounting or channelId changes
    return () => {
      if (disconnect) {
        disconnect();
      }
    };
  }, [channelId, topicModel]);

  return topicRoom;
}

/**
 * Hook to get a list of recent topics with their last messages and participant counts
 */
export function useTopics(
  topicModel?: TopicModel,
  channelManager?: ChannelManager,
  limit: number = 10
): TopicListItem[] {
  const [topics, setTopics] = useState<TopicListItem[]>([]);

  useEffect(() => {
    if (!topicModel || !channelManager) return;

    const loadTopics = async () => {
      // Get all topics
      const allTopics = await Promise.resolve(topicModel.topics);
      const rooms = await Promise.all(
        Object.entries(allTopics).map(async ([id, topic]) => {
          if (!topic || typeof topic === 'function') return null;
          const room = await topicModel.enterTopicRoom(id);
          return room;
        })
      );

      // Get last message and participants for each room
      const topicItems = await Promise.all(
        rooms.filter((room): room is TopicRoom => room !== null).map(async (room) => {
          // Get last message
          const messages = await channelManager.getObjectsWithType(
            'ChatMessage',
            { channelId: room.topic.id, orderBy: Order.Descending }
          );
          const lastMessage = messages[0];

          // Get channel info to get participant count
          const channelData = await channelManager.getObjectsWithType(
            'ChannelInfo',
            { channelId: room.topic.id }
          );
          const channelInfo = channelData[0];

          return {
            id: room.topic.id,
            name: room.topic.name || 'Untitled Topic',
            lastMessage: lastMessage?.data?.text,
            lastMessageTimestamp: lastMessage?.creationTime?.getTime(),
            participantCount: channelInfo?.sharedWith?.length || 0
          };
        })
      );

      // Sort by last message timestamp and limit to specified number
      const sortedTopics = topicItems
        .sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0))
        .slice(0, limit);

      setTopics(sortedTopics);
    };

    loadTopics();
    
    // Subscribe to topic updates
    const unsubscribe = topicModel.onUpdated(() => {
      loadTopics();
    });

    return () => {
      unsubscribe();
    };
  }, [topicModel, channelManager, limit]);

  return topics;
} 
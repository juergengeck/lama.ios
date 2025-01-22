/**
 * Hooks for chat topic management
 */

import { useEffect, useState } from 'react';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';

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

    topicModel.createOneToOneTopic(myPersonId, otherPersonId)
      .then(topic => setTopicId(topic.id))
      .catch(console.error);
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
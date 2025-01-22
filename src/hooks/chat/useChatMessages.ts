/**
 * Hook for managing chat messages
 */

import { useEffect, useState } from 'react';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessage as OneChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';

interface ChatMessage {
  hash: string;
  authorIdHash: SHA256IdHash<Person>;
  timestamp: Date;
  content: string;
  attachments?: SHA256Hash[];
  thumbnails?: SHA256Hash[];
}

interface ChannelSelectionOptions {
  id?: string;
}

/**
 * Hook to get and manage chat messages
 */
export function useChatMessages(
  channelManager: ChannelManager,
  leuteModel: LeuteModel,
  channelId?: string
): [
  ChatMessage[],
  () => Promise<void>,
  boolean,
  () => Promise<void>,
  SHA256IdHash<Person> | undefined
] {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessageToggle, setNewMessageToggle] = useState(false);
  const [channelOwner, setChannelOwner] = useState<SHA256IdHash<Person>>();

  useEffect(() => {
    if (!channelId) return;

    async function loadMessages() {
      try {
        const channels = await channelManager.channels({ id: channelId });
        const channel = channels[0];
        if (!channel) return;

        setChannelOwner(channel.owner);

        const messageList = await channelManager.getObjectsWithType('ChatMessage', {
          channelId,
          orderBy: Order.Descending
        });

        setMessages(messageList.map((msg: ObjectData<OneChatMessage>) => ({
          hash: msg.channelEntryHash,
          authorIdHash: msg.data.sender,
          timestamp: msg.creationTime,
          content: msg.data.text,
          attachments: msg.data.attachments,
          thumbnails: msg.data.thumbnails
        })));

        // Subscribe to channel updates
        const unsubscribe = channelManager.onUpdated(() => {
          setNewMessageToggle(prev => !prev);
        });

        return () => {
          unsubscribe();
        };
      } catch (error) {
        console.error('Error loading messages:', error);
      }
    }

    loadMessages();
  }, [channelId, channelManager]);

  // Reload messages when new message arrives
  useEffect(() => {
    if (!channelId) return;

    async function reloadMessages() {
      try {
        const messageList = await channelManager.getObjectsWithType('ChatMessage', {
          channelId,
          orderBy: Order.Descending
        });

        setMessages(messageList.map((msg: ObjectData<OneChatMessage>) => ({
          hash: msg.channelEntryHash,
          authorIdHash: msg.data.sender,
          timestamp: msg.creationTime,
          content: msg.data.text,
          attachments: msg.data.attachments,
          thumbnails: msg.data.thumbnails
        })));
      } catch (error) {
        console.error('Error reloading messages:', error);
      }
    }

    reloadMessages();
  }, [channelId, channelManager, newMessageToggle]);

  const loadNextBatch = async () => {
    if (!channelId) return;

    try {
      const oldestMessage = messages[messages.length - 1];
      if (!oldestMessage) return;

      const olderMessages = await channelManager.getObjectsWithType('ChatMessage', {
        channelId,
        orderBy: Order.Descending,
        to: oldestMessage.timestamp
      });

      setMessages(prev => [
        ...prev,
        ...olderMessages.map((msg: ObjectData<OneChatMessage>) => ({
          hash: msg.channelEntryHash,
          authorIdHash: msg.data.sender,
          timestamp: msg.creationTime,
          content: msg.data.text,
          attachments: msg.data.attachments,
          thumbnails: msg.data.thumbnails
        }))
      ]);
    } catch (error) {
      console.error('Error loading next batch:', error);
    }
  };

  const forceReload = async () => {
    setNewMessageToggle(prev => !prev);
  };

  return [messages, loadNextBatch, newMessageToggle, forceReload, channelOwner];
} 
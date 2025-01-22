/**
 * Hook for managing chat messages
 */

import { useEffect, useState } from 'react';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessage as OneChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';

export interface ChatMessage {
  hash: string;
  authorIdHash: SHA256IdHash<Person>;
  timestamp: number;
  content: string;
  attachments?: any[];
}

interface ChannelSelectionOptions {
  id?: string;
}

/**
 * Hook for managing chat messages
 * @param channelId ID of the channel to load messages from
 * @param leuteModel LeuteModel instance
 * @param channelManager ChannelManager instance
 * @returns Array containing messages, loadNextBatch function, hasNewMessages flag, reloadMessages function, and channel owner
 */
export function useChatMessages(
  channelId: string | undefined,
  leuteModel: LeuteModel,
  channelManager: ChannelManager
): [ChatMessage[], () => Promise<void>, boolean, () => Promise<void>, SHA256IdHash<Person> | undefined] {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const [channelOwner, setChannelOwner] = useState<SHA256IdHash<Person>>();
  
  useEffect(() => {
    if (!channelId) {
      return;
    }
    
    // Get channel
    const getChannel = async () => {
      const channels = await channelManager.channels({ id: channelId });
      const channel = channels[0];
      if (!channel) {
        return;
      }
      
      // Set channel owner
      setChannelOwner(channel.owner);
      
      // Load initial messages
      await loadMessages();
      
      // Subscribe to new messages
      const unsubscribe = channelManager.onUpdated(() => {
        setHasNewMessages(true);
      });
      
      return () => {
        unsubscribe();
      };
    };
    
    getChannel();
  }, [channelId, channelManager]);
  
  const loadMessages = async () => {
    if (!channelId) {
      return;
    }
    
    const channels = await channelManager.channels({ id: channelId });
    const channel = channels[0];
    if (!channel) {
      return;
    }
    
    const messageList = await channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending
    });
    
    setMessages(messageList.map(msg => ({
      hash: msg.channelEntryHash,
      authorIdHash: msg.data.sender,
      timestamp: msg.creationTime.getTime(),
      content: msg.data.text,
      attachments: msg.data.attachments
    })));
    setHasNewMessages(false);
  };
  
  const loadNextBatch = async () => {
    if (!channelId || messages.length === 0) {
      return;
    }
    
    const channels = await channelManager.channels({ id: channelId });
    const channel = channels[0];
    if (!channel) {
      return;
    }
    
    const oldestMessage = messages[messages.length - 1];
    const olderMessages = await channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending,
      to: new Date(oldestMessage.timestamp)
    });
    
    setMessages([
      ...messages,
      ...olderMessages.map(msg => ({
        hash: msg.channelEntryHash,
        authorIdHash: msg.data.sender,
        timestamp: msg.creationTime.getTime(),
        content: msg.data.text,
        attachments: msg.data.attachments
      }))
    ]);
  };
  
  return [messages, loadNextBatch, hasNewMessages, loadMessages, channelOwner];
} 
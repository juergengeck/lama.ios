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

interface ChannelSelectionOptions {
  id?: string;
}

interface MessageWithMetadata extends OneChatMessage {
  _metadata?: {
    creationTime: Date;
    channelEntryHash: string;
  };
}

/**
 * Hook for managing chat messages using leute.one's data types
 * @param channelId ID of the channel to load messages from
 * @param leuteModel LeuteModel instance
 * @param channelManager ChannelManager instance
 * @returns Array containing messages, loadNextBatch function, hasNewMessages flag, reloadMessages function, and channel owner
 */
export function useChatMessages(
  channelId: string | undefined,
  leuteModel: LeuteModel,
  channelManager: ChannelManager
): [MessageWithMetadata[], () => Promise<void>, boolean, () => Promise<void>, SHA256IdHash<Person> | undefined] {
  const [messages, setMessages] = useState<MessageWithMetadata[]>([]);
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
      $type$: 'ChatMessage',
      text: msg.data.text,
      sender: msg.data.sender,
      status: 'sent',
      attachments: msg.data.attachments,
      _metadata: {
        creationTime: msg.creationTime,
        channelEntryHash: msg.channelEntryHash
      }
    } as MessageWithMetadata)));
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
      to: oldestMessage._metadata?.creationTime
    });
    
    setMessages([
      ...messages,
      ...olderMessages.map(msg => ({
        $type$: 'ChatMessage',
        text: msg.data.text,
        sender: msg.data.sender,
        status: 'sent',
        attachments: msg.data.attachments,
        _metadata: {
          creationTime: msg.creationTime,
          channelEntryHash: msg.channelEntryHash
        }
      } as MessageWithMetadata))
    ]);
  };
  
  return [messages, loadNextBatch, hasNewMessages, loadMessages, channelOwner];
} 
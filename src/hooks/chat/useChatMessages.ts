/**
 * Hook for managing chat messages
 */

import { useEffect, useState } from 'react';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChatMessageCard } from '@src/models/chat/types';
import { createMessageCard } from '@src/models/chat/transformers';

interface ChannelSelectionOptions {
  id?: string;
}

interface MessageEntry {
  message: ChatMessageCard;
  creationTime: Date;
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
): [ChatMessageCard[], () => Promise<void>, boolean, () => Promise<void>, SHA256IdHash<Person> | undefined] {
  const [messageEntries, setMessageEntries] = useState<MessageEntry[]>([]);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const [channelOwner, setChannelOwner] = useState<SHA256IdHash<Person>>();
  
  // Get AIAssistantModel via AppModel instance if available
  const getAIAssistantModel = () => {
    try {
      if (typeof (window as any).getAppModelInstance === 'function') {
        const appModel = (window as any).getAppModelInstance();
        if (appModel && appModel.getAIAssistantModel) {
          return appModel.getAIAssistantModel();
        }
      }
    } catch (e) {
      console.warn('[useChatMessages] Could not get AIAssistantModel:', e);
    }
    return null;
  };
  
  // Function to check if a sender is an AI
  const isAISender = (senderId: SHA256IdHash<Person>): boolean => {
    try {
      const aiAssistantModel = getAIAssistantModel();
      if (aiAssistantModel && typeof aiAssistantModel.isAIContact === 'function') {
        return aiAssistantModel.isAIContact(senderId);
      }
    } catch (e) {
      console.warn('[useChatMessages] Error checking AI sender:', e);
    }
    return false;
  };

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

    const myId = await leuteModel.myMainIdentity();
    
    const transformedMessages = messageList.map(msg => {
      // Check if this is a system message
      const isSystemMessage = msg.data.text?.startsWith('Chat initialized') ||
                             msg.data.text?.startsWith('Topic created');
                             
      // Check if sender matches current user
      const hasDifferentSender = myId && 
                                msg.data.sender && 
                                msg.data.sender.toString() !== myId.toString();
      
      // Check if the sender is an AI
      const isAI = isAISender(msg.data.sender);
                                
      // Create a ChatMessage from the channel data
      const chatMessage: ChatMessage = {
        $type$: 'ChatMessage',
        text: msg.data.text || '',
        sender: msg.data.sender,
        attachments: msg.data.attachments || []
      };
      
      // Create a ChatMessageCard with the message and metadata
      return {
        message: createMessageCard(
          { ...chatMessage, idHash: msg.channelEntryHash },
          !hasDifferentSender && !isSystemMessage, // isUser
          isAI, // isAI - use the explicit check
          isSystemMessage,
          msg.creationTime || new Date()
        ),
        creationTime: msg.creationTime || new Date()
      };
    });
    
    setMessageEntries(transformedMessages);
    setHasNewMessages(false);
  };
  
  const loadNextBatch = async () => {
    if (!channelId || messageEntries.length === 0) {
      return;
    }
    
    const channels = await channelManager.channels({ id: channelId });
    const channel = channels[0];
    if (!channel) {
      return;
    }
    
    const oldestEntry = messageEntries[messageEntries.length - 1];
    const olderMessages = await channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending,
      to: oldestEntry.creationTime
    });

    const myId = await leuteModel.myMainIdentity();
    
    const transformedMessages = olderMessages.map(msg => {
      // Check if this is a system message
      const isSystemMessage = msg.data.text?.startsWith('Chat initialized') ||
                             msg.data.text?.startsWith('Topic created');
                             
      // Check if sender matches current user
      const hasDifferentSender = myId && 
                                msg.data.sender && 
                                msg.data.sender.toString() !== myId.toString();
                                
      // Check if the sender is an AI
      const isAI = isAISender(msg.data.sender);
                                
      // Create a ChatMessage from the channel data
      const chatMessage: ChatMessage = {
        $type$: 'ChatMessage',
        text: msg.data.text || '',
        sender: msg.data.sender,
        attachments: msg.data.attachments || []
      };
      
      // Create a ChatMessageCard with the message and metadata
      return {
        message: createMessageCard(
          { ...chatMessage, idHash: msg.channelEntryHash },
          !hasDifferentSender && !isSystemMessage, // isUser
          isAI, // isAI - use the explicit check
          isSystemMessage,
          msg.creationTime || new Date()
        ),
        creationTime: msg.creationTime || new Date()
      };
    });
    
    setMessageEntries([...messageEntries, ...transformedMessages]);
  };
  
  return [messageEntries.map(entry => entry.message), loadNextBatch, hasNewMessages, loadMessages, channelOwner];
} 
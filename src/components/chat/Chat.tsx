/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import { useTopicRoomByChannelId } from '@src/hooks/chat/topicHooks';
import { useChatMessages } from '@src/hooks/chat/useChatMessages';
import type { AttachmentViewFactoryEntry } from '@src/types/chat';
import { defaultAttachmentViewFactoryEntries } from '@src/utils/attachmentViewRenderers';
import { MessageList, Message as UIMessage } from './MessageList';
import { InputToolbar } from './InputToolbar';
import ChatFileSelector from './ChatFileSelector';
import ChatAiSelector from './ChatAiSelector';
import type { AiResult } from '@src/types/ai';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { BlobDescriptor } from '@refinio/one.models/lib/recipes/BlobRecipes.js';
import { BlobDescriptorRecipe } from '@refinio/one.models/lib/recipes/BlobRecipes.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';

interface ChatProps {
  /**
   * The topic model used for storing messages
   */
  topicModel: TopicModel;
  
  /**
   * Leute model for getting person names and user ID
   */
  leuteModel: LeuteModel;
  
  /**
   * Channel manager for reading messages from channels
   */
  channelManager: ChannelManager;
  
  /**
   * Notifications manager
   */
  notifications: Notifications;
  
  /**
   * Additional attachment view factories
   */
  attachmentViewAdditions?: AttachmentViewFactoryEntry[];
  
  /**
   * Loading state
   */
  loading?: boolean;
  
  /**
   * Callback for handling AI results
   */
  onAiResult?: (result: AiResult) => Promise<void>;
}

export function Chat({
  topicModel,
  leuteModel,
  channelManager,
  notifications,
  attachmentViewAdditions,
  loading = false,
  onAiResult,
}: ChatProps) {
  const { topicId } = useLocalSearchParams<{ topicId: string }>();
  const [myPersonId, setMyPersonId] = useState<SHA256IdHash<Person> | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const listRef = useRef<FlatList>(null);
  
  // Get messages and topic room
  const [chatMessages, loadNextBatch, hasNewMessages, reloadMessages, channelOwner] = useChatMessages(
    topicId,
    leuteModel,
    channelManager
  );
  
  const topicRoom = useTopicRoomByChannelId(topicModel, topicId);

  // Transform messages for UI
  const messages: UIMessage[] = chatMessages.map(msg => ({
    id: msg.hash,
    content: msg.content,
    isUser: msg.authorIdHash === myPersonId,
    timestamp: new Date(msg.timestamp),
    isMarkdown: msg.attachments?.some(a => a.type === 'ai') ?? false
  }));

  // Reset notification count when messages change
  useEffect(() => {
    if (topicId) {
      notifications.resetNotificatioinCountForTopic(topicId);
    }
  }, [topicId, messages, notifications]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (listRef.current && messages.length > 0) {
      listRef.current.scrollToEnd({ animated: true });
    }
  }, [messages.length]);

  useEffect(() => {
    const loadPersonId = async () => {
      if (!leuteModel) return;
      const me = await leuteModel.me();
      const mainId = await me.mainIdentity();
      setMyPersonId(mainId);
    };
    loadPersonId();
  }, [leuteModel]);

  const sendMessage = async (content: string) => {
    if (!myPersonId || !topicRoom) return;
    
    setIsProcessing(true);
    try {
      await topicRoom.sendMessage(content, undefined, channelOwner ?? null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImageSelected = async (files: { uri: string, type: string, name: string }[]) => {
    if (!myPersonId || !topicRoom) return;

    setIsProcessing(true);
    try {
      const hashes = await Promise.all(files.map(async file => {
        // Get file data as base64
        const response = await fetch(file.uri);
        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        
        // Store blob and get hash
        const result = await storeArrayBufferAsBlob(arrayBuffer);
        return result.hash;
      }));

      await topicRoom.sendMessageWithAttachmentAsHash(
        '',
        hashes,
        undefined,
        channelOwner ?? null
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelected = async (files: { uri: string, type: string, name: string }[]) => {
    if (!myPersonId || !topicRoom) return;

    setIsProcessing(true);
    try {
      const hashes = await Promise.all(files.map(async file => {
        // Get file data as base64
        const response = await fetch(file.uri);
        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        
        // Store blob and get hash
        const result = await storeArrayBufferAsBlob(arrayBuffer);
        return result.hash;
      }));

      await topicRoom.sendMessageWithAttachmentAsHash(
        '',
        hashes,
        undefined,
        channelOwner ?? null
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAiResult = async (result: AiResult) => {
    if (!myPersonId || !topicRoom) return;
    
    setIsProcessing(true);
    try {
      if (result.files && result.files.length > 0) {
        const hashes = await Promise.all(result.files.map(async file => {
          // Get file data as base64
          const response = await fetch(file.uri);
          const blob = await response.blob();
          const arrayBuffer = await blob.arrayBuffer();
          
          // Store blob and get hash
          const result = await storeArrayBufferAsBlob(arrayBuffer);
          return result.hash;
        }));

        await topicRoom.sendMessageWithAttachmentAsHash(
          result.text || '',
          hashes,
          undefined,
          channelOwner ?? null
        );
      } else if (result.text) {
        await topicRoom.sendMessage(result.text, undefined, channelOwner ?? null);
      }

      if (onAiResult) {
        await onAiResult(result);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <View style={styles.container}>
      <MessageList
        messages={messages}
        isGenerating={loading || isProcessing}
      />
      <View style={styles.inputContainer}>
        <ChatFileSelector 
          loading={loading || isProcessing}
          onFileChange={handleFileSelected}
        />
        <ChatAiSelector
          loading={loading || isProcessing}
          onAiResult={handleAiResult}
          onImageSelected={handleImageSelected}
        />
        <InputToolbar
          isProcessing={loading || isProcessing}
          onSend={sendMessage}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },
}); 
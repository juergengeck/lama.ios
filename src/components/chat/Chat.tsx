/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import { useTopicRoomByChannelId } from '@src/hooks/chat/topicHooks';
import { useChatMessages } from '@src/hooks/chat/useChatMessages';
import type { AttachmentViewFactoryEntry } from '@src/types/chat';
import { defaultAttachmentViewFactoryEntries } from '@src/utils/attachmentViewRenderers';
import { MessageList } from './MessageList';
import { InputToolbar } from './InputToolbar';
import ChatFileSelector from './ChatFileSelector';
import ChatAiSelector from './ChatAiSelector';
import type { AiResult } from '@src/types/ai';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { BlobDescriptor } from '@refinio/one.models/lib/recipes/BlobRecipes.js';
import { BlobDescriptorRecipe } from '@refinio/one.models/lib/recipes/BlobRecipes.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { AIAssistantModel } from '@src/models/AIAssistantModel';
import { ChatHeader, DEFAULT_MODELS } from './ChatHeader';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';

interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: number;
  isMarkdown: boolean;
  sender: string;
}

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
  const [aiModel, setAiModel] = useState<AIAssistantModel>();
  const listRef = useRef<FlatList>(null);
  
  // Get messages and topic room
  const [chatMessages, loadNextBatch, hasNewMessages, reloadMessages, channelOwner] = useChatMessages(
    topicId,
    leuteModel,
    channelManager
  );
  
  const topicRoom = useTopicRoomByChannelId(topicModel, topicId);
  const [participants, setParticipants] = useState<SomeoneModel[]>([]);

  // Load participants when topic room changes
  useEffect(() => {
    if (topicRoom && channelOwner) {
      // For now, just show the channel owner and current user
      const loadParticipants = async () => {
        const participantList: SomeoneModel[] = [];
        
        // Add channel owner
        const ownerSomeone = await leuteModel.getSomeone(channelOwner);
        if (ownerSomeone) {
          participantList.push(ownerSomeone);
        }

        // Add current user if we have their ID
        if (myPersonId) {
          const me = await leuteModel.me();
          if (me) {
            participantList.push(me);
          }
        }

        setParticipants(participantList);
      };

      loadParticipants().catch(console.error);
    }
  }, [topicRoom, channelOwner, myPersonId, leuteModel]);

  // Initialize AI model when topic room is ready
  useEffect(() => {
    if (topicRoom && !aiModel) {
      const model = new AIAssistantModel(topicModel, leuteModel, channelManager);
      model.enterTopicRoom(topicId).then(() => {
        setAiModel(model);
      }).catch(error => {
        console.error('Error initializing AI model:', error);
      });
    }
  }, [topicRoom, topicId, topicModel, leuteModel, channelManager]);

  // Transform messages for UI
  const messages: Message[] = chatMessages.map(msg => ({
    id: msg.hash,
    content: msg.content,
    isUser: msg.authorIdHash === myPersonId,
    timestamp: msg.timestamp,
    isMarkdown: msg.attachments?.some(a => a.type === 'ai') ?? false,
    sender: msg.authorIdHash.toString()
  }));

  // Get last message for preview
  const lastMessage = messages[messages.length - 1];
  const lastMessagePreview = lastMessage ? 
    (lastMessage.content.length > 50 ? 
      lastMessage.content.substring(0, 47) + '...' : 
      lastMessage.content) : 
    undefined;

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
      <ChatHeader
        topicName={topicRoom?.topic?.name || 'Chat'}
        topicDescription={lastMessagePreview}
        participantCount={participants.length}
        selectedModel={DEFAULT_MODELS[0]}
        availableModels={DEFAULT_MODELS}
        onModelSelect={(model) => {
          if (aiModel) {
            aiModel.setProviderEnabled(model.id, true);
          }
        }}
        status={aiModel ? 'connected' : 'connecting'}
        onBack={() => router.back()}
        onSettings={() => router.push('/(screens)/settings')}
        onTopicInfoPress={() => {
          // TODO: Implement topic info modal/screen
        }}
      />
      <MessageList
        messages={messages}
        isGenerating={loading || isProcessing}
      />
      <View style={styles.inputContainer}>
        <ChatFileSelector 
          loading={loading || isProcessing}
          onFileChange={handleFileSelected}
        />
        {aiModel && (
          <ChatAiSelector
            loading={loading || isProcessing}
            aiModel={aiModel}
            onAiResult={handleAiResult}
            onImageSelected={handleImageSelected}
          />
        )}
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
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
}); 
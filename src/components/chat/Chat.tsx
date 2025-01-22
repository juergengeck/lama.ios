/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, FlatList, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { IconButton, useTheme, Portal, Dialog } from 'react-native-paper';
import { useLocalSearchParams } from 'expo-router';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import { useTopicRoomByChannelId } from '@src/hooks/chat/topicHooks';
import { useChatMessages } from '@src/hooks/chat/useChatMessages';
import { ChatBubble } from './ChatBubble';
import ChatFileSelector from './ChatFileSelector';
import ChatAiSelector from './ChatAiSelector';
import { generateThumbnails } from '@src/utils/thumbnail';
import type { AttachmentViewFactoryEntry } from '@src/types/chat';
import { defaultAttachmentViewFactoryEntries } from '@src/utils/attachmentViewRenderers';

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
}

export function Chat({
  topicModel,
  leuteModel,
  channelManager,
  notifications,
  attachmentViewAdditions,
}: ChatProps) {
  const { topicId } = useLocalSearchParams<{ topicId: string }>();
  const theme = useTheme();
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const listRef = useRef<FlatList>(null);
  
  // Get messages and topic room
  const [messages, loadNextBatch, hasNewMessages, reloadMessages, channelOwner] = useChatMessages(
    topicId,
    leuteModel,
    channelManager
  );
  
  const topicRoom = useTopicRoomByChannelId(topicModel, topicId);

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

  const sortedMessages = [...messages].sort((a, b) => a.timestamp - b.timestamp);

  const me = await leuteModel.me();
  const myPersonId = me.mainIdentity;

  const sendMessage = async () => {
    if (!inputMessage.trim() || !topicRoom) return;

    try {
      setLoading(true);
      await topicRoom.sendMessage(inputMessage, undefined, channelOwner ?? null);
      setInputMessage('');
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSendFiles = async (files: Array<File>, image?: boolean) => {
    if (!files.length || !topicRoom) return;

    try {
      setLoading(true);
      const message = inputMessage.trim();

      if (image) {
        const thumbnails = await generateThumbnails(files, [300, 300]);
        const imagesData = files.map((originalImage, index) => ({
          original: originalImage,
          thumbnail: thumbnails[index]
        }));
        
        await topicRoom.sendImages(imagesData, message, channelOwner ?? null);
      } else {
        await topicRoom.sendFiles(files, message, channelOwner ?? null);
      }
      
      setInputMessage('');
    } catch (error) {
      console.error('Error sending files:', error);
    } finally {
      setLoading(false);
    }
  };

  const isFirstMessageInSequence = (index: number): boolean => {
    if (index === 0) return true;
    const currentMsg = sortedMessages[index];
    const previousMsg = sortedMessages[index - 1];
    return (
      currentMsg.authorIdHash !== previousMsg.authorIdHash ||
      currentMsg.timestamp.getTime() - previousMsg.timestamp.getTime() > 5 * 60 * 1000
    );
  };

  const renderMessage = ({ item, index }: { item: any; index: number }) => {
    const isOutgoing = item.authorIdHash === myPersonId;
    const showSender = isFirstMessageInSequence(index);

    return (
      <ChatBubble
        date={item.timestamp}
        isOutgoing={isOutgoing}
        sender={showSender ? leuteModel.getPersonName(item.authorIdHash) : undefined}
        message={item.content}
        attachmentsViews={item.attachments?.map((attachment: any) => (
          // Render attachment views based on type
          <View key={attachment.hash} />
        ))}
      />
    );
  };

  const handleImageSelected = async (result: AiResult) => {
    if (topicRoom && result.files.length > 0) {
      await topicRoom.send({
        type: 'image',
        files: result.files
      });
    }
  };

  const handleFilesSelected = async (files: File[]) => {
    if (topicRoom && files.length > 0) {
      await topicRoom.send({
        type: 'file',
        files: files
      });
    }
  };

  const handleAiResult = async (result: AiResult) => {
    if (topicRoom) {
      await topicRoom.sendMessage(result.text, undefined, channelOwner ?? null);
    }
  };

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <FlatList
        ref={listRef}
        data={sortedMessages}
        renderItem={renderMessage}
        keyExtractor={(item, index) => `${item.hash}-${index}`}
        onEndReached={loadNextBatch}
        onEndReachedThreshold={0.1}
        inverted
        contentContainerStyle={styles.messageList}
      />

      <View style={styles.inputContainer}>
        <ChatAiSelector
          onAiResult={handleAiResult}
        />
        
        <ChatFileSelector
          loading={loading}
          onFileChange={handleFilesSelected}
        />
        
        <TextInput
          value={inputMessage}
          onChangeText={setInputMessage}
          placeholder="Type a message..."
          multiline
          style={[
            styles.input,
            { backgroundColor: theme.colors.surfaceVariant }
          ]}
        />
        
        <IconButton
          icon="send"
          size={24}
          disabled={loading || !inputMessage.trim()}
          onPress={sendMessage}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  messageList: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.1)',
  },
  input: {
    flex: 1,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxHeight: 100,
    borderRadius: 20,
  },
}); 
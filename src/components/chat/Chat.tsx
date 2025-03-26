/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 * Supports both local AI chat and leute.one chat.
 * Follows ONE platform's local-first and data sovereignty principles.
 */

import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { useTranslation } from 'react-i18next';
import { MessageList } from './MessageList';
import { InputToolbar } from './InputToolbar';
import ChatFileSelector from './ChatFileSelector';
import { ChatHeader } from './ChatHeader';
import { useChatModel } from '@src/hooks/chat/useChatModel';
import type { ChatModel } from '@src/models/chat/ChatModel';

interface ChatProps {
  /**
   * The chat model instance
   */
  chatModel: ChatModel;
  
  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Optional callback for handling message sending
   * If provided, this will be called instead of the default send behavior
   */
  onSendMessage?: (content: string) => Promise<void>;
}

export function Chat({
  chatModel,
  loading = false,
  onSendMessage,
}: ChatProps) {
  const { t } = useTranslation('chat');
  const { topicId } = useLocalSearchParams<{ topicId: string }>();
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Get chat state and actions
  const [{ messages, isGenerating, connectionStatus }, actions] = useChatModel(chatModel);
  
  // Enter topic room when ID changes
  useEffect(() => {
    if (topicId) {
      console.log(`[Chat] Initializing chat for topic: ${topicId}`);
      let mounted = true;
      
      const initializeChat = async () => {
        try {
          // First enter the topic room
          await actions.enterTopicRoom(topicId);
          console.log(`[Chat] Successfully entered topic room`);
          
          // If we're still mounted, set up message handling
          if (mounted) {
            console.log(`[Chat] Chat initialized successfully`);
          }
        } catch (error) {
          console.error(`[Chat] Error initializing chat:`, error);
          if (mounted) {
            router.back();
          }
        }
      };
      
      initializeChat();
      
      return () => {
        mounted = false;
      };
    }
  }, [topicId, actions]);

  const handleSendMessage = async (content: string) => {
    if (!content.trim()) return;
    
    setIsProcessing(true);
    try {
      if (onSendMessage) {
        await onSendMessage(content);
      } else {
        await actions.sendMessage(content);
      }
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelected = async (files: { uri: string, type: string, name: string }[]) => {
    setIsProcessing(true);
    try {
      const hashes = await Promise.all(files.map(async file => {
        const response = await fetch(file.uri);
        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        const result = await storeArrayBufferAsBlob(arrayBuffer);
        return result.hash as SHA256Hash;
      }));

      await actions.sendMessageWithAttachments('', hashes);
    } catch (error) {
      console.error('Error sending file:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <View style={styles.container}>
      <ChatHeader
        topicName={topicId || 'Chat'}
        status={connectionStatus}
        onBack={() => router.back()}
      />
      <View style={styles.messageContainer}>
        <MessageList
          messages={messages}
          isGenerating={loading || isProcessing || isGenerating}
          emptyMessage={t('noMessages')}
          loadingMessage={t('loading')}
        />
      </View>
      <View style={styles.inputContainer}>
        <View style={styles.inputRow}>
          <ChatFileSelector 
            loading={loading || isProcessing || isGenerating}
            onFileChange={handleFileSelected}
          />
          <View style={styles.inputToolbarContainer}>
            <InputToolbar
              isProcessing={loading || isProcessing || isGenerating}
              onSend={handleSendMessage}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  messageContainer: {
    flex: 1,
  },
  inputContainer: {
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    backgroundColor: '#fff',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  inputToolbarContainer: {
    flex: 1,
  },
}); 
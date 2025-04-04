/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 * Supports both local AI chat and leute.one chat.
 * Follows ONE platform's local-first and data sovereignty principles.
 */

import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, ImageBackground, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme } from 'react-native-paper';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { useTranslation } from 'react-i18next';
import { MessageList, MessageListMethods } from './MessageList';
import { InputToolbar } from './InputToolbar';
import ChatFileSelector from './ChatFileSelector';
import { ChatHeader, type ConnectionStatus } from './ChatHeader';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type { LLM } from '@src/types/llm';
import { Namespaces } from '@src/i18n/namespaces';

// Import the background image
const backgroundImage = require('@src/assets/images/new_organic_pattern_dark.png');

interface ChatProps {
  /**
   * The ChatModel instance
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

  /**
   * Optional LLM model to use for generating responses
   */
  llmModel?: {
    generate: (params: {
      input: string;
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stopTokens?: string[];
    }) => Promise<{
      text: string;
      tokens?: number;
      timeToGenerate?: number;
    }>;
  };
}

export function Chat({
  chatModel,
  loading = false,
  onSendMessage,
  llmModel,
}: ChatProps) {
  // Component instance ID for tracking
  const instanceId = React.useRef(`chat-${Math.random().toString(36).substring(2, 10)}`);
  
  const theme = useTheme();
  const { t } = useTranslation('chat');
  const tMessages = useTranslation(Namespaces.MESSAGES).t;
  const { id } = useLocalSearchParams<{ id: string }>();
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<TopicRoom | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [hasNewMessages, setHasNewMessages] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const messageListRef = useRef<MessageListMethods>(null);
  
  console.log(`[Chat] Component instance ${instanceId.current} mounted`, { 
    hasOnSendMessageHandler: !!onSendMessage, 
    onSendMessageType: typeof onSendMessage,
    time: new Date().toISOString(),
    onSendMessageRefStr: onSendMessage ? onSendMessage.toString().substring(0, 50) + '...' : 'undefined'
  });
  
  // Subscribe to message updates from ChatModel
  useEffect(() => {
    // Get initial messages
    const initialMessages = chatModel.getMessages();
    console.log(`[Chat] Loaded ${initialMessages.length} initial messages`);
    
    // Log message details to debug
    initialMessages.forEach((msg, idx) => {
      const text = msg.messageRef?.text || '';
      console.log(`[Chat] Initial message #${idx}:`, {
        text: text.substring(0, 30) + (text.length > 30 ? '...' : ''),
        isUser: !!msg.isUser,
        isAI: !!msg.isAI,
        isSystem: !!msg.isSystem,
        hash: msg.hash,
        authorIdHash: msg.messageRef?.sender.toString().substring(0, 8) + '...',
        timestamp: msg.creationTime?.getTime() || Date.now()
      });
    });
    
    setMessages(initialMessages);
    
    // Subscribe to updates
    const listener = () => {
      console.log('[Chat] Messages updated, loading new messages');
      const updatedMessages = chatModel.getMessages();
      console.log(`[Chat] Updated message count: ${updatedMessages.length}`);
      
      // Identify and log new messages
      if (updatedMessages.length > messages.length) {
        console.log(`[Chat] Found ${updatedMessages.length - messages.length} new messages`);
        const newMessages = updatedMessages.slice(messages.length);
        newMessages.forEach((msg, idx) => {
          const text = msg.messageRef?.text || '';
          console.log(`[Chat] New message #${idx}:`, {
            text: text.substring(0, 30) + (text.length > 30 ? '...' : ''),
            isUser: !!msg.isUser,
            isAI: !!msg.isAI,
            isSystem: !!msg.isSystem,
            hash: msg.hash,
            authorIdHash: msg.messageRef?.sender.toString().substring(0, 8) + '...',
            timestamp: msg.creationTime?.getTime() || Date.now()
          });
        });
      }
      
      setMessages(updatedMessages);
      setHasNewMessages(true);
    };
    
    console.log('[Chat] Setting up subscription to onMessagesUpdate');
    const unsubscribe = chatModel.onMessagesUpdate.listen(listener);
    
    // Return cleanup function
    return () => {
      console.log('[Chat] Cleaning up message update subscription');
      unsubscribe();
    };
  }, [chatModel]);
  
  // Enter topic room on initialization (already handled by TopicScreen)
  useEffect(() => {
    if (!room) {
      const currentRoom = chatModel.getCurrentTopicRoom();
      if (currentRoom) {
        console.log('[Chat] Using already initialized room');
      } else {
        console.log('[Chat] No room initialized yet');
      }
    }
  }, [chatModel, room]);

  const handleSendMessage = async (content: string) => {
    console.log(`[Chat] handleSendMessage called on instance ${instanceId.current} with content:`, content.substring(0, 20) + (content.length > 20 ? '...' : ''));
    console.log('[Chat] onSendMessage available:', !!onSendMessage);
    
    if (!content.trim()) return;
    
    setIsProcessing(true);
    setError(null);
    
    try {
      // No fallbacks - onSendMessage must be provided
      if (!onSendMessage) {
        throw new Error('onSendMessage prop is required for Chat component');
      }
      
      console.log('[Chat] Calling provided onSendMessage handler');
      await onSendMessage(content);
      console.log('[Chat] onSendMessage handler completed successfully');
      
      // Force scroll to bottom immediately after sending
      messageListRef.current?.scrollToBottom(false);
      
      // Also scroll after a delay to ensure new messages are rendered
      setTimeout(() => {
        messageListRef.current?.scrollToBottom(true);
      }, 300);
    } catch (error) {
      console.error('Error sending message:', error);
      setError('Failed to send message');
    } finally {
      setIsProcessing(false);
    }
  };

  const answerWithLLM = async (userMessage: string) => {
    if (!llmModel) return;
    
    try {
      setIsGenerating(true);
      
      // Generate response from LLM
      const result = await llmModel.generate({
        input: userMessage,
        maxTokens: 2048,
        temperature: 0.7,
        topP: 0.9,
        stopTokens: ['</s>', '\nuser:', '\nassistant:']
      });
      
      // Send AI response as a new message
      await chatModel.sendMessage(result.text);
      
      // Scroll to bottom after AI response
      setTimeout(() => {
        messageListRef.current?.scrollToBottom();
      }, 300);
    } catch (error) {
      console.error('Error generating AI response:', error);
      setError('Failed to generate AI response');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileSelected = async (files: { uri: string, type: string, name: string }[]) => {
    setIsProcessing(true);
    setError(null);
    try {
      const hashes = await Promise.all(files.map(async file => {
        const response = await fetch(file.uri);
        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        const result = await storeArrayBufferAsBlob(arrayBuffer);
        return result.hash;
      }));

      await chatModel.sendMessageWithAttachments('', hashes as SHA256Hash[]);
      
      // Scroll to bottom after sending
      setTimeout(() => {
        messageListRef.current?.scrollToBottom();
      }, 300); // Allow time for message to be added to the list
    } catch (error) {
      console.error('Error sending file:', error);
      setError('Failed to send file');
    } finally {
      setIsProcessing(false);
    }
  };

  const loadNextBatch = async () => {
    // For now, we'll just log this as the ChatModel doesn't support pagination yet
    console.log('[Chat] Load next batch requested, but not implemented');
  };

  // Handle showing signatures
  const handleShowSignatures = (messageHash: string) => {
    router.push(`/(screens)/messages/signatures/${messageHash}`);
  };

  const connectionStatus: ConnectionStatus = error ? 'disconnected' : hasNewMessages ? 'connected' : 'connected';

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.dark ? '#1e1e1e' : undefined }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0} // Adjust for header height
    >
      <ChatHeader
        topicName={id || t('title')}
        status={connectionStatus}
        onBack={() => router.back()}
      />
      <ImageBackground 
        source={backgroundImage}
        resizeMode="cover"
        style={styles.messageContainer}
      >
        <MessageList
          ref={messageListRef}
          messages={messages || []}
          onLoadMore={loadNextBatch}
          isGenerating={loading || isProcessing || isGenerating}
          emptyMessage={error || tMessages('empty')}
          loadingMessage={isGenerating ? tMessages('generating') : tMessages('loading')}
          contentContainerStyle={{ paddingBottom: 16 }}
          onShowSignatures={handleShowSignatures}
        />
      </ImageBackground>
      <View style={[styles.inputContainer, { backgroundColor: theme.colors.surface }]}>
        <View style={styles.inputRow}>
          <ChatFileSelector 
            loading={loading || isProcessing}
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
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  messageContainer: {
    flex: 1,
  },
  inputContainer: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.1)',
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
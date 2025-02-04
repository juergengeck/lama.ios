import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from 'react-native-paper';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import { ChatHeader } from '@src/components/chat/ChatHeader';
import { useLLM } from '@src/hooks/ai/useLLM';
import type { ChatMessage } from '@src/models/chat/types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';

export default function LocalChatScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  
  const { 
    isInitialized,
    isGenerating,
    chat 
  } = useLLM({
    onError: (error) => {
      console.error('LLM Error:', error);
      // TODO: Show error toast
    },
    onProgress: (event) => {
      // Optional: Show typing indicator or stream responses
      console.log('Progress:', event);
    }
  });

  const handleSendMessage = React.useCallback(async (content: string) => {
    if (!content.trim() || !isInitialized) return;

    // Add user message
    const userMessage: ChatMessage = {
      $type$: 'ChatMessage',
      authorIdHash: 'user' as SHA256IdHash<Person>, // Placeholder for local chat
      timestamp: Date.now(),
      content: content.trim(),
      text: content.trim(),
      sender: 'user' as SHA256IdHash<Person>, // Placeholder for local chat
    };
    setMessages(prev => [...prev, userMessage]);

    try {
      // Get AI response
      const result = await chat([...messages, userMessage]);
      
      // Add AI message
      const aiMessage: ChatMessage = {
        $type$: 'ChatMessage',
        authorIdHash: 'assistant' as SHA256IdHash<Person>, // Placeholder for local chat
        timestamp: Date.now(),
        content: result.text,
        text: result.text,
        sender: 'assistant' as SHA256IdHash<Person>, // Placeholder for local chat
      };
      setMessages(prev => [...prev, aiMessage]);
    } catch (error) {
      console.error('Failed to get AI response:', error);
      // TODO: Show error toast
    }
  }, [chat, messages, isInitialized]);

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 44 + insets.top : 0}
    >
      <Stack.Screen
        options={{
          header: () => (
            <ChatHeader
              topicName={t('ai.localChat')}
              status={isInitialized ? 'connected' : 'connecting'}
              showBack
            />
          )
        }}
      />

      <View style={styles.messageList}>
        <MessageList
          messages={messages}
          emptyMessage={t('ai.startChat')}
          loadingMessage={t('ai.initializing')}
          isGenerating={isGenerating}
        />
      </View>

      <InputToolbar
        onSend={handleSendMessage}
        isProcessing={isGenerating}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  messageList: {
    flex: 1,
  },
}); 
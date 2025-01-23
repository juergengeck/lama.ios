import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme, Text } from 'react-native-paper';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import ChatHeader from '@src/components/chat/ChatHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { DEFAULT_MODELS } from '@src/models/chat/types';
import type { ChatMessage } from '@src/models/chat/types';

export default function MessagesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { instance } = useInstance();
  const [selectedModel, setSelectedModel] = React.useState(DEFAULT_MODELS[0]);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [connectionStatus, setConnectionStatus] = React.useState<'connected' | 'connecting' | 'disconnected'>('disconnected');

  const handleSendMessage = React.useCallback(async (content: string) => {
    setIsGenerating(true);
    try {
      // TODO: Implement message sending
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        content,
        timestamp: Date.now(),
        sender: 'user',
      }]);
    } finally {
      setIsGenerating(false);
    }
  }, []);

  const handleLoadMore = React.useCallback(async () => {
    // TODO: Implement loading more messages
  }, []);

  return (
    <KeyboardAvoidingView
      style={[
        styles.container,
        { backgroundColor: theme.colors.background }
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 44 + insets.top : 0}
    >
      <ChatHeader
        selectedModel={selectedModel}
        availableModels={DEFAULT_MODELS}
        onModelSelect={setSelectedModel}
        status={connectionStatus}
        onSettings={() => router.push('/settings')}
      />
      
      <MessageList
        messages={messages}
        onLoadMore={handleLoadMore}
        contentContainerStyle={{ paddingTop: 16 }}
      />
      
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
}); 
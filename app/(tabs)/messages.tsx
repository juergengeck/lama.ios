import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from 'react-native-paper';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import { ChatHeader } from '@src/components/chat/ChatHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatModel } from '@src/hooks/chat/useChatModel';
import { useRouter } from 'expo-router';

export default function MessagesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [
    { messages, isGenerating, selectedModel, availableModels, connectionStatus },
    { sendMessage, selectModel, loadMoreHistory }
  ] = useChatModel();

  return (
    <KeyboardAvoidingView 
      style={[
        styles.container,
        { backgroundColor: theme.colors.background }
      ]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <ChatHeader
        selectedModel={selectedModel}
        availableModels={availableModels}
        onModelSelect={selectModel}
        status={connectionStatus}
        onSettings={() => router.push('/settings')}
      />
      
      <View style={[
        styles.content,
        {
          paddingBottom: insets.bottom,
          backgroundColor: theme.colors.background,
        }
      ]}>
        <MessageList
          messages={messages}
          isGenerating={isGenerating}
          onRefresh={loadMoreHistory}
        />
        <InputToolbar
          onSend={sendMessage}
          isProcessing={isGenerating}
          placeholder="Message"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
}); 
import React from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme, Text, IconButton } from 'react-native-paper';
import { useRouter, Stack, useLocalSearchParams } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatModel } from '@src/models/chat/ChatModel';
import { MessageList } from '@src/components/chat/MessageList';
import { InputToolbar } from '@src/components/chat/InputToolbar';
import { ChatHeader } from '@src/components/chat/ChatHeader';
import { useChatModel } from '@src/hooks/chat/useChatModel';

export default function TopicScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [isGenerating, setIsGenerating] = React.useState(false);

  // Initialize chat model
  const [chatModel] = React.useState(() => 
    new ChatModel(
      instance!.topicModel,
      instance!.channelManager,
      instance!.leuteModel
    )
  );

  // Get messages and chat state
  const [{ messages, connectionStatus }, actions] = useChatModel(chatModel);

  // Enter topic room when ID changes
  React.useEffect(() => {
    if (id) {
      actions.enterTopicRoom(id as string).catch(console.error);
    }
  }, [id, actions]);

  const handleSendMessage = React.useCallback(async (content: string) => {
    if (!content.trim()) return;

    setIsGenerating(true);
    try {
      await actions.sendMessage(content);
    } catch (error) {
      console.error('Failed to send message:', error);
    } finally {
      setIsGenerating(false);
    }
  }, [actions]);

  const handleBack = React.useCallback(() => {
    router.back();
  }, [router]);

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
              topicName={t('topics.defaultName')}
              status={connectionStatus}
              onBack={handleBack}
            />
          )
        }}
      />

      <View style={styles.messageList}>
        <MessageList
          messages={messages}
          emptyMessage={t('topics.noMessages')}
          loadingMessage={t('topics.loading')}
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
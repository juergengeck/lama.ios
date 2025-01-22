import React, { useCallback, useRef } from 'react';
import { View, FlatList, StyleSheet, RefreshControl } from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';
import { MessageBubble, MessageStatus } from './MessageBubble';

export interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  status?: MessageStatus;
  isMarkdown?: boolean;
}

export interface MessageListProps {
  /**
   * Array of messages to display
   */
  messages: Message[];
  
  /**
   * Called when user pulls to refresh
   */
  onRefresh?: () => void;
  
  /**
   * Whether we're currently refreshing
   */
  isRefreshing?: boolean;
  
  /**
   * Whether the LLM is currently generating a response
   */
  isGenerating?: boolean;
}

export function MessageList({
  messages,
  onRefresh,
  isRefreshing = false,
  isGenerating = false,
}: MessageListProps) {
  const theme = useTheme();
  const listRef = useRef<FlatList>(null);
  const showScrollButton = messages.length > 15;
  
  const scrollToBottom = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, []);
  
  const renderMessage = useCallback(({ item: message }: { item: Message }) => (
    <MessageBubble
      key={message.id}
      content={message.content}
      isUser={message.isUser}
      timestamp={message.timestamp}
      status={message.status}
      isMarkdown={message.isMarkdown}
    />
  ), []);

  const keyExtractor = useCallback((item: Message) => item.id, []);

  const ListFooterComponent = useCallback(() => (
    isGenerating ? (
      <View style={styles.generatingContainer}>
        <MessageBubble
          content="..."
          isUser={false}
          timestamp={new Date()}
          status="sending"
        />
      </View>
    ) : null
  ), [isGenerating]);

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={messages}
        renderItem={renderMessage}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.contentContainer}
        ListFooterComponent={ListFooterComponent}
        refreshControl={onRefresh ? (
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
          />
        ) : undefined}
        onContentSizeChange={scrollToBottom}
        onLayout={scrollToBottom}
        maintainVisibleContentPosition={{
          minIndexForVisible: 0,
          autoscrollToTopThreshold: 10,
        }}
      />
      {showScrollButton && (
        <IconButton
          icon="chevron-down"
          mode="contained-tonal"
          size={24}
          onPress={scrollToBottom}
          style={styles.scrollButton}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingVertical: 16,
  },
  generatingContainer: {
    marginTop: 8,
  },
  scrollButton: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    margin: 0,
  },
}); 
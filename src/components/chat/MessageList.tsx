import React from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { Text, useTheme } from 'react-native-paper';
import type { ChatMessage } from '@src/models/chat/types';

export interface MessageListProps {
  messages: ChatMessage[];
  onLoadMore?: () => Promise<void>;
  contentContainerStyle?: any;
}

export function MessageList({ messages, onLoadMore, contentContainerStyle }: MessageListProps) {
  const theme = useTheme();
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const handleRefresh = React.useCallback(async () => {
    if (!onLoadMore) return;
    setIsRefreshing(true);
    try {
      await onLoadMore();
    } finally {
      setIsRefreshing(false);
    }
  }, [onLoadMore]);

  if (!messages.length) {
    return (
      <View style={[styles.emptyContainer, contentContainerStyle]}>
        <Text>No messages yet</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={messages}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <View style={styles.messageContainer}>
          <Text>{item.content}</Text>
          <Text style={styles.timestamp}>
            {new Date(item.timestamp).toLocaleTimeString()}
          </Text>
        </View>
      )}
      contentContainerStyle={contentContainerStyle}
      refreshControl={
        onLoadMore ? (
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            colors={[theme.colors.primary]}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageContainer: {
    padding: 12,
    marginHorizontal: 8,
    marginVertical: 4,
    borderRadius: 8,
    backgroundColor: '#f5f5f5',
  },
  timestamp: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
}); 
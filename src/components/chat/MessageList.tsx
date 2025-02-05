import React from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Linking, Platform } from 'react-native';
import { Text, Surface, useTheme, TouchableRipple } from 'react-native-paper';
import Markdown from 'react-native-markdown-display';
import type { ChatMessage } from '@src/models/chat/types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';

export interface MessageListProps {
  messages: ChatMessage[];
  onLoadMore?: () => Promise<void>;
  contentContainerStyle?: any;
  isGenerating?: boolean;
  streamingText?: string;
  emptyMessage: string;
  loadingMessage: string;
}

export function MessageList({ 
  messages, 
  onLoadMore, 
  contentContainerStyle, 
  isGenerating = false,
  streamingText = '',
  emptyMessage,
  loadingMessage
}: MessageListProps) {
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

  const handleLinkPress = React.useCallback((url: string) => {
    Linking.canOpenURL(url).then(supported => {
      if (supported) {
        Linking.openURL(url);
      }
    }).catch(error => {
      console.error('Failed to open URL:', error);
    });
    return false; // Let markdown component handle the link
  }, []);

  const markdownStyles = React.useMemo(() => ({
    body: {
      color: theme.colors.onSurface,
    },
    code_inline: {
      backgroundColor: theme.colors.surfaceVariant,
      color: theme.colors.onSurfaceVariant,
      borderRadius: 4,
      paddingHorizontal: 4,
      paddingVertical: 2,
      fontFamily: Platform.select({
        ios: 'Menlo',
        android: 'monospace',
      }),
    },
    code_block: {
      backgroundColor: theme.colors.surfaceVariant,
      color: theme.colors.onSurfaceVariant,
      borderRadius: 8,
      padding: 8,
      marginVertical: 4,
      fontFamily: Platform.select({
        ios: 'Menlo',
        android: 'monospace',
      }),
    },
    link: {
      color: theme.colors.primary,
    },
  }), [theme.colors]);

  // Combine messages with streaming text if generating
  const displayMessages = React.useMemo(() => {
    if (!isGenerating || !streamingText) {
      return messages;
    }

    // Add streaming message
    return [...messages, {
      $type$: 'ChatMessage',
      text: streamingText,
      content: streamingText,
      timestamp: Date.now(),
      sender: 'assistant' as SHA256IdHash<Person>,
      authorIdHash: 'assistant' as SHA256IdHash<Person>,
      isMarkdown: true
    } as ChatMessage];
  }, [messages, isGenerating, streamingText]);

  return (
    <View style={styles.container}>
      <FlatList
        data={displayMessages}
        keyExtractor={(item) => `${item.sender}-${item.timestamp}`}
        ListEmptyComponent={
          <View style={styles.centerContainer}>
            <Text>{emptyMessage}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Surface
            style={[
              styles.messageContainer,
              item.sender === 'user' ? styles.userMessage : styles.aiMessage,
              {
                backgroundColor: item.sender === 'user' 
                  ? theme.colors.primaryContainer 
                  : theme.colors.surfaceVariant,
              }
            ]}
            elevation={1}
          >
            <Markdown
              style={markdownStyles}
              onLinkPress={handleLinkPress}
            >
              {item.content}
            </Markdown>
            <Text 
              variant="labelSmall" 
              style={[
                styles.timestamp,
                { color: theme.colors.onSurfaceVariant }
              ]}
            >
              {new Date(item.timestamp).toLocaleTimeString()}
            </Text>
          </Surface>
        )}
        contentContainerStyle={[styles.list, contentContainerStyle]}
        refreshControl={
          onLoadMore ? (
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[theme.colors.primary]}
            />
          ) : undefined
        }
        inverted
      />
      {isGenerating && !streamingText && (
        <View style={styles.generatingContainer}>
          <Text>{loadingMessage}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  messageContainer: {
    padding: 12,
    marginVertical: 4,
    borderRadius: 16,
    maxWidth: '85%',
  },
  userMessage: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  aiMessage: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 4,
  },
  timestamp: {
    alignSelf: 'flex-end',
    marginTop: 4,
    opacity: 0.7,
  },
  generatingContainer: {
    padding: 16,
    alignItems: 'center',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
}); 
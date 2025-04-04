import React, { forwardRef, useImperativeHandle } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Linking, Platform, Clipboard } from 'react-native';
import { Text, Surface, useTheme, TouchableRipple, Menu } from 'react-native-paper';
import Markdown from 'react-native-markdown-display';
import type { ChatMessageCard } from '@src/models/chat/types';

export interface MessageListMethods {
  scrollToBottom: (animated?: boolean) => void;
}

export interface MessageListProps {
  messages: ChatMessageCard[];
  onLoadMore?: () => Promise<void>;
  contentContainerStyle?: any;
  isGenerating?: boolean;
  emptyMessage: string;
  loadingMessage: string;
  onShowSignatures?: (messageHash: string) => void;
}

export const MessageList = forwardRef<MessageListMethods, MessageListProps>(({ 
  messages, 
  onLoadMore, 
  contentContainerStyle, 
  isGenerating = false,
  emptyMessage,
  loadingMessage,
  onShowSignatures
}, ref) => {
  const theme = useTheme();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [menuVisible, setMenuVisible] = React.useState<string | null>(null);
  const [menuPosition, setMenuPosition] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const flatListRef = React.useRef<FlatList>(null);

  // Expose scrollToBottom method to parent components
  useImperativeHandle(ref, () => ({
    scrollToBottom: (animated = true) => {
      if (flatListRef.current) {
        // Immediate attempt to scroll
        try {
          console.log('[MessageList] Executing scrollToBottom, animated:', animated);
          flatListRef.current.scrollToEnd({ animated });
        } catch (error) {
          console.error('[MessageList] Error scrolling to bottom:', error);
        }
      }
    }
  }));

  console.log('[MessageList] Component rendered with props:', { 
    messageCount: messages?.length,
    hasOnLoadMore: !!onLoadMore,
    isGenerating,
    emptyMessage,
    loadingMessage
  });

  // Use messages directly without reversing
  const messagesToDisplay = React.useMemo(() => {
    console.log('[MessageList] Processing messages, count:', messages?.length || 0);
    return [...(messages || [])];
  }, [messages]);

  // Scroll to bottom when messages change
  React.useEffect(() => {
    if (messagesToDisplay.length > 0 && flatListRef.current) {
      console.log('[MessageList] Messages updated, will scroll to bottom, count:', messagesToDisplay.length);
      
      // Use requestAnimationFrame to ensure the UI has updated
      requestAnimationFrame(() => {
        console.log('[MessageList] RAF - Executing scrollToEnd');
        try {
          flatListRef.current?.scrollToEnd({ animated: false });
        } catch (error) {
          console.error('[MessageList] Error in initial scroll attempt:', error);
        }
      });
    }
  }, [messagesToDisplay]);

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

  const handleLongPress = React.useCallback((messageHash: string, event: any) => {
    const { pageX, pageY } = event.nativeEvent;
    setMenuPosition({ x: pageX, y: pageY });
    setMenuVisible(messageHash);
  }, []);

  const handleShowSignatures = React.useCallback((messageHash: string) => {
    setMenuVisible(null);
    onShowSignatures?.(messageHash);
  }, [onShowSignatures]);

  const handleCopyText = React.useCallback((text: string) => {
    setMenuVisible(null);
    if (text) {
      Clipboard.setString(text);
    }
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

  return (
    <View style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={messagesToDisplay}
        keyExtractor={(item) => {
          // Just log hash to minimize debug spam
          console.log('[MessageList] keyExtractor for hash:', item.hash);
          // Use hash + timestamp to ensure uniqueness
          return `${item.hash}-${item.timestamp}`;
        }}
        
        // Add these optimizations for better performance
        removeClippedSubviews={false}
        maxToRenderPerBatch={15}
        windowSize={15}
        initialNumToRender={50}
        
        // Add onContentSizeChange to trigger scroll to bottom when content size changes
        onContentSizeChange={() => {
          console.log('[MessageList] Content size changed, scrolling to bottom');
          if (messagesToDisplay.length > 0) {
            try {
              flatListRef.current?.scrollToEnd({ animated: false });
            } catch (error) {
              console.error('[MessageList] Error scrolling on content size change:', error);
            }
          }
        }}
        ListEmptyComponent={
          <View style={styles.centerContainer}>
            <Text style={{ color: theme.colors.onSurface }}>
              {emptyMessage} (Messages: {messages?.length || 0})
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          console.log('[MessageList] Rendering message item:', { 
            index, 
            hash: item.hash, 
            text: item.messageRef?.text,
            isUser: !!item.isUser,
            isAI: !!item.isAI,
            isSystem: !!item.isSystem,
            sender: item.messageRef?.sender?.toString().substring(0, 10) + '...'
          });
          return (
            <React.Fragment key={item.hash}>
              <TouchableRipple
                onLongPress={(e) => handleLongPress(item.hash, e)}
                style={[
                  styles.messageContainer,
                  item.isUser ? styles.userMessage : item.isAI ? styles.aiMessage : styles.systemMessage,
                ]}
              >
                <Surface
                  style={[
                    styles.messageSurface,
                    {
                      backgroundColor: item.isUser 
                        ? theme.colors.primaryContainer 
                        : item.isAI
                          ? theme.colors.secondaryContainer
                          : theme.colors.surfaceVariant,
                    }
                  ]}
                  elevation={1}
                >
                  <View style={item.isSystem ? styles.systemMessageContent : null}>
                    {item.messageRef?.isMarkdown ? (
                      <Markdown
                        style={markdownStyles}
                        onLinkPress={handleLinkPress}
                      >
                        {item.messageRef?.text || ''}
                      </Markdown>
                    ) : (
                      <Text style={[
                        styles.messageText,
                        item.isSystem && styles.systemMessageText,
                        { 
                          color: item.isUser 
                            ? theme.colors.onPrimaryContainer 
                            : item.isAI
                              ? theme.colors.onSecondaryContainer
                              : theme.colors.onSurfaceVariant 
                        }
                      ]}>
                        {item.messageRef?.text || ''}
                      </Text>
                    )}
                    <Text 
                      variant="labelSmall" 
                      style={[
                        styles.timestamp,
                        { 
                          color: item.isUser 
                            ? theme.colors.onPrimaryContainer 
                            : item.isAI
                              ? theme.colors.onSecondaryContainer
                              : theme.colors.onSurfaceVariant 
                        }
                      ]}
                    >
                      {new Date(item.creationTime?.getTime() || Date.now()).toLocaleTimeString()}
                    </Text>
                  </View>
                </Surface>
              </TouchableRipple>
              <Menu
                visible={menuVisible === item.hash}
                onDismiss={() => setMenuVisible(null)}
                anchor={menuPosition}
              >
                <Menu.Item
                  onPress={() => handleCopyText(item.messageRef?.text || '')}
                  title="Copy"
                  leadingIcon="content-copy"
                />
                <Menu.Item
                  onPress={() => handleShowSignatures(item.hash)}
                  title="View Signatures"
                  leadingIcon="certificate"
                />
              </Menu>
            </React.Fragment>
          );
        }}
        contentContainerStyle={[
          styles.list,
          contentContainerStyle,
        ]}
        refreshControl={
          onLoadMore ? (
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              colors={[theme.colors.primary]}
              tintColor={theme.colors.onSurface}
            />
          ) : undefined
        }
        style={{ flex: 1 }}
      />
      {isGenerating && (
        <View style={styles.generatingContainer}>
          <Text style={{ color: theme.colors.onSurface }}>{loadingMessage}</Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  messageContainer: {
    marginVertical: 4,
  },
  messageSurface: {
    padding: 12,
    borderRadius: 12,
    maxWidth: '90%',
  },
  userMessage: {
    alignSelf: 'flex-end',
  },
  aiMessage: {
    alignSelf: 'flex-start',
  },
  systemMessage: {
    alignSelf: 'center',
    maxWidth: '95%',
    opacity: 0.8,
    width: 'auto',
    minWidth: '60%',
  },
  systemMessageContent: {
    alignItems: 'center',
    width: '100%',
  },
  systemMessageText: {
    textAlign: 'center',
    fontStyle: 'italic',
    fontSize: 14,
  },
  timestamp: {
    alignSelf: 'flex-end',
    marginTop: 4,
    fontSize: 10,
  },
  messageText: {
    fontSize: 16,
  },
  generatingContainer: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
}); 
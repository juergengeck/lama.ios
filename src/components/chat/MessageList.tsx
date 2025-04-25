import React, { forwardRef, useImperativeHandle, useEffect, memo, useState, useRef, useCallback } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Linking, Platform, Clipboard, Modal, ScrollView, Dimensions, Animated } from 'react-native';
import { Text, Surface, useTheme, TouchableRipple, Menu, Button, IconButton } from 'react-native-paper';
import Markdown from 'react-native-markdown-display';
import type { ChatMessageCard } from '@src/models/chat/types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ThinkingView } from './ThinkingView';
import { ChatMessageItem } from './ChatMessageItem';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import type { Person } from '@refinio/one.core/lib/recipes.js';

export interface MessageListMethods {
  /**
   * Scroll to the bottom of the message list
   * @param animated Whether to animate the scroll
   */
  scrollToBottom: (animated?: boolean) => void;
  
  /**
   * Scroll to bottom with specific offset for the input container
   * @param inputTopPosition The top Y position of the input container
   * @param margin Additional margin to add between the last message and input
   * @param keyboardVisible Whether the keyboard is currently visible
   */
  scrollToBottomWithOffset: (inputTopPosition: number, margin: number, keyboardVisible: boolean) => void;
}

export interface MessageListProps {
  messages: ChatMessageCard[];
  myPersonId?: SHA256IdHash<Person>;
  onLoadMore?: () => Promise<void>;
  contentContainerStyle?: any;
  isGenerating?: boolean;
  emptyMessage: string;
  loadingMessage: string;
  onShowSignatures?: (messageHash: string) => void;
  onScrollPositionChange?: (isAtBottom: boolean) => void;
}

export const MessageList = forwardRef<MessageListMethods, MessageListProps>(({ 
  messages, 
  myPersonId,
  onLoadMore, 
  contentContainerStyle, 
  isGenerating = false,
  emptyMessage,
  loadingMessage,
  onShowSignatures,
  onScrollPositionChange
}, ref) => {
  const theme = useTheme();
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [menuVisible, setMenuVisible] = React.useState<string | null>(null);
  const [menuPosition, setMenuPosition] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const flatListRef = React.useRef<FlatList>(null);
  const lastScrollHeight = React.useRef<number>(0);
  const [isAtBottom, setIsAtBottom] = useState(true);
  
  // Animation values for typing indicator dots
  const dot1Opacity = useRef(new Animated.Value(0.4)).current;
  const dot2Opacity = useRef(new Animated.Value(0.6)).current;
  const dot3Opacity = useRef(new Animated.Value(0.8)).current;
  
  const dot1Scale = useRef(new Animated.Value(0.9)).current;
  const dot2Scale = useRef(new Animated.Value(0.9)).current;
  const dot3Scale = useRef(new Animated.Value(0.9)).current;
  
  // Start animations when component mounts
  useEffect(() => {
    if (isGenerating) {
      // Function to animate one dot
      const animateDot = (opacity: Animated.Value, scale: Animated.Value) => {
        // Reset values
        opacity.setValue(0.4);
        scale.setValue(0.9);
        
        Animated.sequence([
          // Animate to full opacity and scale
          Animated.parallel([
            Animated.timing(opacity, {
              toValue: 1,
              duration: 400,
              useNativeDriver: true,
            }),
            Animated.timing(scale, {
              toValue: 1.2,
              duration: 400,
              useNativeDriver: true,
            }),
          ]),
          // Animate back to original values
          Animated.parallel([
            Animated.timing(opacity, {
              toValue: 0.4,
              duration: 400,
              useNativeDriver: true,
            }),
            Animated.timing(scale, {
              toValue: 0.9,
              duration: 400,
              useNativeDriver: true,
            }),
          ]),
        ]).start();
      };
      
      // Animate dots with sequenced delays
      const animationLoop = () => {
        Animated.stagger(200, [
          Animated.loop(
            Animated.sequence([
              Animated.parallel([
                Animated.timing(dot1Opacity, {
                  toValue: 1,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot1Scale, {
                  toValue: 1.2,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
              Animated.parallel([
                Animated.timing(dot1Opacity, {
                  toValue: 0.4,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot1Scale, {
                  toValue: 0.9,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
            ]),
            { iterations: -1 }
          ),
          Animated.loop(
            Animated.sequence([
              Animated.parallel([
                Animated.timing(dot2Opacity, {
                  toValue: 1,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot2Scale, {
                  toValue: 1.2,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
              Animated.parallel([
                Animated.timing(dot2Opacity, {
                  toValue: 0.4,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot2Scale, {
                  toValue: 0.9,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
            ]),
            { iterations: -1 }
          ),
          Animated.loop(
            Animated.sequence([
              Animated.parallel([
                Animated.timing(dot3Opacity, {
                  toValue: 1,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot3Scale, {
                  toValue: 1.2,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
              Animated.parallel([
                Animated.timing(dot3Opacity, {
                  toValue: 0.4,
                  duration: 400,
                  useNativeDriver: true,
                }),
                Animated.timing(dot3Scale, {
                  toValue: 0.9,
                  duration: 400,
                  useNativeDriver: true,
                }),
              ]),
            ]),
            { iterations: -1 }
          ),
        ]).start();
      };
      
      animationLoop();
    }
  }, [isGenerating, dot1Opacity, dot1Scale, dot2Opacity, dot2Scale, dot3Opacity, dot3Scale]);

  // Log message count without deduplication
  React.useEffect(() => {
    console.log(`[MessageList] Rendering ${messages?.length || 0} messages directly (no deduplication)`);
    
    // Add more verbose logging for debugging message display issues
    if (messages && messages.length > 0) {
      messages.forEach((msg, i) => {
        if (i < 5) { // Log details for the first 5 messages
          const text = msg.messageRef?.text || "";
          const preview = text.length > 30 ? text.substring(0, 27) + "..." : text;
          console.log(`[MessageList] Message #${i}: hash=${msg.hash.toString().substring(0, 10)}, isUser=${!!msg.isUser}, isAI=${!!msg.isAI}, isSystem=${!!msg.isSystem}, text="${preview}"`);
        }
      });
    }
  }, [messages]);

  // Clear documentation of what this component does
  console.log('[MessageList] Render with messages length:', messages?.length || 0);

  // Implement scrolling methods that can be called by the parent component
  useImperativeHandle(ref, () => ({
    // With inverted list, scrollToBottom actually goes to the top of the list
    scrollToBottom: (animated = true) => {
      if (flatListRef.current && messages.length > 0) {
        console.log('[MessageList] Executing scrollToBottom (which scrolls to top for inverted list)');
        try {
          // For inverted lists, scrollToOffset(0) is like scrolling to bottom
          flatListRef.current.scrollToOffset({ offset: 0, animated });
        } catch (error) {
          console.warn('[MessageList] Error in scrollToBottom:', error);
        }
      }
    },
    // Legacy method maintained for compatibility
    scrollToBottomWithOffset: (inputTopPosition, margin, keyboardVisible) => {
      if (!flatListRef.current || messages.length === 0) return;
      console.log('[MessageList] Executing scrollToBottomWithOffset');
      try {
        // For inverted lists, scrollToOffset(0) is like scrolling to bottom
        flatListRef.current.scrollToOffset({ offset: 0, animated: true });
      } catch (error) {
        console.warn('[MessageList] Error in scrollToBottomWithOffset:', error);
      }
    }
  }));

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

  // Strictly enforce message uniqueness through reliable key extraction
  const keyExtractor = React.useCallback((item: ChatMessageCard) => {
    return `message-${item.hash.toString()}`;
  }, []);

  // Use memoized render item function with our new optimized component
  const renderItem = React.useCallback(({ item, index }: { item: ChatMessageCard, index: number }) => {
    // Check if this is an error message
    if (item.isError) {
      return (
        <Surface 
          style={[
            styles.messageItem, 
            styles.errorMessage,
            { backgroundColor: theme.colors.errorContainer }
          ]}
          elevation={1}
        >
          <Text style={{ color: theme.colors.onErrorContainer, fontWeight: 'bold' }}>
            {item.messageRef?.text || 'An error occurred'}
          </Text>
        </Surface>
      );
    }
    
    // Regular message rendering
    return (
      <ChatMessageItem
        item={item}
        myPersonId={myPersonId}
        index={index}
        onLongPress={handleLongPress}
        onLinkPress={handleLinkPress}
        menuVisible={menuVisible}
        handleShowSignatures={handleShowSignatures}
        handleCopyText={handleCopyText}
        markdownStyles={markdownStyles}
        setMenuVisible={setMenuVisible}
        menuPosition={menuPosition}
      />
    );
  }, [
    handleLongPress, 
    handleLinkPress, 
    menuVisible, 
    handleShowSignatures, 
    handleCopyText, 
    markdownStyles,
    setMenuVisible,
    menuPosition,
    myPersonId,
    theme.colors
  ]);

  // Handle scroll events to detect if we're at the bottom
  const handleScroll = useCallback((event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    
    // For inverted lists:
    // - When at the most recent messages (visually bottom), contentOffset.y is near 0
    // - When scrolled up to older messages, contentOffset.y becomes increasingly negative
    const isScrolledToBottom = contentOffset.y > -10; // Small threshold for "at bottom" detection
    
    // Only update if the value changed to avoid unnecessary renders
    if (isScrolledToBottom !== isAtBottom) {
      setIsAtBottom(isScrolledToBottom);
      
      // Notify parent if callback is provided
      if (onScrollPositionChange) {
        onScrollPositionChange(isScrolledToBottom);
      }
    }
  }, [isAtBottom, onScrollPositionChange]);

  // Handle scroll errors that can happen with scrollToIndex when layout isn't ready
  const handleScrollToIndexFailed = (info: { index: number; highestMeasuredFrameIndex: number; averageItemLength: number; }) => {
    console.warn('[MessageList] Failed to scroll to index', info);
    // Wait a bit and try again with the offset approach as fallback
    setTimeout(() => {
      if (flatListRef.current) {
        flatListRef.current.scrollToEnd({ animated: true });
      }
    }, 100);
  };

  // Estimate item heights for better scrolling
  const getItemLayout = useCallback((data: any, index: number) => {
    const estimatedHeight = 80; // Average height estimation for messages
    return {
      length: estimatedHeight,
      offset: estimatedHeight * index,
      index,
    };
  }, []);

  // Add an effect to scroll to the start (which is the bottom for inverted lists) when messages load
  useEffect(() => {
    if (messages.length > 0 && flatListRef.current) {
      console.log('[MessageList] Initial messages loaded, scrolling to start/bottom');
      // Short delay to ensure the list has rendered
      setTimeout(() => {
        if (flatListRef.current) {
          // For inverted lists, scrollToOffset(0) scrolls to the most recent messages
          flatListRef.current.scrollToOffset({ offset: 0, animated: false });
          // Make sure we update the bottom state
          setIsAtBottom(true);
          // Notify parent about being at bottom
          if (onScrollPositionChange) {
            onScrollPositionChange(true);
          }
        }
      }, 100); // Short delay for initial render
    }
  }, [messages.length, onScrollPositionChange]);

  // Component instance ID for tracking (stable across renders)
  const instanceId = useRef(`messagelist-${Math.random().toString(36).substring(2, 10)}`);
  
  // Log creation only once on mount
  useEffect(() => {
    console.log(`[MessageList] Component instance ${instanceId.current} mounted`);
    return () => {
      console.log(`[MessageList] Component instance ${instanceId.current} unmounted`);
    };
  }, []);

  return (
    <View style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        inverted={false}
        
        onScroll={handleScroll}
        scrollEventThrottle={100} // More frequent updates for better detection
        
        removeClippedSubviews={false}
        maxToRenderPerBatch={10}
        windowSize={10}
        initialNumToRender={20}
        onScrollToIndexFailed={handleScrollToIndexFailed}
        getItemLayout={getItemLayout}
        
        // Performance optimizations for large chat history
        updateCellsBatchingPeriod={50}
        
        // Add key to force re-render when messages change
        key={`messages-${messages.length}`}
        
        onLayout={() => {
          // When layout happens, attempt scroll to bottom
          if (isAtBottom && flatListRef.current) {
            flatListRef.current.scrollToOffset({ offset: 0, animated: false });
          }
          console.log('[MessageList] Layout changed');
        }}
        
        onContentSizeChange={(width, height) => {
          // Track content size changes and notify parent, but don't auto-scroll
          if (height !== lastScrollHeight.current) {
            console.log('[MessageList] Content size changed:', height);
            lastScrollHeight.current = height;
            
            // If we're already at the bottom, stay at the bottom when content changes
            if (isAtBottom && flatListRef.current) {
              console.log('[MessageList] Already at bottom, scrolling to new content');
              flatListRef.current.scrollToOffset({ offset: 0, animated: false });
            }
            
            // Notify parent about content size changes
            if (onScrollPositionChange) {
              onScrollPositionChange(isAtBottom);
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
        contentContainerStyle={[
          styles.list,
          contentContainerStyle,
          { justifyContent: 'flex-end' }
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
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    flexGrow: 1,
    padding: 10,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  typingIndicator: {
    marginTop: 8,
    marginBottom: 8,
    marginLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  typingDots: {
    flexDirection: 'row',
    marginRight: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#666',
    marginHorizontal: 2,
  },
  typingText: {
    fontSize: 14,
    opacity: 0.7,
  },
  messageItem: {
    padding: 12,
    borderRadius: 8,
    marginVertical: 4,
    maxWidth: '90%',
  },
  errorMessage: {
    backgroundColor: '#ffdddd',
    alignSelf: 'center',
    margin: 8,
    width: '90%',
    borderWidth: 1,
    borderColor: '#ff0000',
  },
}); 
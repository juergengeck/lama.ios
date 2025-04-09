import React, { memo, useState, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, Modal, Platform } from 'react-native';
import { Text, Menu, useTheme, IconButton, TouchableRipple, Chip, Badge, Surface } from 'react-native-paper';
import Markdown from 'react-native-markdown-display';
import { ThinkingView } from './ThinkingView';
import type { ChatMessageCard } from '@src/models/chat/types';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface MessageItemProps {
  item: ChatMessageCard;
  index: number;
  onLongPress: (messageHash: string, event: any) => void;
  onLinkPress: (url: string) => boolean;
  menuVisible: string | null;
  handleShowSignatures: (messageHash: string) => void;
  handleCopyText: (text: string) => void;
  markdownStyles: any;
  setMenuVisible: (hash: string | null) => void;
  menuPosition: { x: number; y: number };
  previousMessage?: ChatMessageCard;
}

/**
 * A separate component for rendering chat message items with fixed height constraints
 * to help with measurement and scrolling.
 */
export const ChatMessageItem = memo(({ 
  item, 
  index, 
  onLongPress, 
  onLinkPress, 
  menuVisible, 
  handleShowSignatures,
  handleCopyText,
  markdownStyles,
  setMenuVisible,
  menuPosition,
  previousMessage
}: MessageItemProps) => {
  const [showThinking, setShowThinking] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showHashInfo, setShowHashInfo] = useState(false);
  const messageRef = useRef<View>(null);
  const theme = useTheme();
  
  // Only log the first few items for debugging
  if (index < 3) {
    console.log(`[MessageItem] Rendering item #${index}: hash=${item.hash.toString().substring(0, 10)}...`);
  }
  
  // Check if this message has attachments
  const hasAttachments = item.messageRef?.attachments && item.messageRef.attachments.length > 0;
  
  // Only show thinking button for AI messages with attachments
  const showThinkingButton = item.isAI && hasAttachments;
  
  // For AI messages, truncate the text when collapsed
  const shouldTruncate = item.isAI && !isExpanded;
  
  // Get text content for display, possibly truncated
  const getDisplayText = () => {
    if (!shouldTruncate || !item.messageRef?.text) {
      return item.messageRef?.text || '';
    }
    
    // Get a concise version (first paragraph or first 150 chars)
    const text = item.messageRef.text;
    const firstParagraphMatch = text.match(/^(.+?)(\n\n|$)/);
    if (firstParagraphMatch) {
      const firstParagraph = firstParagraphMatch[1].trim();
      // If the first paragraph is under 200 chars, just show it
      if (firstParagraph.length < 200) {
        return firstParagraph;
      }
    }
    
    // Otherwise truncate to first 150 chars with ellipsis
    return text.substring(0, 150).trim() + '...';
  };
  
  // Improve the getMessageWidth function to better handle short messages
  const getMessageWidth = () => {
    const text = item.messageRef?.text || '';
    const isShortMessage = text.length < 60;
    const isMediumMessage = text.length >= 60 && text.length < 120;
    
    if (isShortMessage) {
      // For very short messages, use a percentage of the container width
      return '40%'; // Much narrower for short messages
    } else if (isMediumMessage) {
      return '60%'; // Medium width for medium length messages
    } else {
      return '80%'; // Full width for longer messages
    }
  };
  
  // Get message style based on type
  const getMessageStyle = () => {
    if (item.isUser) {
      return {
        backgroundColor: theme.colors.primaryContainer,
        borderColor: theme.colors.primary,
      };
    } else if (item.isAI) {
      return {
        backgroundColor: theme.colors.secondaryContainer,
        borderColor: theme.colors.secondary,
      };
    } else if (item.isSystem) {
      return {
        backgroundColor: theme.colors.surfaceVariant,
        borderColor: theme.colors.outline,
        borderStyle: 'dashed' as 'dashed',
      };
    } else {
      // Other participant messages
      return {
        backgroundColor: theme.colors.tertiaryContainer,
        borderColor: theme.colors.tertiary,
      };
    }
  };
  
  // Handler for long press to show context menu at the right place
  const handleMessageLongPress = (e: any) => {
    // Measure component position relative to screen for accurate menu placement
    if (messageRef.current) {
      messageRef.current.measure((x, y, width, height, pageX, pageY) => {
        // Get press coordinates from the event
        const { locationX, locationY } = e.nativeEvent;
        
        // Calculate absolute position on screen
        const menuX = pageX + locationX;
        const menuY = pageY + locationY;
        
        console.log(`[MessageItem] Menu position: ${menuX}, ${menuY}`);
        
        // Call parent's onLongPress with the item hash and calculated position
        onLongPress(item.hash, { nativeEvent: { pageX: menuX, pageY: menuY } });
      });
    } else {
      // Fallback to original behavior if ref is not available
      onLongPress(item.hash, e);
    }
  };
  
  // Shortened hash for display
  const shortHash = item.hash.toString().substring(0, 8);
  
  // Check if this message is linked to the previous one
  const isLinkedToPrevious = previousMessage && previousMessage.hash;
  
  return (
    <React.Fragment>
      {/* Message chain connection indicator */}
      {isLinkedToPrevious && (
        <View style={[styles.chainLink, { borderColor: theme.colors.outline }]}>
          <View style={[styles.chainDot, { backgroundColor: theme.colors.outline }]} />
        </View>
      )}
      
      <View style={[
        styles.messageContainer,
        item.isUser ? styles.userMessage : item.isAI ? styles.aiMessage : styles.systemMessage,
      ]}>
        <Surface 
          elevation={1}
          style={[
            styles.messageSurface,
            getMessageStyle(),
            {
              width: getMessageWidth(),
              maxWidth: getMessageWidth(),
              minHeight: 40,
              borderLeftWidth: 3,
            }
          ]}
        >
          {/* Message type indicator */}
          <View style={styles.messageTypeContainer}>
            <Chip 
              mode="flat" 
              compact
              style={[
                styles.messageTypeChip,
                { 
                  backgroundColor: item.isUser 
                    ? theme.colors.primary 
                    : item.isAI 
                      ? theme.colors.secondary 
                      : item.isSystem 
                        ? theme.colors.outline
                        : theme.colors.tertiary
                }
              ]}
            >
              <Text style={{ color: theme.colors.background, fontSize: 10 }}>
                {item.isUser ? 'USER' : item.isAI ? 'AI' : item.isSystem ? 'SYS' : 'OTHER'}
              </Text>
            </Chip>
            
            {/* Hash badge - clickable to show more info */}
            <TouchableOpacity onPress={() => setShowHashInfo(!showHashInfo)}>
              <Badge style={styles.hashBadge} size={16}>
                #
              </Badge>
            </TouchableOpacity>
          </View>
          
          {/* Hash info panel (shown when hash badge is clicked) */}
          {showHashInfo && (
            <View style={styles.hashInfoContainer}>
              <Text style={[styles.hashInfoText, { color: theme.colors.onSurface }]}>
                Hash: {shortHash}...
              </Text>
              <TouchableOpacity onPress={() => handleShowSignatures(item.hash)}>
                <MaterialCommunityIcons 
                  name="certificate" 
                  size={14} 
                  color={theme.colors.primary} 
                  style={{ marginLeft: 4 }}
                />
              </TouchableOpacity>
            </View>
          )}

          <TouchableRipple onLongPress={handleMessageLongPress} style={{ width: '100%' }}>
            <View style={{ width: '100%' }} ref={messageRef}>
              <View style={item.isSystem ? styles.systemMessageContent : null}>
                {item.messageRef?.text && (
                  <Markdown
                    style={markdownStyles}
                    onLinkPress={onLinkPress}
                  >
                    {shouldTruncate ? getDisplayText() : item.messageRef?.text || ''}
                  </Markdown>
                )}
                
                {/* Message footer with icons and timestamp */}
                <View style={styles.messageFooter}>
                  {/* Action buttons */}
                  <View style={styles.actionButtons}>
                    {/* Show expand/collapse chevron for AI messages */}
                    {item.isAI && item.messageRef?.text && item.messageRef.text.length > 150 && (
                      <IconButton
                        icon={isExpanded ? "chevron-up" : "chevron-down"}
                        size={16}
                        onPress={() => setIsExpanded(!isExpanded)}
                        iconColor={item.isAI ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant}
                      />
                    )}
                    
                    {/* Show thinking button for AI messages with attachments */}
                    {showThinkingButton && (
                      <IconButton
                        icon="thought-bubble"
                        size={16}
                        onPress={() => setShowThinking(true)}
                        iconColor={item.isAI ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant}
                      />
                    )}
                  </View>
                  
                  {/* Timestamp */}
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
              </View>
            </View>
          </TouchableRipple>
        </Surface>
      </View>
      
      {/* Context menu */}
      <Menu
        visible={menuVisible === item.hash}
        onDismiss={() => setMenuVisible(null)}
        anchor={menuPosition}
        contentStyle={styles.menuContent}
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
        {showThinkingButton && (
          <Menu.Item
            onPress={() => {
              setMenuVisible(null);
              setShowThinking(true);
            }}
            title="View Thinking"
            leadingIcon="thought-bubble"
          />
        )}
        {item.isAI && item.messageRef?.text && item.messageRef.text.length > 150 && (
          <Menu.Item
            onPress={() => {
              setMenuVisible(null);
              setIsExpanded(!isExpanded);
            }}
            title={isExpanded ? "Collapse" : "Expand"}
            leadingIcon={isExpanded ? "chevron-up" : "chevron-down"}
          />
        )}
      </Menu>
      
      {/* Thinking view modal */}
      {showThinkingButton && item.messageRef && (
        <Modal
          visible={showThinking}
          onRequestClose={() => setShowThinking(false)}
          animationType="slide"
          transparent
        >
          <View style={styles.modalContainer}>
            <ThinkingView 
              attachments={item.messageRef.attachments || []} 
              onClose={() => setShowThinking(false)} 
            />
          </View>
        </Modal>
      )}
    </React.Fragment>
  );
}, (prevProps, nextProps) => {
  // Custom equality check to prevent unnecessary re-renders
  // Only re-render if menu visibility changes for this item or if the item itself changes
  return (
    prevProps.item.hash.toString() === nextProps.item.hash.toString() &&
    prevProps.menuVisible === nextProps.menuVisible
  );
});

const styles = StyleSheet.create({
  messageContainer: {
    marginVertical: 3, // Reduced vertical margin between messages
    flexDirection: 'row',
  },
  userMessage: {
    justifyContent: 'flex-end',
    alignSelf: 'flex-end',
  },
  aiMessage: {
    justifyContent: 'flex-start',
    alignSelf: 'flex-start',
  },
  systemMessage: {
    justifyContent: 'center',
    alignSelf: 'center',
  },
  messageText: {
    fontSize: 16,
  },
  systemMessageContent: {
    alignItems: 'center',
  },
  systemMessageText: {
    fontStyle: 'italic',
    textAlign: 'center',
  },
  timestamp: {
    textAlign: 'right',
    marginTop: 2, // Reduced top margin
    fontSize: 12,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginTop: 2, // Reduced top margin
  },
  messageFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 3, // Reduced top margin
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    paddingHorizontal: 16,
  },
  menuContent: {
    width: 200,
  },
  messageTypeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  messageTypeChip: {
    marginRight: 4,
  },
  hashBadge: {
    marginLeft: 4,
  },
  hashInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  hashInfoText: {
    marginRight: 4,
  },
  chainLink: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 20,
    borderWidth: 1,
  },
  chainDot: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'transparent',
  },
  messageSurface: {
    flexDirection: 'row',
    alignItems: 'center',
  },
}); 
import React, { memo, useState, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, Modal, Platform } from 'react-native';
import { Text, Menu, useTheme, IconButton, TouchableRipple, Chip, Badge, Surface } from 'react-native-paper';
import Markdown from 'react-native-markdown-display';
import { ThinkingView } from './ThinkingView';
import type { ChatMessageCard } from '@src/models/chat/types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface MessageItemProps {
  item: ChatMessageCard;
  myPersonId?: SHA256IdHash<Person>;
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
  myPersonId,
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
  
  // Define styles inside the component to access theme
  const styles = StyleSheet.create({
    messageContainer: {
      marginVertical: 3, 
      flexDirection: 'row',
      width: '100%', 
      paddingHorizontal: 8, 
    },
    userMessage: {
      justifyContent: 'flex-end',
    },
    aiMessage: {
      justifyContent: 'flex-start',
    },
    systemMessage: {
      justifyContent: 'center',
      alignSelf: 'center', 
      width: '100%',
    },
    messageBubble: {
      borderRadius: 12,
      overflow: 'hidden',
      flexDirection: 'column',
      paddingVertical: 4,
      paddingHorizontal: 0,
      marginVertical: 2,
    },
    messageContentContainer: {
      paddingHorizontal: 8,
      paddingBottom: 4,
      paddingTop: 4,
    },
    systemMessageContent: { 
      alignItems: 'center', 
      paddingVertical: 4,
    },
    systemMessageText: { 
      fontStyle: 'italic',
      textAlign: 'center',
      color: theme.colors.onSurfaceVariant,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingTop: 4,
      paddingBottom: 2,
      minHeight: 20, 
    },
    messageTypeChip: {
      marginRight: 4,
      height: 18,
    },
    hashBadge: {
      marginLeft: 'auto', 
      height: 18,
    },
    hashInfoContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 4,
    },
    hashInfoText: {
      marginRight: 4,
    },
    timestamp: {
      textAlign: 'right',
      marginTop: 1,
      fontSize: 11,
    },
    actionButtons: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      marginTop: 2, 
    },
    messageFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 2, 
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
  });
  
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
    
    // For all messages, use a larger width to prevent excessive line wrapping
    // Very short messages should be at least 150px wide
    if (text.length < 20) {
      return '45%'; // Very short messages
    } else if (text.length < 60) {
      return '60%'; // Short messages
    } else if (text.length < 120) {
      return '70%'; // Medium messages
    } else {
      return '80%'; // Long messages
    }
  };
  
  // Get message style based on type
  const getMessageStyle = (isSystem: boolean, isUserButNotMe: boolean, isAI: boolean) => {
    if (isUserButNotMe) {
      return {
        backgroundColor: theme.colors.primaryContainer,
        borderColor: theme.colors.primary,
      };
    } else if (isAI) {
      return {
        backgroundColor: theme.colors.secondaryContainer,
        borderColor: theme.colors.secondary,
      };
    } else if (isSystem) {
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
  
  // ---- Define message type flags ----
  const isSystem = item.isSystem === true;
  const isCurrentUser = !!myPersonId && item.messageRef?.sender?.toString() === myPersonId.toString();
  const isUserButNotMe = item.isUser === true && !isCurrentUser;
  const isAI = item.isAI === true;
  const isOther = !isSystem && !isCurrentUser && !isUserButNotMe && !isAI; // Simplified catch-all
  
  // Determine alignment based on sender type
  const alignmentStyle = isCurrentUser 
    ? styles.userMessage 
    : isAI 
      ? styles.aiMessage 
      : isSystem 
        ? styles.systemMessage 
        : styles.aiMessage; // Default to left for other users/types

  // Determine bubble background/border style
  const bubbleStyle = isCurrentUser
    ? { backgroundColor: theme.colors.primaryContainer, borderColor: theme.colors.primary }
    : isAI
      ? { backgroundColor: theme.colors.secondaryContainer, borderColor: theme.colors.secondary }
      : isSystem
        ? { backgroundColor: theme.colors.surfaceVariant, borderColor: theme.colors.outline, borderStyle: 'dashed' as 'dashed' }
        : { backgroundColor: theme.colors.tertiaryContainer, borderColor: theme.colors.tertiary }; // Other participants

  // Determine header chip label and background
  const headerChipLabel = isCurrentUser ? 'You' : isAI ? 'AI' : isSystem ? 'SYS' : isUserButNotMe ? 'USER' : 'OTHER';
  const headerChipBackground = isCurrentUser ? theme.colors.primary : isAI ? theme.colors.secondary : isSystem ? theme.colors.outline : theme.colors.tertiary;

  return (
    <React.Fragment>
      {/* Message chain connection indicator */}
      {isLinkedToPrevious && (
        <View style={[styles.chainLink, { borderColor: theme.colors.outline }]}>
          <View style={[styles.chainDot, { backgroundColor: theme.colors.outline }]} />
        </View>
      )}
      
      {/* Outer container controls alignment based on ACTUAL message type */}
      <View style={[
        styles.messageContainer, 
        alignmentStyle // Apply calculated alignment
      ]}>
        {/* Message bubble contains the content */}
        <View style={[
          styles.messageBubble, 
          bubbleStyle, // Apply calculated bubble style
          { 
            width: getMessageWidth(), 
            maxWidth: getMessageWidth(),
          }
        ]}>
          {/* Conditional Header Row - Show for non-system messages or if hash info is expanded */}
          {(!isSystem || showHashInfo) && (
            <View style={styles.headerRow}>
              {/* Show type chip for all non-system messages */}
              {!isSystem && (
                <Chip 
                  mode="flat" 
                  compact
                  style={[
                    styles.messageTypeChip,
                    { backgroundColor: headerChipBackground }
                  ]}
                >
                  <Text style={{ color: theme.colors.background, fontSize: 10 }}>
                    {headerChipLabel}
                  </Text>
                </Chip>
              )}
              
              {/* Hash badge - Show for non-system messages */}
              {!isSystem && (
                <TouchableOpacity onPress={() => setShowHashInfo(!showHashInfo)} style={styles.hashBadge}>
                  <Badge size={16}>
                    #
                  </Badge>
                </TouchableOpacity>
              )}
            </View>
          )}
          
          {/* Hash info panel (conditionally shown) */}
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
          
          {/* Message content */}
          <TouchableRipple onLongPress={handleMessageLongPress}>
            <View 
              style={[
                styles.messageContentContainer, 
                isSystem ? styles.systemMessageContent : null,
                // Adjust top padding based on whether header is potentially shown
                { paddingTop: (!isSystem || showHashInfo) ? 2 : 8 }
              ]}
              ref={messageRef}
            >
              {item.messageRef?.text && (
                <Markdown
                  style={isSystem ? { ...markdownStyles, body: styles.systemMessageText } : markdownStyles}
                  onLinkPress={onLinkPress}
                >
                  {shouldTruncate ? getDisplayText() : item.messageRef?.text || ''}
                </Markdown>
              )}
              
              {/* Message footer - Hide for system messages */}              
              {!isSystem && (
                <View style={styles.messageFooter}>
                  {/* Action buttons */}
                  <View style={styles.actionButtons}>
                    {/* Expand/collapse button */}
                    {item.isAI && item.messageRef?.text && item.messageRef.text.length > 150 && (
                      <IconButton
                        icon={isExpanded ? "chevron-up" : "chevron-down"}
                        size={16}
                        onPress={() => setIsExpanded(!isExpanded)}
                        iconColor={item.isAI ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant}
                      />
                    )}
                    
                    {/* Thinking button */}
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
                        color: isCurrentUser 
                          ? theme.colors.onPrimaryContainer 
                          : isAI
                            ? theme.colors.onSecondaryContainer
                            : theme.colors.onSurfaceVariant // Color for OTHER/USER_BUT_NOT_ME
                      }
                    ]}
                  >
                    {new Date(item.creationTime?.getTime() || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
              )}
            </View>
          </TouchableRipple>
        </View>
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
  // Update memo check to include myPersonId if it changes
  return (
    prevProps.item.hash.toString() === nextProps.item.hash.toString() &&
    prevProps.menuVisible === nextProps.menuVisible &&
    prevProps.myPersonId?.toString() === nextProps.myPersonId?.toString()
  );
}); 
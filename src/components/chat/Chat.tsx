/**
 * Chat Component
 * 
 * Mobile version of one.leute's Chat component.
 * Uses react-native-paper components instead of MUI.
 * Supports both local AI chat and leute.one chat.
 * Follows ONE platform's local-first and data sovereignty principles.
 */

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { View, StyleSheet, ImageBackground, KeyboardAvoidingView, Platform, TouchableOpacity, Text, Keyboard, Animated, findNodeHandle, UIManager, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useTheme, Surface } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { useTranslation } from 'react-i18next';
import { MessageList, MessageListMethods } from './MessageList';
import { InputToolbar } from './InputToolbar';
import ChatFileSelector from './ChatFileSelector';
import { Ionicons } from '@expo/vector-icons';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type { LLM } from '@src/types/llm';
import { Namespaces } from '@src/i18n/namespaces';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { Person } from '@refinio/one.core/lib/recipes.js';

// Import the background image
const darkBackgroundImage = require('@src/assets/images/new_organic_pattern_dark.png');
const lightBackgroundImage = require('@src/assets/images/new_organic_pattern.png');

interface ChatProps {
  /**
   * The ChatModel instance
   */
  chatModel: ChatModel;

  /**
   * Loading state
   */
  loading?: boolean;

  /**
   * Optional callback for handling message sending
   * If provided, this will be called instead of the default send behavior
   */
  onSendMessage?: (content: string) => Promise<void>;

  /**
   * Optional LLM model to use for generating responses
   */
  llmModel?: {
    generate: (params: {
      input: string;
      maxTokens?: number;
      temperature?: number;
      topP?: number;
      stopTokens?: string[];
    }) => Promise<{
      text: string;
      tokens?: number;
      timeToGenerate?: number;
    }>;
  };
}

export function Chat({
  chatModel,
  loading = false,
  onSendMessage,
  llmModel,
}: ChatProps) {
  // Component instance ID for tracking
  const instanceId = React.useRef(`chat-${Math.random().toString(36).substring(2, 10)}`);
  
  const theme = useTheme();
  const { t } = useTranslation('chat');
  const tMessages = useTranslation(Namespaces.MESSAGES).t;
  
  // Log component creation only once
  React.useEffect(() => {
    console.log(`[Chat] Component instance ${instanceId.current} mounted`, { 
      hasOnSendMessageHandler: !!onSendMessage, 
      time: new Date().toISOString()
    });
    return () => {
      console.log(`[Chat] Component instance ${instanceId.current} unmounted`);
    };
  }, []);
  
  const { id } = useLocalSearchParams<{ id: string }>();
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [room, setRoom] = useState<TopicRoom | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState(false);
  const messageListRef = useRef<MessageListMethods>(null);
  const messagesRef = React.useRef<any[]>([]);
  const insets = useSafeAreaInsets();
  const [showTopicName, setShowTopicName] = useState(true);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const inputContainerRef = useRef(null);
  const inputMeasurements = useRef({ y: 0, height: 0 });
  const scrollTimeoutRef = useRef<number | null>(null);
  
  // Add animation for loading indicator
  const loadingOpacity = useRef(new Animated.Value(0)).current;
  
  // Animation values for typing indicator dots
  const dot1Opacity = useRef(new Animated.Value(0.4)).current;
  const dot2Opacity = useRef(new Animated.Value(0.6)).current;
  const dot3Opacity = useRef(new Animated.Value(0.8)).current;
  
  const dot1Scale = useRef(new Animated.Value(0.9)).current;
  const dot2Scale = useRef(new Animated.Value(0.9)).current;
  const dot3Scale = useRef(new Animated.Value(0.9)).current;
  
  const [myPersonId, setMyPersonId] = useState<SHA256IdHash<Person> | undefined>();
  
  // Subscribe to message updates from ChatModel
  useEffect(() => {
    // Clear messages first to avoid duplicates during re-render
    setMessages([]);
    
    // Get initial messages
    const initialMessages = chatModel.getMessages();
    console.log(`[Chat] Loaded ${initialMessages.length} initial messages`);
    
    // Set messages directly without deduplication
    setMessages(initialMessages);
    
    // Store in ref for comparison
    messagesRef.current = initialMessages;
    
    // Mark initial load as complete if we have messages
    if (initialMessages.length > 0) {
      setIsInitialLoadComplete(true);
    }
    
    // Subscribe to updates
    const listener = () => {
      console.log('[Chat] Messages updated, loading new messages');
      
      // Get fresh messages directly without deduplication
      const updatedMessages = chatModel.getMessages();
      console.log(`[Chat] Setting ${updatedMessages.length} messages`);
      
      // Check if any new messages were added since last update
      if (updatedMessages.length > messagesRef.current.length) {
        // New messages were added, check if any is from AI
        const newMessages = updatedMessages.slice(messagesRef.current.length);
        const hasNewAIMessage = newMessages.some(msg => msg.isAI);
        
        // If there's a new AI message, reset the generating state
        if (hasNewAIMessage) {
          console.log('[Chat] New AI message received, stopping generating state');
          setIsGenerating(false);
          setIsProcessing(false);
        }
      }
      
      // Set the messages directly
      messagesRef.current = updatedMessages;
      setMessages(updatedMessages);
      
      // Mark initial load as complete once we receive messages
      if (updatedMessages.length > 0) {
        setIsInitialLoadComplete(true);
      }
    };
    
    console.log('[Chat] Setting up subscription to onMessagesUpdate');
    const unsubscribe = chatModel.onMessagesUpdate.listen(listener);
    
    // Return cleanup function
    return () => {
      console.log('[Chat] Cleaning up message update subscription');
      unsubscribe();
    };
  }, [chatModel]);
  
  // Enter topic room on initialization (already handled by TopicScreen)
  useEffect(() => {
    if (!room) {
      const currentRoom = chatModel.getCurrentTopicRoom();
      if (currentRoom) {
        console.log('[Chat] Using already initialized room');
      } else {
        console.log('[Chat] No room initialized yet');
      }
    }
  }, [chatModel, room]);

  // Fetch myPersonId
  useEffect(() => {
    let isMounted = true;
    const fetchMyPersonId = async () => {
      try {
        // Access LeuteModel through ChatModel (assuming it's available)
        const leuteModel = chatModel.getLeuteModel?.(); 
        if (leuteModel) {
          const me = await leuteModel.me();
          if (me) {
            const personId = await me.mainIdentity();
            if (isMounted) {
              setMyPersonId(personId as SHA256IdHash<Person>);
              console.log(`[Chat] Fetched myPersonId: ${personId}`);
            }
          } else {
            console.warn('[Chat] Could not get self (me) from LeuteModel.');
          }
        } else {
          console.warn('[Chat] LeuteModel not available via ChatModel.');
        }
      } catch (error) {
        console.error('[Chat] Error fetching myPersonId:', error);
      }
    };

    fetchMyPersonId();
    return () => { isMounted = false; };
  }, [chatModel]);

  // ------------------------------------
  // Scrolling behavior control
  // ------------------------------------
  
  // Measure input container position - consolidated implementation
  const measureInputContainer = useCallback(() => {
    if (inputContainerRef.current) {
      const nodeHandle = findNodeHandle(inputContainerRef.current);
      if (nodeHandle !== null) {
        if (Platform.OS === 'ios') {
          UIManager.measure(
            nodeHandle,
            (x, y, width, height, pageX, pageY) => {
              inputMeasurements.current = { y: pageY, height };
              console.log('[Chat] Input container measured:', inputMeasurements.current);
            }
          );
        } else {
          // Android requires different approach
          UIManager.measureInWindow(
            nodeHandle,
            (x, y, width, height) => {
              inputMeasurements.current = { y, height };
              console.log('[Chat] Input container measured (Android):', inputMeasurements.current);
            }
          );
        }
      }
    }
  }, []);
  
  // Track when we should scroll to new messages
  const [shouldScrollToNew, setShouldScrollToNew] = useState(false);
  
  // Primary scroll function - scrolls to bottom with proper positioning
  const scrollToBottom = useCallback(() => {
    if (messageListRef.current && messages.length > 0) {
      console.log('[Chat] Executing scrollToBottom - inverted list scrolls to top');
      try {
        if (messageListRef.current) {
          // For inverted lists, scrollToBottom() scrolls to the most recent messages
          messageListRef.current.scrollToBottom(true);
        }
      } catch (error) {
        console.warn('[Chat] Error scrolling:', error);
      }
      // Update state to reflect we're at the bottom now
      setIsAtBottom(true);
    }
  }, [messages.length]);
  
  // Handle general content changes that might require scrolling
  const handleContentChange = useCallback(() => {
    // With inverted list, we're always at the bottom
    console.log('[Chat] Content changed - no need to scroll with inverted list');
  }, []);

  // Updates scroll position state based on FlatList scroll events
  const handleScrollPositionChange = useCallback((atBottom: boolean) => {
    console.log('[Chat] Scroll position changed, atBottom:', atBottom);
    
    // Always update the state to ensure visibility changes are applied
    setIsAtBottom(atBottom);
  }, []);

  // Scroll when new messages arrive, if we're at the bottom
  useEffect(() => {
    if (messages.length > 0 && shouldScrollToNew && isAtBottom) {
      console.log('[Chat] New message while at bottom, scrolling');
      scrollToBottom();
      
      // Reset the flag after handling new message
      if (shouldScrollToNew) {
        setShouldScrollToNew(false);
      }
    }
  }, [messages, shouldScrollToNew, isAtBottom, scrollToBottom]);
  
  // Initial loading - scroll to bottom once messages are loaded
  useEffect(() => {
    if (messages.length > 0) {
      console.log('[Chat] Messages loaded - scrolling to most recent messages');
      // Force scroll to bottom on initial load
      setTimeout(() => {
        scrollToBottom();
        setIsAtBottom(true);
      }, 100);
    }
  }, [messages.length, scrollToBottom]);
  
  // Measure on important layout changes
  useEffect(() => {
    // Measure after initial layout
    const initialTimer = setTimeout(measureInputContainer, 500);
    
    // Cleanup
    return () => clearTimeout(initialTimer);
  }, [measureInputContainer]);
  
  // Measure when keyboard visibility changes
  useEffect(() => {
    const timer = setTimeout(measureInputContainer, 300);
    return () => clearTimeout(timer);
  }, [keyboardVisible, measureInputContainer]);
  
  // Listen to keyboard events
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      'keyboardDidShow',
      () => {
        setKeyboardVisible(true);
        // When keyboard appears, explicitly scroll to bottom to ensure latest messages are visible
        if (messageListRef.current && messages.length > 0) {
          setTimeout(() => {
            messageListRef.current?.scrollToBottom(false);
            setIsAtBottom(true);
          }, 100);
        }
      }
    );
    const keyboardDidHideListener = Keyboard.addListener(
      'keyboardDidHide',
      () => setKeyboardVisible(false)
    );

    // Clean up listeners
    return () => {
      keyboardDidShowListener.remove();
      keyboardDidHideListener.remove();
    };
  }, [messages.length]);

  // Handle sending a message
  const handleSendMessage = useCallback((content: string) => {
    console.log(`[Chat] handleSendMessage called on instance ${instanceId.current} with content: ${content}`);
    
    // Validate the content
    if (!content || content.trim() === '') {
      console.log('[Chat] Empty message, not sending');
      return;
    }
    
    // Check if this is a duplicate of our last sent message
    if (lastSentMessageRef.current === content) {
      console.log('[Chat] Duplicate message detected, not sending again');
      return;
    }
    
    console.log('[Chat] onSendMessage available:', !!onSendMessage);
    
    if (onSendMessage) {
      // Store this to avoid duplicate sends
      lastSentMessageRef.current = content;
      
      // Immediately add user message to the UI
      const userMessage = {
        hash: `temp-${Date.now()}`,
        isUser: true,
        creationTime: new Date(),
        messageRef: {
          text: content,
          sender: 'user'
        }
      };
      
      // Update UI with the temporary message
      setMessages(prevMessages => [...prevMessages, userMessage]);
      
      // Set BOTH processing states to show loading indicator
      setIsProcessing(true);
      setIsGenerating(true);
      
      // Scroll to bottom immediately to show the new message
      setTimeout(() => {
        scrollToBottom();
      }, 50);
      
      // Call the callback - fail fast on errors
      console.log('[Chat] Calling provided onSendMessage handler');
      onSendMessage(content)
        .then(() => {
          console.log('[Chat] onSendMessage handler completed successfully');
          // Don't reset states here - they'll be reset when a new AI message arrives
        })
        .catch(error => {
          // Log the error but don't hide it
          console.error('[Chat] Error in onSendMessage handler:', error);
          
          // Reset processing states to indicate the error
          setIsProcessing(false);
          setIsGenerating(false);
          
          // Add error message to the chat - make the error visible
          const errorMessage = {
            hash: `error-${Date.now()}`,
            isError: true,
            creationTime: new Date(),
            messageRef: {
              text: `Error: ${error.message || 'Failed to generate response'}`,
              sender: 'system'
            }
          };
          
          // Show the error in the UI
          setMessages(prevMessages => [...prevMessages, errorMessage]);
          
          // Scroll to show the error
          setTimeout(() => {
            scrollToBottom();
          }, 50);
        });
    } else {
      console.warn('[Chat] No onSendMessage handler provided');
    }
  }, [onSendMessage, instanceId, scrollToBottom]);

  // Reference to the last message we sent to avoid duplicates
  const lastSentMessageRef = useRef<string | null>(null);

  const answerWithLLM = async (userMessage: string) => {
    if (!llmModel) return;
    
    try {
      setIsGenerating(true);
      
      // Generate response from LLM
      const result = await llmModel.generate({
        input: userMessage,
        maxTokens: 2048,
        temperature: 0.7,
        topP: 0.9,
        stopTokens: ['</s>', '\nuser:', '\nassistant:']
      });
      
      // Send AI response as a new message
      await chatModel.sendMessage(result.text);
      
      // No need for manual scroll - messages change will trigger scroll via useEffect
    } catch (error) {
      console.error('Error generating AI response:', error);
      setError('Failed to generate AI response');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFileSelected = async (files: { uri: string, type: string, name: string }[]) => {
    setIsProcessing(true);
    setError(null);
    try {
      const hashes = await Promise.all(files.map(async file => {
        const response = await fetch(file.uri);
        const blob = await response.blob();
        const arrayBuffer = await blob.arrayBuffer();
        const result = await storeArrayBufferAsBlob(arrayBuffer);
        return result.hash;
      }));

      await chatModel.sendMessageWithAttachments('', hashes as SHA256Hash[]);
      
      // No need for manual scroll - messages change will trigger scroll via useEffect
    } catch (error) {
      console.error('Error sending file:', error);
      setError('Failed to send file');
    } finally {
      setIsProcessing(false);
    }
  };

  const loadNextBatch = async () => {
    // For now, we'll just log this as the ChatModel doesn't support pagination yet
    console.log('[Chat] Load next batch requested, but not implemented');
  };

  // Handle showing signatures
  const handleShowSignatures = (messageHash: string) => {
    router.push(`/(screens)/messages/signatures/${messageHash}`);
  };

  // When messages change, we don't need special handling with inverted list
  useEffect(() => {
    // Just update the reference
    messagesRef.current = messages;
  }, [messages]);

  // Add a function to calculate proper scroll button position
  const getScrollButtonPosition = () => {
    // Get proper bottom position based on input container and safe area
    const inputHeight = inputMeasurements.current.height || 60; // Default if not measured yet
    const buttonMargin = 20; // Space between button and input field
    
    return inputHeight + buttonMargin + (Platform.OS === 'ios' ? insets.bottom : 0);
  };

  // Start animation when loading state changes
  useEffect(() => {
    if ((loading && !isInitialLoadComplete) || isProcessing || isGenerating) {
      // Fade in
      Animated.timing(loadingOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else {
      // Fade out
      Animated.timing(loadingOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [loading, isInitialLoadComplete, isProcessing, isGenerating, loadingOpacity]);

  // Animate typing indicator dots when loading
  useEffect(() => {
    if ((loading && !isInitialLoadComplete) || isProcessing || isGenerating) {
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
  }, [loading, isInitialLoadComplete, isProcessing, isGenerating, dot1Opacity, dot1Scale, dot2Opacity, dot2Scale, dot3Opacity, dot3Scale]);

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      enabled
    >
      <ImageBackground 
        source={theme.dark ? darkBackgroundImage : lightBackgroundImage}
        resizeMode="cover"
        style={styles.fullFlex}
      >
        {/* Back button */}
        <TouchableOpacity 
          style={[
            styles.backButton, 
            { 
              top: insets.top + 10,
              backgroundColor: theme.dark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(255, 255, 255, 0.7)' 
            }
          ]} 
          onPress={() => router.back()}
        >
          <Ionicons name="chevron-back" size={24} color={theme.dark ? "white" : "black"} />
        </TouchableOpacity>
        
        {/* Topic name container */}
        {showTopicName && (
          <View style={[
            styles.topicNameContainer, 
            { 
              top: insets.top + 10,
              backgroundColor: theme.dark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(255, 255, 255, 0.7)' 
            }
          ]}>
            <Text style={[
              styles.topicNameText,
              { color: theme.dark ? "white" : "black" }
            ]} numberOfLines={1} ellipsizeMode="tail">
              {id || t('title')}
            </Text>
            <TouchableOpacity 
              style={styles.closeButton}
              onPress={() => setShowTopicName(false)}
            >
              <Ionicons name="close" size={16} color={theme.dark ? "white" : "black"} />
            </TouchableOpacity>
          </View>
        )}
        
        {/* Main message area */}
        <View style={styles.fullFlex}>
          <MessageList
            ref={messageListRef}
            messages={messages || []}
            myPersonId={myPersonId}
            onLoadMore={loadNextBatch}
            isGenerating={(loading && !isInitialLoadComplete) || isProcessing || isGenerating}
            emptyMessage={error || tMessages('empty')}
            loadingMessage={isGenerating ? tMessages('generating') : tMessages('loading')}
            contentContainerStyle={{ 
              paddingTop: insets.top + (showTopicName ? 60 : 10),
              paddingBottom: Math.max(180, insets.bottom + 120),
            }}
            onShowSignatures={handleShowSignatures}
            onScrollPositionChange={handleScrollPositionChange}
          />
        </View>
        
        {/* Scroll to bottom button - only shows when not at bottom */}
        {!isAtBottom && (
          <TouchableOpacity 
            style={[
              styles.scrollButton,
              { bottom: getScrollButtonPosition() }
            ]} 
            onPress={scrollToBottom}
            activeOpacity={0.7}
          >
            <View style={{
              backgroundColor: theme.colors.primary,
              width: 36,
              height: 36,
              borderRadius: 18,
              justifyContent: 'center',
              alignItems: 'center',
            }}>
              <MaterialCommunityIcons name="chevron-down" size={28} color="white" />
            </View>
          </TouchableOpacity>
        )}
        
        {/* Loading indicator container */}
        {((loading && !isInitialLoadComplete) || isProcessing || isGenerating) && (
          <Animated.View 
            style={[
              styles.loadingIndicatorContainer,
              { bottom: 78, opacity: loadingOpacity }
            ]}
          >
            <Surface style={styles.loadingIndicator}>
              <View style={styles.typingDots}>
                <Animated.View style={[
                  styles.dot, 
                  { 
                    opacity: dot1Opacity,
                    transform: [{ scale: dot1Scale }],
                    backgroundColor: theme.colors.onSurfaceVariant
                  }
                ]} />
                <Animated.View style={[
                  styles.dot, 
                  { 
                    opacity: dot2Opacity,
                    transform: [{ scale: dot2Scale }],
                    backgroundColor: theme.colors.onSurfaceVariant
                  }
                ]} />
                <Animated.View style={[
                  styles.dot, 
                  { 
                    opacity: dot3Opacity,
                    transform: [{ scale: dot3Scale }],
                    backgroundColor: theme.colors.onSurfaceVariant
                  }
                ]} />
              </View>
              <Text style={[styles.loadingText, { color: theme.colors.onSurface }]}>
                Creating Message
              </Text>
            </Surface>
          </Animated.View>
        )}
        
        {/* Input toolbar with ref for measurements */}
        <View 
          ref={inputContainerRef}
          style={styles.inputWrapper}
          onLayout={measureInputContainer}
        >
          <InputToolbar
            isProcessing={(loading && !isInitialLoadComplete) || isProcessing || isGenerating}
            onSend={handleSendMessage}
            onFileChange={handleFileSelected}
          />
        </View>
      </ImageBackground>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  fullFlex: {
    flex: 1,
  },
  backButton: {
    position: 'absolute',
    left: 10,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topicNameContainer: {
    position: 'absolute',
    left: 56,
    right: 16,
    zIndex: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topicNameText: {
    fontSize: 16,
    fontWeight: '500',
    flex: 1,
    marginRight: 8,
  },
  closeButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inputWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
    paddingBottom: Platform.OS === 'ios' ? 0 : 0, // Remove any bottom padding
  },
  scrollButton: {
    position: 'absolute',
    right: 16,
    zIndex: 100,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'white',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
  },
  scrollToBottomButton: {
    position: 'absolute',
    right: 16,
    zIndex: 10,
  },
  scrollToBottomButtonTouchable: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  loadingIndicatorContainer: {
    position: 'absolute',
    bottom: 78, // Position right above the input area
    alignSelf: 'center',
    marginBottom: 0,
    zIndex: 100, // Higher z-index to ensure it floats over content
    pointerEvents: 'none', // Let touches pass through
  },
  loadingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    marginTop: 0,
  },
  typingDots: {
    flexDirection: 'row',
    marginRight: 10,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 2,
  },
  loadingText: {
    fontSize: 14,
    opacity: 0.8,
  },
}); 
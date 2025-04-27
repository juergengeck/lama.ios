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
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type Profile from '@refinio/one.models/lib/recipes/Leute/Profile.js';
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
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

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
    console.log(`[Chat] Component instance ${instanceId.current} mounted`);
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
  const [shouldAutoScroll, setShouldAutoScroll] = useState(false);
  const inputContainerRef = useRef(null);
  const inputMeasurements = useRef({ y: 0, height: 0 });
  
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
  const [leuteModel, setLeuteModel] = useState<LeuteModel | undefined>();
  const nameCache = useRef<Map<string, string>>(new Map());
  
  // Memoize the ChatModel reference to prevent unnecessary re-renders
  const chatModelRef = useRef(chatModel);
  
  // Keep track of pending LLM request IDs
  const pendingRequestIdRef = useRef<string | null>(null);
  
  // Simple scrollToBottom function that uses MessageList's native implementation
  const scrollToBottom = useCallback(() => {
    if (messageListRef.current) {
      console.log(`[Chat] Manual scroll to bottom triggered for ${messages.length} messages`);
      // Pass the animated parameter as true for smooth scrolling
      messageListRef.current.scrollToBottom(true);
      
      // Update state after scrolling
      setIsAtBottom(true);
    }
  }, [messages.length]);
  
  // Update the ref if the chat model changes
  useEffect(() => {
    chatModelRef.current = chatModel;
  }, [chatModel]);
  
  // Fetch myPersonId - needed for message ownership
  useEffect(() => {
    let isMounted = true;
    const fetchMyPersonId = async () => {
      try {
        // Access LeuteModel through ChatModel (assuming it's available)
        const lm = chatModel.getLeuteModel?.();
        if (lm) {
          if (isMounted) setLeuteModel(lm);
          const me = await lm.me();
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
  
  // Get messages from the model and ensure they're in the correct order for display
  // Reverse the order to show newest messages at the bottom
  const getOrderedMessages = useCallback(() => {
    if (!chatModelRef.current) return [];
    
    // Get messages from the ChatModel
    const modelMessages = chatModelRef.current.getMessages();
    
    // The messages from ChatModel are sorted newest first (index 0 is newest)
    // For display in the UI, we need oldest first (index 0 is oldest)
    // So we reverse the array
    const displayMessages = [...modelMessages].reverse();
    
    // Log the reversed messages to verify order
    if (displayMessages.length > 0) {
      console.log(`[Chat] Display order validation - first (oldest): ${displayMessages[0]?.hash?.toString()?.substring(0, 8)}, last (newest): ${displayMessages[displayMessages.length-1]?.hash?.toString()?.substring(0, 8)}`);
    }
    
    return displayMessages;
  }, []);
  
  // Replace the relevant useEffect with the new ordering logic
  useEffect(() => {
    console.log(`[Chat] Setting up message subscription for instance ${instanceId.current}`);
    
    // Clear messages first to avoid duplicates during re-render
    setMessages([]);
    setIsInitialLoadComplete(false);
    
    // Verify the ChatModel reference
    console.log(`[Chat] ChatModel available: ${!!chatModelRef.current}, has getMessages: ${!!chatModelRef.current?.getMessages}`);
    if (chatModelRef.current) {
      console.log(`[Chat] ChatModel currentTopic: ${chatModelRef.current.currentTopic}, has currentTopicRoom: ${!!chatModelRef.current["currentTopicRoom"]}`);
    }
    
    // Get initial messages
    const initialMessages = getOrderedMessages();
    console.log(`[Chat] Loaded ${initialMessages.length} initial messages`);
    
    // Debug log all initial messages
    if (initialMessages.length > 0) {
      initialMessages.forEach((msg, idx) => {
        console.log(`[Chat] Initial message #${idx}: hash=${msg.hash.toString().substring(0, 8)}, isAI=${!!msg.isAI}, isUser=${!!msg.isUser}, text="${msg.messageRef?.text?.substring(0, 20) || ''}..."`);
      });
    } else {
      console.log(`[Chat] No initial messages to display - FORCING REFRESH OF MESSAGES`);
      // Force a refresh of messages as a last resort
      setTimeout(() => {
        if (chatModelRef.current && typeof chatModelRef.current.refreshMessages === 'function') {
          console.log(`[Chat] Forcing message refresh via refreshMessages()`);
          chatModelRef.current.refreshMessages().catch(e => {
            console.error(`[Chat] Error forcing message refresh:`, e);
          });
        }
      }, 500);
    }
    
    // Set messages directly 
    setMessages(initialMessages);
    
    // Store in ref for comparison
    messagesRef.current = initialMessages;
    
    // Mark initial load as complete if we have messages
    if (initialMessages.length > 0) {
      setIsInitialLoadComplete(true);
      // Signal to scroll to bottom on initial load
      console.log(`[Chat] Setting shouldAutoScroll=true for initial ${initialMessages.length} messages`);
      setShouldAutoScroll(true);
    }
    
    // Subscribe to updates using the ref to prevent dependency changes
    const listener = () => {
      console.log('[Chat] Messages updated, loading new messages');
      
      // Get fresh messages in the correct order
      const updatedMessages = getOrderedMessages();
      console.log(`[Chat] Setting ${updatedMessages.length} messages (was ${messagesRef.current.length})`);
      
      // Debug log added messages
      if (updatedMessages.length > messagesRef.current.length) {
        const newMessages = updatedMessages.slice(-(updatedMessages.length - messagesRef.current.length));
        console.log(`[Chat] ${newMessages.length} new messages:`);
        newMessages.forEach((msg, idx) => {
          console.log(`[Chat] New message #${idx}: hash=${msg.hash.toString().substring(0, 8)}, isAI=${!!msg.isAI}, isUser=${!!msg.isUser}, text="${msg.messageRef?.text?.substring(0, 20) || ''}..."`);
        });
      } else if (updatedMessages.length < messagesRef.current.length) {
        console.log(`[Chat] Message count decreased from ${messagesRef.current.length} to ${updatedMessages.length}!`);
      }
      
      // Check if any new messages were added since last update
      const hadNewMessages = updatedMessages.length > messagesRef.current.length;
      
      // Update the messages
      setMessages(updatedMessages);
      messagesRef.current = updatedMessages;
      
      // Auto-scroll if we receive new messages while already at the bottom
      if (hadNewMessages && isAtBottom) {
        console.log(`[Chat] New messages while at bottom (${updatedMessages.length} total) - triggering auto-scroll`);
        setShouldAutoScroll(true);
      }
    };
    
    // Setup subscription to updates
    console.log(`[Chat] Setting up subscription to onMessagesUpdate`);
    let unsubscribeFromMessagesUpdate = () => {};
    if (chatModelRef.current) {
      unsubscribeFromMessagesUpdate = chatModelRef.current.onMessagesUpdate.listen(listener);
    }
    
    // Return cleanup function
    return () => {
      unsubscribeFromMessagesUpdate();
    };
  }, [chatModel, getOrderedMessages]);

  // Handle keyboard showing - only auto-scroll if at bottom
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      'keyboardDidShow',
      () => {
        setKeyboardVisible(true);
        // Only auto-scroll if already at bottom
        if (isAtBottom) {
          setShouldAutoScroll(true);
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
  }, [isAtBottom]);

  // Handle scroll position changes
  const handleScrollPositionChange = useCallback((atBottom: boolean) => {
    if (atBottom !== isAtBottom) {
      console.log(`[Chat] Scroll position changed to ${atBottom ? 'bottom' : 'not bottom'}, messages: ${messages.length}`);
      setIsAtBottom(atBottom);
    }
  }, [isAtBottom, messages.length]);

  // Reset auto-scroll flag after a short delay to prevent continuous scrolling
  useEffect(() => {
    if (shouldAutoScroll) {
      const timer = setTimeout(() => {
        console.log(`[Chat] Resetting shouldAutoScroll flag, messages: ${messages.length}`);
        setShouldAutoScroll(false);
      }, 100);
      
      return () => clearTimeout(timer);
    }
  }, [shouldAutoScroll, messages.length]);

  // Handle sending a message
  const handleSendMessage = useCallback((content: string) => {
    console.log(`[Chat] handleSendMessage called with content: ${content}`);
    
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
      
      // Generate a request ID to track this specific LLM request
      const requestId = `req-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
      pendingRequestIdRef.current = requestId;
      console.log(`[Chat] Generated tracking requestId: ${requestId}`);
      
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
      
      // Set processing states
      setIsProcessing(true);
      setIsGenerating(true);
      
      // Always scroll to show new user message
      setShouldAutoScroll(true);
      
      // Call the callback - fail fast on errors
      console.log(`[Chat] Calling provided onSendMessage handler with requestId: ${requestId}`);
      onSendMessage(content)
        .then(() => {
          console.log(`[Chat] onSendMessage handler completed successfully for requestId: ${requestId}`);
          
          // Set a timeout to clear the loading state if no response arrives
          setTimeout(() => {
            if (pendingRequestIdRef.current === requestId) {
              console.log(`[Chat] No response detected for requestId: ${requestId} after timeout, clearing loading state`);
              setIsProcessing(false);
              setIsGenerating(false);
              pendingRequestIdRef.current = null;
            }
          }, 30000); // 30 second timeout
        })
        .catch(error => {
          // Log the error but don't hide it
          console.error(`[Chat] Error in onSendMessage handler for requestId: ${requestId}:`, error);
          
          // Reset processing states to indicate the error
          setIsProcessing(false);
          setIsGenerating(false);
          pendingRequestIdRef.current = null;
          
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
          setShouldAutoScroll(true);
        });
    } else {
      console.warn('[Chat] No onSendMessage handler provided');
    }
  }, [onSendMessage]);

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

  // Function to load more messages for pagination
  const loadNextBatch = async () => {
    // For now, we'll just log this as the ChatModel doesn't support pagination yet
    console.log('[Chat] Load next batch requested, but not implemented');
    // In the future, this would call the ChatModel's method to load the next batch of messages
  };

  // Handle showing signatures
  const handleShowSignatures = (messageHash: string) => {
    router.push(`/(screens)/messages/signatures/${messageHash}`);
  };

  // When messages change, we don't need special handling
  useEffect(() => {
    // Just update the reference
    messagesRef.current = messages;
    
    // Check if the latest message is an error message and make it visible to the user
    if (messages && messages.length > 0) {
      const latestMessage = messages[messages.length - 1];
      if (latestMessage && latestMessage.messageRef) {
        const text = latestMessage.messageRef.text || '';
        // Check if it's an error or timeout message
        if (text.includes("couldn't generate") || 
            text.includes("timeout") || 
            text.includes("sorry") && text.includes("error")) {
          // Ensure error messages are always visible by auto-scrolling
          setShouldAutoScroll(true);
          console.log('[Chat] Error message detected, ensuring visibility');
        }
      }
    }
  }, [messages]);

  // Ensure we don't have duplicate loading states
  useEffect(() => {
    // If we detect both loading indicators active at once (duplicate state)
    if (isProcessing && isGenerating) {
      // Log the issue
      console.log('[Chat] Detected duplicate loading states, resetting isProcessing');
      // Reset one of the states to avoid duplicate indicators
      setIsProcessing(false);
    }
  }, [isProcessing, isGenerating]);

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

  // Detect AI message arrivals with smarter tracking
  useEffect(() => {
    // Only run this effect if we're waiting for an LLM response
    if (!pendingRequestIdRef.current || !isGenerating) {
      return;
    }
    
    // Check if we have messages and if there's a new message
    if (messages && messages.length > 0) {
      // Get the last message - our focus is on the newest message
      const latestMessage = messages[messages.length - 1];
      
      // Skip if not a valid message or hash
      if (!latestMessage || !latestMessage.hash) {
        return;
      }
      
      // Check if this is an AI-generated message (not from the user)
      const isAI = isAIMessage(latestMessage);
      
      // Only process AI messages
      if (isAI) {
        console.log(`[Chat] Detected AI message: ${latestMessage.hash.substring(0, 8)} while waiting for LLM response`);
        
        // Get the timestamp of the latest message
        const messageTime = latestMessage.creationTime || new Date();
        
        // Extract the timestamp part from the pending request ID (format: req-timestamp-random)
        const pendingRequestParts = pendingRequestIdRef.current.split('-');
        if (pendingRequestParts.length >= 2) {
          const requestTimestamp = parseInt(pendingRequestParts[1], 10);
          
          // Only consider this a response to our request if:
          // 1. It's from an AI source (not the user)
          // 2. It came after our request was sent
          if (isAI && messageTime.getTime() > requestTimestamp) {
            console.log(`[Chat] AI response detected for request ${pendingRequestIdRef.current} - clearing generation state`);
            
            // Clear the loading states
            setIsGenerating(false);
            setIsProcessing(false);
            pendingRequestIdRef.current = null;
          }
        }
      }
    }
  }, [messages, isGenerating]);
  
  // Helper to check if a message is from the AI
  const isAIMessage = (message: any) => {
    if (!message) return false;
    
    // AI messages often have a sender property from the AI
    // or have an isAI property set to true
    return (
      (message.messageRef?.sender !== myPersonId) || 
      (message.sender !== myPersonId) ||
      message.isAI === true
    );
  };

  // --- Function to resolve Person ID to Name ---
  const getSenderName = useCallback((personId: SHA256IdHash<Person>): string => {
    // Check cache first
    const cachedName = nameCache.current.get(personId.toString());
    if (cachedName) {
      return cachedName;
    }

    // If not in cache, fetch asynchronously (don't block render)
    // Use an IIFE for the async operation inside useCallback
    (async () => {
      if (!leuteModel) {
        console.warn('[Chat] getSenderName (async fetch) called before LeuteModel is ready.');
        return; // Can't fetch yet
      }
      
      try {
        // Await the promise to get the SomeoneModel
        const someone = await leuteModel.getSomeone(personId);
        
        let resolvedName = `Unknown (${personId.toString().substring(0, 8)})`; // Default fallback
        
        if (someone) {
          // Get the main profile ID hash (or maybe the object directly?)
          const profile = await someone.mainProfile();
          if (profile) {
            try {
              // Check if profile is valid and attempt to access name via type assertion
              const profileAny = profile as any;
              if (profileAny && typeof profileAny.name === 'string') { 
                // Get name from profile.name, provide fallback
                resolvedName = profileAny.name || `Profile ${profile.idHash?.toString().substring(0, 8) || 'unknown'}`;
              } else {
                console.warn(`[Chat] Profile object found, but no name property or it's not a string (accessed via 'as any').`);
                const profileIdStr = profile.idHash?.toString().substring(0, 8) || 'unknown'; 
                resolvedName = `Profile ${profileIdStr}`;
              }
            } catch (profileError) {
              console.error(`[Chat] Error accessing Profile object:`, profileError);
              resolvedName = `Error (Profile)`;
            }
          } else {
            console.warn(`[Chat] Someone ${personId.toString()} found, but no mainProfile could be retrieved.`);
            resolvedName = `No Profile (${personId.toString().substring(0, 8)})`;
          }
        } else {
          console.warn(`[Chat] Could not find Someone with ID: ${personId.toString()} during async fetch.`);
        }
        
        // Update cache and trigger potential re-render if name changed
        if (nameCache.current.get(personId.toString()) !== resolvedName) {
          nameCache.current.set(personId.toString(), resolvedName);
          // Force a re-render if necessary (could use a state update)
          // For simplicity, relying on other state changes for now.
          // A more robust solution might involve updating a state map.
          console.log(`[Chat] Cached name for ${personId.toString().substring(0,8)}: ${resolvedName}`);
        }
      } catch (error) {
        console.error(`[Chat] Error fetching name async for ID ${personId.toString()}:`, error);
        // Cache an error state?
        nameCache.current.set(personId.toString(), `Error (${personId.toString().substring(0, 8)})`);
      }
    })();
    
    // Return placeholder or short hash immediately while fetching
    return `Loading... (${personId.toString().substring(0, 8)})`;
  }, [leuteModel]); // Dependency on leuteModel state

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
              paddingBottom: insets.bottom + 80, // Return to the original padding value
            }}
            onShowSignatures={handleShowSignatures}
            onScrollPositionChange={handleScrollPositionChange}
            autoScrollToBottom={shouldAutoScroll}
            inputHeight={inputMeasurements.current.height || 60}
            getSenderName={getSenderName}
          />
        </View>
        
        {/* Scroll to bottom button - only shows when not at bottom */}
        {!isAtBottom && (
          <TouchableOpacity 
            style={styles.scrollButton} 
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
        
        {/* Input toolbar */}
        <View 
          ref={inputContainerRef}
          style={styles.inputWrapper}
          onLayout={(event) => {
            const { height } = event.nativeEvent.layout;
            inputMeasurements.current = { 
              ...inputMeasurements.current, 
              height,
              y: event.nativeEvent.layout.y
            };
          }}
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
    bottom: 80,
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
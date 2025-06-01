import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureHash } from '@refinio/one.core/lib/util/type-checks.js';
import { createMessageCard } from './transformers';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessageCard } from './types';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { LLMManager } from '../ai/LLMManager';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { UIMessage } from './transformers';
import type { ChatState } from './types';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { hasSystemCertificate, hasUserCertificate, MessageCertificateTypes, createUserMessageWithCertificate, hasAICertificate } from '../../utils/messageUtils';
import type { AppModel } from '../AppModel';
import { calculateHashOfObj } from '@refinio/one.core/lib/util/object';

/**
 * Events emitted by the ChatModel
 */
export interface ChatModelEvents {
  messagesChanged: OEvent<() => void>;
  processingStateChanged: OEvent<(isProcessing: boolean) => void>;
  errorChanged: OEvent<(error: Error | null) => void>;
}

/**
 * ChatModel options
 */
export interface ChatModelOptions {
  llmManager: LLMManager;
  aiAssistantModel?: any;
  appModel?: AppModel;
}

/**
 * Processed message with classification information
 */
interface ProcessedMessage {
  messageRef: ChatMessage;
  hash: SHA256Hash;
  isUser: boolean;
  isAI: boolean;
  isSystem: boolean;
  isDelivered: boolean;
}

/**
 * ChatModel manages the chat UI state and interactions with the leute.one backend
 */
export class ChatModel {
  private currentTopicRoom: TopicRoom | null = null;
  private currentTopicId: string | null = null;
  
  // Messages and message loading state
  private _messages: ChatMessageCard[] = [];
  private _isLoading: boolean = false;
  private _hasMoreMessages: boolean = true;
  
  // Events
  public readonly onMessagesChanged = new OEvent<() => void>();
  public readonly onLoadingStateChanged = new OEvent<(isLoading: boolean) => void>();
  
  private messagesCache = new Map<string, ChatMessageCard[]>();
  private topicModel: TopicModel;
  private channelManager: ChannelManager;
  private leuteModel: LeuteModel;
  public onMessagesUpdate = new OEvent<() => void>();
  
  // Callback for AI message handling
  private onAIMessage?: (topicId: string, message: string) => void;
  
  // Track processed message hashes to prevent duplicate handling
  private processedUserMessages = new Set<string>();
  // Flag to prevent multiple concurrent refresh operations
  private isRefreshing = false;
  
  // Message queue system instead of timeout-based throttling
  private isProcessingAIRequest = false;
  private pendingAIRequests: {topicId: string, content: string}[] = [];

  private llmManager: LLMManager;
  private appModel?: AppModel;

  // Cache for AI sender checks - optimize by using string keys
  private aiSenderCache = new Map<string, boolean>();
  
  // Logging control to prevent excessive logs for the same sender check
  private loggedSenders = new Set<string>();

  private aiAssistantModel: any;

  constructor(topicModel: TopicModel, channelManager: ChannelManager, leuteModel: LeuteModel, options: ChatModelOptions) {
    this.topicModel = topicModel;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;
    this.appModel = options.appModel;

    // LLMManager must be provided - fail fast if it's not
    if (!options.llmManager) {
      throw new Error('[ChatModel] LLMManager is required');
    }
    this.llmManager = options.llmManager;
    
    // AIAssistantModel is required for proper LLM message identification
    if (options.aiAssistantModel) {
      this.aiAssistantModel = options.aiAssistantModel;
      console.log('[ChatModel] AIAssistantModel set from constructor options');
    } else {
      // Try to get it from the global app instance (if available)
      try {
        if (typeof (window as any).getAppModelInstance === 'function') {
          const appModel = (window as any).getAppModelInstance();
          if (appModel && appModel.getAIAssistantModel) {
            this.aiAssistantModel = appModel.getAIAssistantModel();
            console.log('[ChatModel] AIAssistantModel set from global app instance');
          }
        }
      } catch (e) {
        console.error('[ChatModel] Error getting AIAssistantModel from global app instance:', e);
      }
    }
    
    // Verify AIAssistantModel is properly set and has the isAIContact method
    if (!this.aiAssistantModel) {
      console.error('[ChatModel] WARNING: AIAssistantModel not available - AI message identification will fail');
    } else if (typeof this.aiAssistantModel.isAIContact !== 'function') {
      console.error('[ChatModel] WARNING: AIAssistantModel does not have isAIContact method - AI message identification will fail');
    } else {
      console.log('[ChatModel] AIAssistantModel successfully connected with isAIContact method');
    }

    // Subscribe to channel updates
    this.channelManager.onUpdated.listen((channelId, channelIdHash, channelOwner, timeOfEarliestChange) => {
      // For any channel update, if we have a current topic, just refresh
      // This is the simplest and most reliable approach
      if (this.currentTopicId) {
        console.log(`[ChatModel] Refreshing messages for current topic ${this.currentTopicId} after channel update`);
        this.refreshMessages();
      }
    });
  }

  /**
   * Get the current topic ID
   */
  get currentTopic(): string | null {
    return this.currentTopicId;
  }
  
  /**
   * Get loading state
   */
  get isLoading(): boolean {
    return this._isLoading;
  }
  
  /**
   * Get whether more messages are available
   */
  get hasMoreMessages(): boolean {
    return this._hasMoreMessages;
  }

  /**
   * Get messages
   */
  get messages(): ChatMessageCard[] {
    return this._messages;
  }

  /**
   * Get messages - method form to maintain compatibility with Chat component
   */
  public getMessages(): ChatMessageCard[] {
    console.log(`[ChatModel] getMessages called, returning ${this._messages.length} messages`);
    return this._messages;
  }

  /**
   * Public getter for LeuteModel
   */
  public getLeuteModel(): LeuteModel {
    return this.leuteModel;
  }

  /**
   * Set the function to call when a new user message is detected
   * This will be called with the topic ID and the message text
   * 
   * @param handler The function to call for AI processing of user messages
   */
  public registerAIMessageHandler(handler: (topicId: string, message: string) => void): void {
    console.log('[ChatModel] Registering AI message handler');
    
    // If handler is the same function, don't register again
    if (this.onAIMessage && this.onAIMessage === handler) {
      console.log('[ChatModel] Handler already registered, skipping duplicate registration');
      return;
    }
    
    // Register the handler
    this.onAIMessage = handler;
    
    // Clear any previously processed messages cache when handler changes
    // This ensures any new handler can respond to older messages
    this.processedUserMessages.clear();
    
    console.log('[ChatModel] AI message handler registered successfully');
  }

  /**
   * Clear the AI message handler
   */
  public clearAIMessageHandler(): void {
    console.log('[ChatModel] Clearing AI message handler');
    this.onAIMessage = undefined;
  }

  /**
   * Enter a topic room using content-addressed storage pattern
   */
  async enterTopicRoom(topicId: string): Promise<TopicRoom> {
    if (!topicId) {
      throw new Error('Topic ID is required');
    }

    // If we're already in this topic room, return it immediately
    if (this.currentTopicId === topicId && this.currentTopicRoom) {
      console.log(`[ChatModel] Already in topic room ${topicId}, returning existing room`);
      return this.currentTopicRoom;
    }

    console.log(`[ChatModel] Entering topic room for ID: ${topicId}`);
    
    try {
      // First get the topic hash using the ID
      console.log(`[ChatModel] Getting topic hash for ID: ${topicId}`);
      const topicHash = await this.topicModel.topics.queryHashById(topicId);
      console.log(`[ChatModel] Topic hash result: ${topicHash ? 'Found' : 'Not found'}`);
      
      if (!topicHash) {
        throw new Error(`Topic ${topicId} not found`);
      }

      // Get the topic object using the hash
      console.log(`[ChatModel] Getting topic object for ID: ${topicId}`);
      const topic = await this.topicModel.topics.queryById(topicId);
      console.log(`[ChatModel] Topic object result: ${topic ? 'Found' : 'Not found'}`);
      
      if (!topic) {
        throw new Error(`Topic ${topicId} data not found`);
      }

      // Enter the room using the verified topic
      console.log(`[ChatModel] Calling topicModel.enterTopicRoom for: ${topicId}`);
      const room = await this.topicModel.enterTopicRoom(topicId);
      console.log(`[ChatModel] Successfully entered room for topic: ${topicId}`);
      
      // Store the current topic room and ID
      this.currentTopicRoom = room;
      this.currentTopicId = topicId;
      
      // Load messages
      await this.refreshMessages();
      
      return room;
    } catch (error) {
      console.error(`[ChatModel] Error entering topic room ${topicId}:`, error);
      throw error;
    }
  }

  /**
   * Get the current topic room ID
   */
  getCurrentTopicRoom(): string | null {
    return this.currentTopicRoom?.topic.id || null;
  }

  /**
   * Set current topic and load messages
   */
  async setTopic(topicId: string) {
    // If we're already in this topic, skip the operation
    if (this.currentTopicId === topicId && this.currentTopicRoom) {
      console.log(`[ChatModel] Already in topic ${topicId}, skipping setTopic operation`);
      return;
    }
    
    console.log(`[ChatModel] Setting topic to ${topicId}`);
    
    try {
      // Clear current state
      this._messages = [];
      this.currentTopicId = topicId;
      
      // Enter the topic room using enterTopicRoom method
      // This will handle checking for existing room already
      this.currentTopicRoom = await this.enterTopicRoom(topicId);
      console.log(`[ChatModel] Successfully opened topic room for ${topicId}`);
      
      // No need to reload messages, enterTopicRoom already does this
    } catch (error) {
      console.error(`[ChatModel] Error setting topic ${topicId}:`, error);
      throw error;
    }
  }

  /**
   * Load more messages for the current topic
   * This is now a wrapper around refreshMessages for backward compatibility
   */
  async loadMoreMessages() {
    // This method is kept for backward compatibility
    // but now just calls refreshMessages
    await this.refreshMessages();
  }
  
  /**
   * Refresh the messages from the server
   */
  async refreshMessages() {
    // Skip if no topic is selected
    if (!this.currentTopicId) {
      console.log('[ChatModel] Cannot refresh messages: No current topic ID');
      return;
    }

    // Skip if already refreshing to prevent multiple concurrent refreshes
    if (this.isRefreshing) {
      console.log(`[ChatModel] Already refreshing messages for topic ${this.currentTopicId}, skipping duplicate refresh`);
      return;
    }

    console.log(`[ChatModel:refreshMessages] Refreshing topic: ${this.currentTopicId}`);
    
    // Set refreshing flag
    this.isRefreshing = true;
    
    try {
      // Set loading state
      this._isLoading = true;
      this.onLoadingStateChanged.emit(true);
      
      const myId = await this.leuteModel.myMainIdentity();
      
      // Get all messages for the current topic/channel
      console.log(`[ChatModel:refreshMessages] Calling channelManager.getObjectsWithType for topic ${this.currentTopicId}`);
      const messageObjects = await this.channelManager.getObjectsWithType('ChatMessage' as any, {
        channelId: this.currentTopicId,
        orderBy: Order.Descending,
        limit: 50  // Get a reasonable batch size
      } as any);
      
      console.log(`[ChatModel:refreshMessages] Retrieved ${messageObjects.length} raw message objects for topic ${this.currentTopicId}`);
      
      // Debug log message hash IDs to help diagnose issues
      if (messageObjects.length > 0) {
        console.log('[ChatModel:refreshMessages] Message IDs in channel:');
        messageObjects.forEach((msg, idx) => {
          if (msg.dataHash) {
            console.log(`[ChatModel:refreshMessages] Message #${idx}: ${msg.dataHash.substring(0, 8)}, time: ${msg.creationTime}`);
          }
        });
      }
      
      // Process messages
      const newMessages: ChatMessageCard[] = [];
      
      for (const msg of messageObjects) {
        if (!msg || !msg.data || !msg.dataHash) continue;
        
        const msgData = msg.data as any;
        const sender = msgData.sender;
        
        // Determine message type
        const isUser = myId && sender ? sender.toString() === myId.toString() : false;
        const chatMessage = { ...msgData, idHash: msg.dataHash } as ChatMessage & { idHash: SHA256Hash };
        const isAI = this.isAIMessage(chatMessage);
        const isSystem = this.isSystemMessage(chatMessage);
        
        // Create message card
        const card = createMessageCard(
          chatMessage,
          isUser,
          isAI,
          isSystem,
          msg.creationTime || new Date()
        );
        
        newMessages.push(card);
      }
      
      // Sort messages by creation time (newest first for the internal data structure)
      newMessages.sort((a, b) => {
        const timeA = a.creationTime instanceof Date ? a.creationTime.getTime() : 0;
        const timeB = b.creationTime instanceof Date ? b.creationTime.getTime() : 0;
        return timeB - timeA;
      });
      
      // Log message count before and after refresh
      console.log(`[ChatModel] Messages before refresh: ${this._messages.length}, after refresh: ${newMessages.length}`);
      
      // Log system message positions to help diagnose display issues
      const systemMsgIdxBefore = this._messages.findIndex(m => m.isSystem);
      const systemMsgIdxAfter = newMessages.findIndex(m => m.isSystem);
      console.log(`[ChatModel] System message position: before=${systemMsgIdxBefore}, after=${systemMsgIdxAfter}`);

      // Display the newest and oldest messages for debugging
      if (newMessages.length > 0) {
        console.log(`[ChatModel] Newest message: ${newMessages[0].hash.toString().substring(0, 8)}, text="${newMessages[0].messageRef?.text?.substring(0, 50)}..."`);
        console.log(`[ChatModel] Oldest message: ${newMessages[newMessages.length-1].hash.toString().substring(0, 8)}, text="${newMessages[newMessages.length-1].messageRef?.text?.substring(0, 50)}..."`);
      }
      
      // Update the messages
      this._messages = newMessages;
      
      // Force UI updates with both events
      this.onMessagesChanged.emit();
      this.onMessagesUpdate.emit();
      
      console.log(`[ChatModel] Message refresh complete, loaded ${this._messages.length} messages`);
      
      // Debug log the most recent messages to verify
      if (this._messages.length > 0) {
        const recentMessages = this._messages.slice(0, Math.min(3, this._messages.length));
        recentMessages.forEach((msg, idx) => {
          console.log(`[ChatModel] Recent message #${idx}: ${msg.hash.toString().substring(0, 8)}, isAI=${!!msg.isAI}, text="${msg.messageRef?.text?.substring(0, 30)}..."`);
        });
      }
      
      // SAFETY CHECK: Verify message ordering after refresh
      // Ensure messages are sorted properly (newest first)
      if (this._messages.length >= 2) {
        const newest = this._messages[0];
        const second = this._messages[1];
        if (newest?.creationTime && second?.creationTime && 
            newest.creationTime < second.creationTime) {
          console.error('[ChatModel] MESSAGE ORDER ERROR: Messages are not properly sorted after refresh!');
          // Force a re-sort to fix the issue
          this._messages.sort((a, b) => {
            const timeA = a.creationTime instanceof Date ? a.creationTime.getTime() : 0;
            const timeB = b.creationTime instanceof Date ? b.creationTime.getTime() : 0;
            return timeB - timeA;
          });
          console.log('[ChatModel] Applied emergency sort to fix message order');
          
          // Re-emit events after fixing the sort
          this.onMessagesChanged.emit();
          this.onMessagesUpdate.emit();
        }
      }
    } catch (error) {
      console.error('[ChatModel] Error refreshing messages:', error);
    } finally {
      // Reset flags
      this._isLoading = false;
      this.isRefreshing = false;
      this.onLoadingStateChanged.emit(false);
    }
  }

  /**
   * Send a text message to the current topic room
   */
  async sendMessage(text: string) {
    if (!this.currentTopicRoom) {
      throw new Error('No active topic room');
    }

    if (!text) {
      throw new Error('Message text is required');
    }

    try {
      const topicId = this.currentTopicRoom.topic.id;
      console.log(`[ChatModel.sendMessage] Sending message to topic ${topicId}`);

      // Determine the proper channel owner like one.leute does
      let channelOwner: SHA256IdHash<Person> | undefined = undefined;
      
      try {
        // Get matching channel infos to determine the proper owner
        const channelInfos = await this.channelManager.getMatchingChannelInfos({channelId: topicId});
        const myPersonId = await this.leuteModel.myMainIdentity();
        
        // Use one.leute's owner priority logic:
        // 1. myPersonId (if any channel is owned by me)
        // 2. any existing owner (if not undefined) 
        // 3. undefined (meaning no owner)
        for (const channelInfo of channelInfos) {
          if (channelInfo.owner === myPersonId) {
            channelOwner = myPersonId;
            console.log(`[ChatModel.sendMessage] Using my identity as channel owner: ${myPersonId?.toString().substring(0, 8)}`);
            break;
          } else if (channelOwner === undefined) {
            channelOwner = channelInfo.owner;
            console.log(`[ChatModel.sendMessage] Using existing channel owner: ${channelInfo.owner?.toString().substring(0, 8) || 'undefined'}`);
          }
        }
        
        console.log(`[ChatModel.sendMessage] Final channel owner determined: ${channelOwner?.toString().substring(0, 8) || 'undefined'}`);
      } catch (ownerError) {
        console.warn(`[ChatModel.sendMessage] Error determining channel owner, will use undefined:`, ownerError);
        channelOwner = undefined;
      }

      // Use TopicRoom.sendMessage with the correct parameter order
      // TopicRoom.sendMessage(message, author, channelOwner)
      // - message: the text to send
      // - author: the sender (should be my main identity, not undefined)
      // - channelOwner: the channel owner (properly determined above)
      const myPersonId = await this.leuteModel.myMainIdentity();
      await this.currentTopicRoom.sendMessage(text, myPersonId, channelOwner);

      console.log(`[ChatModel.sendMessage] Message sent successfully to topic ${topicId}`);

      // Refresh messages to include the new one
      await this.refreshMessages();
      
      // Important: Directly notify the AI handler about the new message
      // This ensures the AI can respond even if channel update events don't trigger
      if (this.onAIMessage) {
        console.log(`[ChatModel.sendMessage] Directly notifying AI handler about new message`);
        try {
          // Pass both the topic ID and the message text
          await this.onAIMessage(topicId, text);
        } catch (aiError) {
          console.error(`[ChatModel.sendMessage] Error notifying AI handler:`, aiError);
          // Don't propagate this error to the UI since the message was already sent
        }
      } else {
        console.warn(`[ChatModel.sendMessage] No AI message handler registered - AI responses won't be generated`);
      }

    } catch (error) {
      console.error('[ChatModel.sendMessage] Error sending message:', error);
      throw error;
    }
  }

  /**
   * Send a message with attachments to the current topic room
   */
  async sendMessageWithAttachments(text: string, attachmentHashes: SHA256Hash[]) {
    if (!this.currentTopicRoom) {
      throw new Error('No active topic room');
    }

    try {
      const topicId = this.currentTopicRoom.topic.id;
      console.log(`[ChatModel.sendMessageWithAttachments] Sending message to topic ${topicId}`);

      // Determine the proper channel owner like one.leute does
      let channelOwner: SHA256IdHash<Person> | undefined = undefined;
      
      try {
        // Get matching channel infos to determine the proper owner
        const channelInfos = await this.channelManager.getMatchingChannelInfos({channelId: topicId});
        const myPersonId = await this.leuteModel.myMainIdentity();
        
        // Use one.leute's owner priority logic:
        // 1. myPersonId (if any channel is owned by me)
        // 2. any existing owner (if not undefined) 
        // 3. undefined (meaning no owner)
        for (const channelInfo of channelInfos) {
          if (channelInfo.owner === myPersonId) {
            channelOwner = myPersonId;
            console.log(`[ChatModel.sendMessageWithAttachments] Using my identity as channel owner: ${myPersonId?.toString().substring(0, 8)}`);
            break;
          } else if (channelOwner === undefined) {
            channelOwner = channelInfo.owner;
            console.log(`[ChatModel.sendMessageWithAttachments] Using existing channel owner: ${channelInfo.owner?.toString().substring(0, 8) || 'undefined'}`);
          }
        }
        
        console.log(`[ChatModel.sendMessageWithAttachments] Final channel owner determined: ${channelOwner?.toString().substring(0, 8) || 'undefined'}`);
      } catch (ownerError) {
        console.warn(`[ChatModel.sendMessageWithAttachments] Error determining channel owner, will use undefined:`, ownerError);
        channelOwner = undefined;
      }

      // Use TopicRoom.sendMessageWithAttachmentAsHash with the correct parameter order
      // sendMessageWithAttachmentAsHash(message, attachments, author, channelOwner)
      // - message: the text to send  
      // - attachments: array of attachment hashes
      // - author: the sender (should be my main identity)
      // - channelOwner: the channel owner (properly determined above)
      const myPersonId = await this.leuteModel.myMainIdentity();
      await this.currentTopicRoom.sendMessageWithAttachmentAsHash(
        text || '', 
        attachmentHashes || [], 
        myPersonId, // author (my main identity, not undefined)
        channelOwner // proper channel owner
      );

      console.log(`[ChatModel.sendMessageWithAttachments] Message with attachments sent successfully to topic ${topicId}`);

      // Refresh messages to include the new one
      await this.refreshMessages();

    } catch (error) {
      console.error('[ChatModel.sendMessageWithAttachments] Error sending message:', error);
      throw error;
    }
  }

  /**
   * Load the next batch of older messages for pagination
   * @param beforeTimestamp Optional timestamp to load messages before
   * @param limit Number of messages to load per batch
   */
  async loadNextBatch(beforeTimestamp?: number, limit: number = 20): Promise<boolean> {
    if (!this.currentTopicId) {
      console.warn('[ChatModel] Cannot load next batch: No current topic ID');
      return false;
    }

    console.log(`[ChatModel] Loading next batch of messages for topic ${this.currentTopicId}`);
    
    if (this._isLoading) {
      console.log('[ChatModel] Already loading messages, skipping duplicate load');
      return false;
    }
    
    try {
      this._isLoading = true;
      this.onLoadingStateChanged.emit(true);
      
      // Check if we have the aiAssistantModel reference
      if (!this.aiAssistantModel) {
        console.warn('[ChatModel] AIAssistantModel not available, falling back to regular channelManager query');
        
        // Use channelManager directly as fallback
        const messageObjects = await this.channelManager.getObjectsWithType('ChatMessage' as any, {
          channelId: this.currentTopicId,
          orderBy: Order.Descending,
          limit: limit,
          before: beforeTimestamp ? new Date(beforeTimestamp) : undefined
        } as any);
        
        console.log(`[ChatModel] Loaded ${messageObjects.length} additional messages directly from channelManager`);
        
        // Process and add these messages
        if (messageObjects.length > 0) {
          await this.refreshMessages(); // Use existing refresh logic
          return true;
        }
        
        return false;
      }
      
      // Use AIAssistantModel's loadMoreMessages method if available
      if (typeof this.aiAssistantModel.loadMoreMessages === 'function') {
        console.log(`[ChatModel] Using AIAssistantModel.loadMoreMessages for pagination`);
        
        const additionalMessages = await this.aiAssistantModel.loadMoreMessages(
          this.currentTopicId,
          beforeTimestamp,
          limit
        );
        
        console.log(`[ChatModel] Loaded ${additionalMessages.length} additional messages from AIAssistantModel`);
        
        if (additionalMessages.length > 0) {
          // Refresh messages to incorporate the new ones
          await this.refreshMessages();
          return true;
        }
        
        // No more messages
        this._hasMoreMessages = false;
        return false;
      } else {
        console.warn('[ChatModel] AIAssistantModel does not have loadMoreMessages method');
        
        // Fallback to refreshMessages
        await this.refreshMessages();
        return true;
      }
    } catch (error) {
      console.error('[ChatModel] Error loading next batch of messages:', error);
      return false;
    } finally {
      this._isLoading = false;
      this.onLoadingStateChanged.emit(false);
    }
  }

  /**
   * Check if a sender is an AI model by using AIAssistantModel
   * @param senderId - The ID of the sender to check
   * @returns true if the sender is an AI model (LLM)
   */
  public isAISender(senderId: SHA256IdHash<Person>): boolean {
    if (!senderId) {
      return false;
    }

    const senderIdStr = senderId.toString();
    
    // Check cache first
    if (this.aiSenderCache.has(senderIdStr)) {
      return this.aiSenderCache.get(senderIdStr)!;
    }
    
    let isAI = false;

    try {
      // The only definitive source of truth is AIAssistantModel.isAIContact
      if (this.aiAssistantModel && typeof this.aiAssistantModel.isAIContact === 'function') {
        try {
          console.log(`[ChatModel.isAISender] Checking sender ${senderIdStr.substring(0,10)}... via AIAssistantModel`);
          isAI = this.aiAssistantModel.isAIContact(senderId);
          if (isAI) {
            console.log(`[ChatModel.isAISender] AIAssistantModel identified sender ${senderIdStr.substring(0,10)}... as AI`);
          } else {
            console.log(`[ChatModel.isAISender] AIAssistantModel did NOT identify sender ${senderIdStr.substring(0,10)}... as AI`);
          }
        } catch (e) {
          console.error(`[ChatModel.isAISender] Error checking with AIAssistantModel for sender ${senderIdStr}:`, e);
        }
      } else {
        console.warn(`[ChatModel.isAISender] AIAssistantModel not available or isAIContact is not a function. Cannot determine if sender ${senderIdStr.substring(0,10)}... is AI.`);
      }
      
      // Cache the result before returning
      this.aiSenderCache.set(senderIdStr, isAI);
      return isAI;
    } catch (e) {
      console.error(`[ChatModel.isAISender] Uncaught error checking AI status for sender ${senderIdStr}:`, e);
      // Cache false on unexpected errors to prevent repeated failures
      this.aiSenderCache.set(senderIdStr, false);
      return false;
    }
  }

  /**
   * Check if a message is an AI message
   * @param message The message to check
   * @returns True if the message is from an AI
   * @throws Error if message missing required properties for validation
   */
  private isAIMessage(message: ChatMessage): boolean {
    if (!message) {
      throw new Error('[ChatModel] Cannot validate AI message: message is null or undefined');
    }

    const senderId = message.sender;
    if (!senderId) {
      throw new Error('[ChatModel] Cannot validate AI message: sender is missing');
    }

    // Check for AI certificate in attachments - highest priority
    if (message.attachments) {
      if (hasAICertificate(message.attachments)) {
        return true;
      }
    } else {
      console.warn(`[ChatModel] Message missing attachments property for AI validation`);
    }

    // Check for explicit isAI property
    if ((message as any).isAI === true) {
      return true;
    }

    // Check sender through AIAssistantModel if available
    try {
      // First get the AIAssistantModel from appModel
      if (this.appModel?.aiAssistantModel) {
        return this.appModel.aiAssistantModel.isAIContact(senderId);
      }
      
      // Try getting it from the instance provided directly
      if (this.aiAssistantModel) {
        return this.aiAssistantModel.isAIContact(senderId);
      }
    } catch (error) {
      console.error(`[ChatModel] Error checking if sender ${senderId} is AI:`, error);
    }

    // All validations failed
    return false;
  }

  /**
   * Check if a message is a system message
   * @param message The message to check
   * @returns True if the message is a system message
   * @throws Error if message missing required properties for validation
   */
  private isSystemMessage(message: ChatMessage): boolean {
    if (!message) {
      throw new Error('[ChatModel] Cannot validate system message: message is null or undefined');
    }

    // Check for direct isSystem property using type assertion
    if ((message as any).isSystem === true) {
      return true;
    }
    
    // Check for system certificate in attachments
    if (message.attachments) {
      if (hasSystemCertificate(message.attachments)) {
        // Set the isSystem property when certificate is found
        (message as any).isSystem = true;
        return true;
      }
    } else {
      console.warn(`[ChatModel] Message missing attachments property for system message validation`);
    }
    
    // All validations failed
    return false;
  }

  /**
   * Check if a message is from the current user
   * @param message The message to check
   * @returns True if the message is from the current user
   */
  private async isUserMessage(message: ChatMessage): Promise<boolean> {
    try {
      if (!message || !message.sender) return false;
      
      // Get current user ID
      const myId = await this.leuteModel.myMainIdentity();
      if (!myId) return false;
      
      // Check if sender matches current user
      return message.sender.toString() === myId.toString();
    } catch (error) {
      console.error('[ChatModel] Error checking if message is from user:', error);
      return false;
    }
  }

  /**
   * Process a message before adding it to the messages list
   * @param message The message to process
   * @returns The processed message
   * @throws Error if message doesn't meet required validation criteria
   */
  private async processMessage(message: ChatMessage): Promise<ProcessedMessage> {
    // Validate the message has required properties
    if (!message) {
      throw new Error('[ChatModel] Cannot process null or undefined message');
    }
    
    const senderId = message.sender;
    if (!senderId) {
      throw new Error('[ChatModel] Message is missing required sender property');
    }
    
    // Check message type classifications with strict validation
    const isUser = await this.isUserMessage(message);
    
    // These methods now throw if validation fails
    let isAI = false;
    let isSystem = false;
    
    try {
      isSystem = this.isSystemMessage(message);
    } catch (error: any) {
      console.error('[ChatModel] Error validating system message:', error);
      throw new Error(`[ChatModel] System message validation failed: ${error.message}`);
    }
    
    // Don't check for AI if already identified as system
    if (!isSystem) {
      try {
        isAI = this.isAIMessage(message);
      } catch (error: any) {
        console.error('[ChatModel] Error validating AI message:', error);
        throw new Error(`[ChatModel] AI message validation failed: ${error.message}`);
      }
    }
    
    const isDelivered = true; // For now, assume all messages are delivered
    
    // Get hash for the message (for identification)
    // Need to await the hash calculation
    const hash = await calculateHashOfObj(message);
    
    console.log(`[ChatModel] Processing message: hash=${hash.substring(0, 8)}, sender=${senderId ? senderId.substring(0, 8) : 'unknown'}, isUser=${isUser}, isAI=${isAI}, isSystem=${isSystem}`);
    
    return {
      messageRef: message,
      hash,
      isUser,
      isAI,
      isSystem,
      isDelivered
    };
  }
}
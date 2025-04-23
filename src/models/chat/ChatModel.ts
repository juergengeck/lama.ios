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
}

/**
 * ChatModel manages the chat UI state and interactions with the leute.one backend
 */
export class ChatModel {
  private currentTopicRoom: TopicRoom | null = null;
  private messages = new Map<string, ChatMessageCard[]>();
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

  // Cache for AI sender checks - optimize by using string keys
  private aiSenderCache = new Map<string, boolean>();
  
  // Logging control to prevent excessive logs for the same sender check
  private loggedSenders = new Set<string>();

  private aiAssistantModel: any;

  constructor(topicModel: TopicModel, channelManager: ChannelManager, leuteModel: LeuteModel, options: ChatModelOptions) {
    this.topicModel = topicModel;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;

    // LLMManager must be provided - fail fast if it's not
    if (!options.llmManager) {
      throw new Error('[ChatModel] LLMManager is required');
    }
    this.llmManager = options.llmManager;
    
    // Try to get the AIAssistantModel if available from the app instance
    try {
      // First check if it's directly provided in options
      if (options.aiAssistantModel) {
        this.aiAssistantModel = options.aiAssistantModel;
      } 
      // Otherwise try to get it from the global app instance (if available)
      else if (typeof (window as any).getAppModelInstance === 'function') {
        const appModel = (window as any).getAppModelInstance();
        if (appModel && appModel.getAIAssistantModel) {
          this.aiAssistantModel = appModel.getAIAssistantModel();
        }
      }
      
      if (this.aiAssistantModel) {
        console.log('[ChatModel] AIAssistantModel successfully connected');
      }
    } catch (e) {
      console.warn('[ChatModel] Could not get AIAssistantModel:', e);
    }

    // Subscribe to channel updates
    this.channelManager.onUpdated.listen((channelId, channelIdHash, channelOwner, timeOfEarliestChange) => {
      // Only refresh if we have an active topic and it matches the updated channel
      if (this.currentTopicRoom && this.currentTopicRoom.topic.channel === channelId) {
        this.refreshMessages();
      }
    });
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

      // Verify channel exists and is accessible
      // IMPORTANT: In the ONE system, the channel ID for a topic is the same as the topic ID itself
      // The channel hash (topic.channel) is different from the channel ID we need to access
      console.log(`[ChatModel] Verifying channel for topic: ${topicId}, channel hash: ${topic.channel}`);
      const channelInfo = await this.channelManager.getObjects({
        channelId: topicId
      });

      console.log(`[ChatModel] Channel info result: ${channelInfo?.length || 0} objects found`);
      
      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Channel for topic ${topicId} not found or not accessible`);
      }

      // Enter the room using the verified topic
      console.log(`[ChatModel] Calling topicModel.enterTopicRoom for: ${topicId}`);
      const room = await this.topicModel.enterTopicRoom(topicId);
      console.log(`[ChatModel] Successfully entered room for topic: ${topicId}`);
      
      // Store the current topic room
      this.currentTopicRoom = room;
      
      // Refresh messages for the newly entered room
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
   * Get messages for the current topic room
   */
  getMessages(): ChatMessageCard[] {
    if (!this.currentTopicRoom) return [];
    
    // Get messages from the map without deduplication
    const messages = this.messages.get(this.currentTopicRoom.topic.id) || [];
    console.log(`[ChatModel.getMessages] Returning ${messages.length} messages without deduplication`);
    
    return messages;
  }

  /**
   * Update the messages array from the channel
   * Triggered internally after channel updates
   */
  private async refreshMessages() {
    if (!this.currentTopicRoom) {
      console.log('[ChatModel.refreshMessages] No active topic room, skipping refresh');
      return;
    }

    try {
      if (this.isRefreshing) {
        console.log('[ChatModel.refreshMessages] Already refreshing, skipping duplicate refresh');
        return;
      }
      
      this.isRefreshing = true;
      
      // Get raw messages from the channel
      const channelMessages = await this.channelManager.getObjectsWithType('ChatMessage', {
        channelId: this.currentTopicRoom.topic.id,
        orderBy: Order.Ascending // Get oldest first for normal display
      });
      
      console.log(`[ChatModel.refreshMessages] Retrieved ${channelMessages.length} messages from channel`);
      
      // Get the current user ID for message classification
      const myId = await this.leuteModel.myMainIdentity();
      console.log(`[ChatModel.refreshMessages] Current user ID: ${myId ? myId.toString() : 'unknown'}`);
      
      // Log some messages for debugging (just the first 5)
      if (channelMessages.length > 0) {
        channelMessages.slice(0, 5).forEach((msg, idx) => {
          if (msg.channelEntryHash && msg.data?.text) {
            const hashStr = msg.channelEntryHash.toString();
            const textPreview = msg.data.text.substring(0, 20) + (msg.data.text.length > 20 ? '...' : '');
            const senderStr = msg.data.sender?.toString() || '';
            console.log(`[ChatModel.refreshMessages] Message #${idx}: hash=${hashStr.substring(0, 10)}..., text=${textPreview}, sender=${senderStr.substring(0, 10)}...`);
          }
        });
      }
      
      // First collect basic message info
      const topicId = this.currentTopicRoom.topic.id;
      const existingMessagesCount = this.messages.get(topicId)?.length || 0;
      const isInitialLoad = existingMessagesCount === 0;
      
      // Define interface for user message tracking
      interface UserMessage {
        hash: string;
        content: string;
      }
      
      // Only process the MOST RECENT user message for AI response
      let mostRecentUserMessage: UserMessage | null = null;
      
      // Pre-cache sender information to reduce isAISender calls
      const senderCache = new Map<string, boolean>();
      
      // Pre-compute message cards for all messages
      const messageCards = channelMessages.map(msg => {
        // Skip messages without proper data
        if (!msg.channelEntryHash || !msg.data || !msg.data.text) {
          return null;
        }
        
        const hashStr = msg.channelEntryHash.toString();
        const content = msg.data.text || '';
        const senderId = msg.data.sender;
        const senderStr = senderId?.toString() || '';
        const isFromCurrentUser = myId && senderStr === myId.toString();
        
        // Determine message type
        const isSystemMessage = content.startsWith('[SYSTEM]') || content.startsWith('System:');
        const isUserMessage = isFromCurrentUser && !isSystemMessage;
        
        // Check if this is an AI message (cache checks for better performance)
        let isAIMessage = false;
        if (senderId) {
          const senderIdStr = senderId.toString();
          if (senderCache.has(senderIdStr)) {
            isAIMessage = senderCache.get(senderIdStr)!;
          } else {
            isAIMessage = this.isAISender(senderId);
            senderCache.set(senderIdStr, isAIMessage);
          }
        }
        
        // Track the most recent user message that's not from the AI
        if (isUserMessage && !isAIMessage && !this.processedUserMessages.has(hashStr) && !isSystemMessage) {
          mostRecentUserMessage = {
            hash: hashStr,
            content: content
          } as UserMessage;
        }
        
        // Create and return the message card using the shared function
        return createMessageCard(
          { ...msg.data, idHash: ensureHash(msg.channelEntryHash) },
          isUserMessage,
          isAIMessage,
          isSystemMessage,
          msg.creationTime || new Date()
        );
      }).filter(Boolean) as ChatMessageCard[];
      
      // Update messages map
      this.messages.set(topicId, messageCards);
      
      // Process only the most recent user message for AI response
      if (mostRecentUserMessage && this.onAIMessage && !isInitialLoad) {
        // Add to processed set to avoid duplicate AI triggers
        this.processedUserMessages.add(mostRecentUserMessage.hash);
        
        // Create the request object
        const request = {
          topicId: this.currentTopicRoom.topic.id,
          content: mostRecentUserMessage.content
        };
        
        // Add to queue and process
        this.enqueueAIRequest(request);
      }
      
      // Notify subscribers of update
      this.onMessagesUpdate.emit();
    } catch (error) {
      console.error('[ChatModel.refreshMessages] Error refreshing messages:', error);
    } finally {
      this.isRefreshing = false;
    }
  }

  /**
   * Enqueue an AI request for processing
   * @param request The request to enqueue
   */
  private enqueueAIRequest(request: {topicId: string, content: string}): void {
    // For the same topic, only keep the most recent request
    this.pendingAIRequests = this.pendingAIRequests.filter(req => req.topicId !== request.topicId);
    
    // Add the new request to the end of the queue
    this.pendingAIRequests.push(request);
    console.log(`[ChatModel] Enqueued AI request for topic ${request.topicId}, queue length: ${this.pendingAIRequests.length}`);
    
    // Start processing the queue if not already processing
    if (!this.isProcessingAIRequest) {
      this.processNextAIRequest();
    }
  }
  
  /**
   * Process the next AI request in the queue
   */
  private async processNextAIRequest(): Promise<void> {
    // If no handler or no requests, exit
    if (!this.onAIMessage || this.pendingAIRequests.length === 0) {
      this.isProcessingAIRequest = false;
      return;
    }
    
    this.isProcessingAIRequest = true;
    
    // Get the next request
    const request = this.pendingAIRequests.shift()!;
    
    try {
      console.log(`[ChatModel] Processing AI request for topic ${request.topicId}: "${request.content.substring(0, 20)}..."`);
      await this.onAIMessage(request.topicId, request.content);
    } catch (error) {
      console.error('[ChatModel] Error processing AI request:', error);
    } finally {
      // Process the next request
      if (this.pendingAIRequests.length > 0) {
        this.processNextAIRequest();
      } else {
        this.isProcessingAIRequest = false;
      }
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
      // Get current user ID
      const myId = await this.leuteModel.myMainIdentity();
      if (!myId) {
        throw new Error('No user identity available');
      }

      // Create message object
      const message: ChatMessage = {
        $type$: 'ChatMessage',
        text,
        sender: myId,
        attachments: []
      };

      // Send to channel
      await this.channelManager.postToChannel(
        this.currentTopicRoom.topic.id,
        message,
        undefined, // channelOwner
        undefined, // metadata
        myId // author
      );

      // Refresh messages to include the new one
      await this.refreshMessages();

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

    if (!text) {
      throw new Error('Message text is required');
    }

    try {
      // Get current user ID
      const myId = await this.leuteModel.myMainIdentity();
      if (!myId) {
        throw new Error('No user identity available');
      }

      // Create message object
      const message: ChatMessage = {
        $type$: 'ChatMessage',
        text,
        sender: myId,
        attachments: attachmentHashes
      };

      // Send to channel
      await this.channelManager.postToChannel(
        this.currentTopicRoom.topic.id,
        message,
        undefined, // channelOwner
        undefined, // metadata
        myId // author
      );

      // Refresh messages to include the new one
      await this.refreshMessages();

    } catch (error) {
      console.error('[ChatModel.sendMessageWithAttachments] Error sending message:', error);
      throw error;
    }
  }

  /**
   * Check if a sender is an AI model
   * @param senderId - The ID of the sender to check
   * @returns true if the sender is an AI model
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
      // Check #1 - Our primary method using LLMManager
      try {
        const models = Array.from(this.llmManager['models'].values());
        
        // Only check if the sender matches a model's personId - nothing else
        const matchingModel = models.find(model => 
          model.personId && model.personId.toString() === senderIdStr
        );
        
        if (matchingModel) {
          console.log(`[ChatModel.isAISender] Found matching LLM personId: ${matchingModel.name}`);
          isAI = true;
        }
      } catch (e) {
        console.error('[ChatModel.isAISender] Error checking LLM models:', e);
      }
      
      // Check #2 - Use AIAssistantModel if available and primary check failed
      if (!isAI && this.aiAssistantModel && typeof this.aiAssistantModel.isAIContact === 'function') {
        try {
          isAI = this.aiAssistantModel.isAIContact(senderId);
          if (isAI) {
            console.log(`[ChatModel.isAISender] AIAssistantModel identified sender as AI`);
          }
        } catch (e) {
          console.error('[ChatModel.isAISender] Error checking with AIAssistantModel:', e);
        }
      }
      
      // Cache the result before returning
      this.aiSenderCache.set(senderIdStr, isAI);
      return isAI;
    } catch (e) {
      console.error('[ChatModel.isAISender] Uncaught error checking AI status:', e);
      this.aiSenderCache.set(senderIdStr, false);
      return false;
    }
  }
} 
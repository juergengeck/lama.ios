import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureHash } from '@refinio/one.core/lib/util/type-checks.js';
import { createMessageCard } from './transformers';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessageCard } from './types';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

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

  constructor(topicModel: TopicModel, channelManager: ChannelManager, leuteModel: LeuteModel) {
    this.topicModel = topicModel;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;

    // Subscribe to channel updates
    this.channelManager.onUpdated(() => this.refreshMessages());
  }

  /**
   * Register a callback to handle AI messages
   * This should be called by AppModel to connect ChatModel with AIAssistantModel
   */
  registerAIMessageHandler(callback: (topicId: string, message: string) => void): void {
    console.log('[ChatModel] Registering AI message handler');
    this.onAIMessage = callback;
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
      console.log(`[ChatModel] Verifying channel for topic: ${topicId}, channel: ${topic.channel}`);
      const channelInfo = await this.channelManager.getObjects({
        channelInfoIdHash: topic.channel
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
    return this.messages.get(this.currentTopicRoom.topic.id) || [];
  }

  /**
   * Update the messages array from the channel
   * Triggered internally after channel updates
   */
  private async refreshMessages() {
    console.log('[ChatModel.refreshMessages] Starting message refresh');
    
    if (!this.currentTopicRoom) {
      console.log('[ChatModel.refreshMessages] No active topic room, skipping refresh');
      return;
    }

    // First get raw messages from the channel
    try {
      // Get messages from channel manager since topicRoom.getMessages() doesn't exist
      const channelMessages = await this.channelManager.getObjectsWithType('ChatMessage', {
        channelId: this.currentTopicRoom.topic.id,
        orderBy: Order.Ascending // Get oldest first for normal display
      });
      
      console.log(`[ChatModel.refreshMessages] Retrieved ${channelMessages.length} raw messages from channel`);
      
      // Get the current user ID for message classification
      const myId = await this.leuteModel.myMainIdentity();
      console.log(`[ChatModel.refreshMessages] Current user ID: ${myId ? myId.toString() : 'unknown'}`);
      
      // Debug all sender IDs to identify patterns
      const senderIds = new Set<string>();
      channelMessages.forEach(msg => {
        if (msg.data?.sender) {
          senderIds.add(msg.data.sender.toString());
        }
      });
      
      console.log('[ChatModel.refreshMessages] Found unique sender IDs:', Array.from(senderIds));
      
      // Transform raw messages to UI format
      const messages = channelMessages.map(msg => {
        // Verify message data has required fields
        if (!msg.data || !msg.data.sender) {
          console.error(`[ChatModel.refreshMessages] Invalid message data:`, JSON.stringify(msg));
          // Create placeholder for invalid messages to prevent errors
          const errorMessage: ChatMessage = {
            $type$: 'ChatMessage',
            text: 'Error: Invalid message format',
            sender: myId || msg.data?.sender,
            attachments: []
          };
          return createMessageCard(
            { ...errorMessage, idHash: ensureHash(msg.channelEntryHash || `error-${Date.now()}`) },
            false,
            false,
            true,
            msg.creationTime || new Date()
          );
        }
        
        // Get full sender ID for detailed logging
        const senderId = msg.data.sender.toString();
        
        // For system message recognition, check content patterns
        const isSystemMessage = 
          msg.data.text?.startsWith('Chat initialized') ||
          msg.data.text?.startsWith('Topic created') ||
          msg.data.text?.startsWith('System:');
        
        // Check if message's sender is the current user
        const isFromCurrentUser = myId && senderId === myId.toString();
        
        // Determine message type based on sender ID - not content
        let isUserMessage = isFromCurrentUser && !isSystemMessage;
        
        // An AI message is one that's not from the current user and not a system message
        // Or explicitly has a sender ID that belongs to an LLM model
        let isAIMessage = !isFromCurrentUser && !isSystemMessage;
        
        // Log detailed message classification
        console.log(`[ChatModel.refreshMessages] Message classification:`, {
          text: msg.data.text?.substring(0, 30) + (msg.data.text?.length > 30 ? '...' : ''),
          sender: senderId,
          isFromCurrentUser,
          isSystemMessage,
          isUserMessage,
          isAIMessage
        });
        
        // Create properly formatted message with required fields mapped correctly
        const chatMessage: ChatMessage = {
          $type$: 'ChatMessage',
          text: msg.data.text || '',
          sender: msg.data.sender,
          attachments: msg.data.attachments || []
        };
        
        return createMessageCard(
          { ...chatMessage, idHash: ensureHash(msg.channelEntryHash) },
          isUserMessage,  // User messages are from the current user and not system messages
          isAIMessage,    // AI messages are not from the current user and not system messages
          isSystemMessage,
          msg.creationTime || new Date()
        );
      });

      // Store messages in map
      this.messages.set(this.currentTopicRoom.topic.id, messages);
      
      // Notify listeners
      this.onMessagesUpdate.emit();
      
      // Process user messages that need AI responses
      if (this.onAIMessage) {
        // Get latest message
        const latestMessage = messages[messages.length - 1];
        // If the latest message is from the user and not a system message, trigger AI processing
        if (latestMessage && latestMessage.isUser && !latestMessage.isSystem) {
          console.log(`[ChatModel.refreshMessages] User message detected, triggering AI response for: ${latestMessage.messageRef?.text?.substring(0, 30)}...`);
          this.onAIMessage(this.currentTopicRoom!.topic.id, latestMessage.messageRef?.text || '');
        }
      }
    } catch (error) {
      console.error('[ChatModel.refreshMessages] Error refreshing messages:', error);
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
} 
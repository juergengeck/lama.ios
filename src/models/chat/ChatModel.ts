import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { transformToOneMessage, transformToUIMessage, type UIMessage } from './transformers';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

/**
 * ChatModel manages the chat UI state and interactions with the leute.one backend
 */
export class ChatModel {
  private currentTopicRoom: TopicRoom | null = null;
  private messages = new Map<string, UIMessage[]>();
  private topicModel: TopicModel;
  private channelManager: ChannelManager;
  private leuteModel: LeuteModel;
  public onMessagesUpdate = new OEvent<() => void>();

  constructor(topicModel: TopicModel, channelManager: ChannelManager, leuteModel: LeuteModel) {
    this.topicModel = topicModel;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;

    // Subscribe to channel updates
    this.channelManager.onUpdated(() => this.refreshMessages());
  }

  /**
   * Enter a topic room to start chatting
   */
  async enterTopicRoom(topicId: string) {
    this.currentTopicRoom = await this.topicModel.enterTopicRoom(topicId);
    await this.refreshMessages();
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
  getMessages(): UIMessage[] {
    if (!this.currentTopicRoom) return [];
    return this.messages.get(this.currentTopicRoom.topic.id) || [];
  }

  /**
   * Send a message in the current topic room
   * Updates UI immediately and persists asynchronously
   */
  async sendMessage(text: string) {
    if (!this.currentTopicRoom || !text.trim()) return;

    const myId = await this.leuteModel.myMainIdentity();
    const topicId = this.currentTopicRoom.topic.id;
    const timestamp = Date.now();

    // Create temporary message for UI
    const tempMessage: UIMessage = {
      $type$: 'ChatMessage',
      hash: `temp-${timestamp}`,
      authorIdHash: myId,
      timestamp,
      content: text.trim(),
      text: text.trim(),
      sender: myId,
      isUser: true,
      isMarkdown: false,
      status: 'sending'
    };

    // Update UI immediately
    const currentMessages = this.messages.get(topicId) || [];
    this.messages.set(topicId, [...currentMessages, tempMessage]);
    this.onMessagesUpdate.emit();

    try {
      // Persist message asynchronously
      await this.currentTopicRoom.sendMessage(text.trim(), myId);
      
      // Update temp message status
      const updatedMessages = this.messages.get(topicId) || [];
      const messageIndex = updatedMessages.findIndex(m => m.hash === tempMessage.hash);
      if (messageIndex !== -1) {
        updatedMessages[messageIndex] = {
          ...updatedMessages[messageIndex],
          status: 'sent'
        };
        this.messages.set(topicId, updatedMessages);
        this.onMessagesUpdate.emit();
      }

      // Refresh messages to get server-assigned IDs and timestamps
      await this.refreshMessages();
    } catch (error) {
      // Update temp message to show error
      const updatedMessages = this.messages.get(topicId) || [];
      const messageIndex = updatedMessages.findIndex(m => m.hash === tempMessage.hash);
      if (messageIndex !== -1) {
        updatedMessages[messageIndex] = {
          ...updatedMessages[messageIndex],
          status: 'error'
        };
        this.messages.set(topicId, updatedMessages);
        this.onMessagesUpdate.emit();
      }
      throw error;
    }
  }

  /**
   * Send a message with attachments in the current topic room
   * Updates UI immediately and persists asynchronously
   */
  async sendMessageWithAttachments(text: string, attachmentHashes: SHA256Hash[]) {
    if (!this.currentTopicRoom) return;

    const myId = await this.leuteModel.myMainIdentity();
    const topicId = this.currentTopicRoom.topic.id;
    const timestamp = Date.now();

    // Create temporary message for UI
    const tempMessage: UIMessage = {
      $type$: 'ChatMessage',
      hash: `temp-${timestamp}`,
      authorIdHash: myId,
      timestamp,
      content: text.trim(),
      text: text.trim(),
      sender: myId,
      attachments: attachmentHashes,
      isUser: true,
      isMarkdown: false,
      status: 'sending'
    };

    // Update UI immediately
    const currentMessages = this.messages.get(topicId) || [];
    this.messages.set(topicId, [...currentMessages, tempMessage]);
    this.onMessagesUpdate.emit();

    try {
      // Persist message asynchronously
      await this.currentTopicRoom.sendMessageWithAttachmentAsHash(text.trim(), attachmentHashes, myId);
      
      // Update temp message status
      const updatedMessages = this.messages.get(topicId) || [];
      const messageIndex = updatedMessages.findIndex(m => m.hash === tempMessage.hash);
      if (messageIndex !== -1) {
        updatedMessages[messageIndex] = {
          ...updatedMessages[messageIndex],
          status: 'sent'
        };
        this.messages.set(topicId, updatedMessages);
        this.onMessagesUpdate.emit();
      }

      // Refresh messages to get server-assigned IDs and timestamps
      await this.refreshMessages();
    } catch (error) {
      // Update temp message to show error
      const updatedMessages = this.messages.get(topicId) || [];
      const messageIndex = updatedMessages.findIndex(m => m.hash === tempMessage.hash);
      if (messageIndex !== -1) {
        updatedMessages[messageIndex] = {
          ...updatedMessages[messageIndex],
          status: 'error'
        };
        this.messages.set(topicId, updatedMessages);
        this.onMessagesUpdate.emit();
      }
      throw error;
    }
  }

  /**
   * Refresh messages for the current topic room
   */
  private async refreshMessages() {
    if (!this.currentTopicRoom) return;

    const messages = await this.currentTopicRoom.retrieveAllMessages();
    const myId = await this.leuteModel.myMainIdentity();

    // Keep temporary messages that haven't been synced yet
    const currentMessages = this.messages.get(this.currentTopicRoom.topic.id) || [];
    const tempMessages = currentMessages.filter(m => m.hash.startsWith('temp-'));

    // Combine server messages with temp messages
    this.messages.set(
      this.currentTopicRoom.topic.id,
      [
        ...messages.map(msg => transformToUIMessage(msg.data, myId)),
        ...tempMessages
      ].sort((a, b) => a.timestamp - b.timestamp)
    );
    this.onMessagesUpdate.emit();
  }
} 
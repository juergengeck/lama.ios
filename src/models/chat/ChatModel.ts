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
   * Enter a topic room using content-addressed storage pattern
   */
  async enterTopicRoom(topicId: string): Promise<TopicRoom> {
    if (!topicId) {
      throw new Error('Topic ID is required');
    }

    try {
      // First get the topic hash using the ID
      const topicHash = await this.topicModel.topics.queryHashById(topicId);
      if (!topicHash) {
        throw new Error(`Topic ${topicId} not found`);
      }

      // Get the topic object using the hash
      const topic = await this.topicModel.topics.queryById(topicId);
      if (!topic) {
        throw new Error(`Topic ${topicId} data not found`);
      }

      // Verify channel exists and is accessible
      const channelInfo = await this.channelManager.getObjects({
        channelInfoIdHash: topic.channel
      });

      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Channel for topic ${topicId} not found or not accessible`);
      }

      // Enter the room using the verified topic
      return await this.topicModel.enterTopicRoom(topicId);
    } catch (error) {
      console.error(`Error entering topic room ${topicId}:`, error);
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
  getMessages(): UIMessage[] {
    if (!this.currentTopicRoom) return [];
    return this.messages.get(this.currentTopicRoom.topic.id) || [];
  }

  /**
   * Send a message in the current topic room
   * @throws Error if topic room is not initialized or message sending fails
   */
  async sendMessage(text: string) {
    if (!this.currentTopicRoom) {
      throw new Error('No active topic room. Please enter a topic room before sending messages.');
    }

    if (!text.trim()) {
      throw new Error('Message cannot be empty');
    }

    try {
      const myId = await this.leuteModel.myMainIdentity();
      await this.currentTopicRoom.sendMessage(text.trim(), myId);
      await this.refreshMessages();
    } catch (error) {
      console.error('Failed to send message:', error);
      throw new Error('Failed to send message: ' + (error instanceof Error ? error.message : 'Unknown error'));
    }
  }

  /**
   * Send a message with attachments in the current topic room
   * @throws Error if topic room is not initialized or message sending fails
   */
  async sendMessageWithAttachments(text: string, attachmentHashes: SHA256Hash[]) {
    if (!this.currentTopicRoom) {
      throw new Error('No active topic room. Please enter a topic room before sending messages.');
    }

    if (!attachmentHashes.length && !text.trim()) {
      throw new Error('Message and attachments cannot both be empty');
    }

    try {
      const myId = await this.leuteModel.myMainIdentity();
      await this.currentTopicRoom.sendMessageWithAttachmentAsHash(text.trim(), attachmentHashes, myId);
      await this.refreshMessages();
    } catch (error) {
      console.error('Failed to send message with attachments:', error);
      throw new Error('Failed to send message with attachments: ' + (error instanceof Error ? error.message : 'Unknown error'));
    }
  }

  /**
   * Refresh messages for the current topic room
   */
  private async refreshMessages() {
    if (!this.currentTopicRoom) return;

    const messages = await this.currentTopicRoom.retrieveAllMessages();
    const myId = await this.leuteModel.myMainIdentity();

    this.messages.set(
      this.currentTopicRoom.topic.id,
      messages.map(msg => transformToUIMessage(msg.data, myId))
    );
    this.onMessagesUpdate.emit();
  }
} 
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIAssistantTopic, AIProviderConfig, AISummaryConfig } from '../types/ai.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'

const DEFAULT_SUMMARY_CONFIG: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
}

/**
 * Model for managing AI assistant functionality
 * Coordinates between different AI providers and manages summaries
 */
export class AIAssistantModel {
  private topicModel: TopicModel
  private leuteModel: LeuteModel
  private currentRoom?: TopicRoom
  private currentTopic?: AIAssistantTopic

  constructor(topicModel: TopicModel, leuteModel: LeuteModel) {
    this.topicModel = topicModel
    this.leuteModel = leuteModel
  }

  async createNewTopic(name: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    return topic.id
  }

  async enterTopicRoom(topicId: string): Promise<void> {
    this.currentRoom = await this.topicModel.enterTopicRoom(topicId)
    this.currentTopic = this.currentRoom.topic as AIAssistantTopic
  }

  async addMessage(message: ChatMessage): Promise<void> {
    if (!this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }
    await this.currentRoom.sendMessage(message.text)
  }

  async updateMessage(message: ChatMessage): Promise<void> {
    // Not supported in TopicRoom
    throw new Error('Message updates not supported')
  }

  async deleteMessage(messageId: string): Promise<void> {
    // Not supported in TopicRoom  
    throw new Error('Message deletion not supported')
  }

  getEnabledAIProvider(): string | undefined {
    if (!this.currentTopic) {
      throw new Error('Must enter a topic room first')
    }
    return this.currentTopic.aiProviders
      .find(config => config.enabled)?.id
  }
} 
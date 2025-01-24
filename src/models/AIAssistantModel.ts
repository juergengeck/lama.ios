import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIAssistantTopic, AIProviderConfig, AISummaryConfig, LocalAITopic } from '../types/ai.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'

const DEFAULT_SUMMARY_CONFIG: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
}

const DEFAULT_LOCAL_CONFIG: AIProviderConfig = {
  id: 'local',
  name: 'Local LLM',
  enabled: false,
  settings: {
    modelPath: '',
    threads: 4,
    batchSize: 512,
    temperature: 0.7
  },
  lastUpdated: Date.now()
}

const DEFAULT_CLOUD_CONFIG: AIProviderConfig = {
  id: 'cloud',
  name: 'Cloud LLM',
  enabled: false,
  settings: {
    endpoint: '',
    maxTokens: 2048,
    temperature: 0.7,
    apiKey: ''
  },
  lastUpdated: Date.now()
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

  /**
   * Get the configuration for a specific AI provider
   */
  getProviderConfig(providerId: string): AIProviderConfig | undefined {
    if (!this.currentTopic) {
      throw new Error('Must enter a topic room first')
    }
    return this.currentTopic.aiProviders
      .find(config => config.id === providerId)
  }

  /**
   * Update the configuration for a specific AI provider
   */
  async updateProviderConfig(providerId: string, config: Partial<AIProviderConfig>): Promise<void> {
    if (!this.currentTopic || !this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }

    const index = this.currentTopic.aiProviders
      .findIndex(c => c.id === providerId)

    if (index === -1) {
      // Add new provider if it doesn't exist
      const defaultConfig = providerId === 'local' 
        ? DEFAULT_LOCAL_CONFIG 
        : DEFAULT_CLOUD_CONFIG

      this.currentTopic.aiProviders.push({
        ...defaultConfig,
        ...config,
        lastUpdated: Date.now()
      })
    } else {
      // Update existing provider
      this.currentTopic.aiProviders[index] = {
        ...this.currentTopic.aiProviders[index],
        ...config,
        settings: {
          ...this.currentTopic.aiProviders[index].settings,
          ...config.settings
        },
        lastUpdated: Date.now()
      }
    }

    // Save changes by sending a message with the updated config
    await this.currentRoom.sendMessage(
      JSON.stringify({
        type: 'ai-config-update',
        providerId,
        config: this.currentTopic.aiProviders[index]
      })
    )
  }

  /**
   * Enable or disable a specific AI provider
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    if (!this.currentTopic || !this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }

    // If enabling this provider, disable others
    if (enabled) {
      this.currentTopic.aiProviders = this.currentTopic.aiProviders.map(config => ({
        ...config,
        enabled: config.id === providerId,
        lastUpdated: Date.now()
      }))
    } else {
      // Just disable the specified provider
      const index = this.currentTopic.aiProviders
        .findIndex(c => c.id === providerId)
      
      if (index !== -1) {
        this.currentTopic.aiProviders[index] = {
          ...this.currentTopic.aiProviders[index],
          enabled: false,
          lastUpdated: Date.now()
        }
      }
    }

    // Save changes by sending a message with the updated config
    await this.currentRoom.sendMessage(
      JSON.stringify({
        type: 'ai-config-update',
        providerId,
        enabled
      })
    )
  }

  /**
   * Create a new local AI topic with the specified model
   */
  async createLocalAITopic(name: string, modelPath: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    
    // Initialize the topic with local AI configuration
    await this.currentRoom?.sendMessage(
      JSON.stringify({
        type: 'local-ai-init',
        model: {
          name: name.split('/').pop() || 'unknown',
          version: '1.0',
          path: modelPath
        },
        inference: {
          threads: 4,
          batchSize: 512,
          temperature: 0.7
        },
        capabilities: ['chat', 'completion']
      })
    )

    return topic.id
  }
} 
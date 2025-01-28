import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIAssistantTopic, AIProviderConfig, AISummaryConfig, LocalAITopic, LocalAISettings, CloudAISettings } from '../types/ai.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Person, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import { BlobDescriptorRecipe } from '@refinio/one.models/lib/recipes/BlobRecipes.js'
import type { AIProcessingStatus, AIResponse, LocalAIConfig } from '../recipes/AIRecipes.js'
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js'
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js'
import { LlamaModel } from './ai/LlamaModel';
import type { GenerateParams, GenerateResult } from './ai/types';
import { ModelManager } from './ai/ModelManager';

interface MessageData {
  sender: string
  text: string
}

const DEFAULT_SUMMARY_CONFIG: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
}

const DEFAULT_LOCAL_CONFIG: AIProviderConfig = {
  $type$: 'AIProviderConfig',
  id: 'local',
  name: 'Local AI',
  enabled: false,
  settings: {
    threads: 4,
    batchSize: 512,
    temperature: 0.7
  },
  lastUpdated: Date.now(),
  rule: []
}

const DEFAULT_CLOUD_CONFIG: AIProviderConfig = {
  $type$: 'AIProviderConfig',
  id: 'cloud',
  name: 'Cloud AI',
  enabled: false,
  settings: {
    endpoint: 'https://api.anthropic.com/v1',
    maxTokens: 1024,
    temperature: 0.7,
    apiKey: ''
  },
  lastUpdated: Date.now(),
  rule: []
}

/**
 * Model for managing AI assistant functionality
 * Coordinates between different AI providers and manages summaries
 */
export class AIAssistantModel {
  private topicModel: TopicModel
  private leuteModel: LeuteModel
  private channelManager: ChannelManager
  private currentRoom?: TopicRoom
  private currentTopic?: AIAssistantTopic
  private myPersonId?: SHA256IdHash<Person>
  private unsubscribe?: () => void
  private llamaInstance?: LlamaModel

  constructor(topicModel: TopicModel, leuteModel: LeuteModel, channelManager: ChannelManager) {
    this.topicModel = topicModel
    this.leuteModel = leuteModel
    this.channelManager = channelManager
  }

  private isLocalSettings(settings: LocalAISettings | CloudAISettings): settings is LocalAISettings {
    return 'modelBlobHash' in settings && 'threads' in settings && 'batchSize' in settings
  }

  private isCloudSettings(settings: LocalAISettings | CloudAISettings): settings is CloudAISettings {
    return 'endpoint' in settings && 'apiKey' in settings && 'maxTokens' in settings
  }

  private async initializeLlama(settings: LocalAISettings): Promise<void> {
    if (!settings.modelBlobHash) {
      throw new Error('Model blob hash is required for local AI')
    }

    this.llamaInstance = new LlamaModel(settings.modelBlobHash as SHA256Hash<BLOB>)
    await this.llamaInstance.initialize()
  }

  private getLocalAISettings(): LocalAISettings | undefined {
    const config = this.getProviderConfig('local')
    if (!config?.enabled || !config.settings || !this.isLocalSettings(config.settings)) return undefined
    return config.settings
  }

  async processLocalMessage(message: MessageData): Promise<AIResponse> {
    if (!this.llamaInstance) {
      throw new Error('Local AI not initialized')
    }

    const startTime = Date.now()

    try {
      const params: GenerateParams = {
        input: message.text,
        maxTokens: 1024,
        temperature: 0.7,
        topP: 0.95,
        stream: true
      }

      const result = await this.llamaInstance.generate(params)

      return {
        $type$: 'AIResponse',
        messageId: Date.now().toString(),
        provider: 'local',
        model: 'llama.rn',
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      }
    } catch (error) {
      throw error
    }
  }

  /**
   * Store a model file in ONE's blob storage and update provider config
   */
  async storeModel(modelBuffer: ArrayBuffer): Promise<void> {
    const { hash: modelBlobHash } = await storeArrayBufferAsBlob(modelBuffer)
    
    // Update provider config with new model hash
    const config = this.getProviderConfig('local')
    if (config && this.isLocalSettings(config.settings)) {
      await this.updateProviderConfig('local', {
        settings: {
          ...config.settings,
          modelBlobHash
        }
      })
    }
  }

  async createNewTopic(name: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    return topic.id
  }

  async enterTopicRoom(topicId: string): Promise<void> {
    // Get our person ID if not already set
    if (!this.myPersonId) {
      const me = await this.leuteModel.me()
      this.myPersonId = await me.mainIdentity()
    }

    // Clean up previous subscription
    if (this.unsubscribe) {
      this.unsubscribe()
    }

    // Enter the room
    this.currentRoom = await this.topicModel.enterTopicRoom(topicId)
    this.currentTopic = this.currentRoom.topic as AIAssistantTopic

    // Subscribe to new messages
    this.unsubscribe = this.channelManager.onUpdated(() => {
      this.handleNewMessage(topicId)
    })

    // Initial message check
    await this.handleNewMessage(topicId)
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
    if (!this.currentTopic || !this.currentRoom || !this.myPersonId) {
      throw new Error('Must enter a topic room first')
    }

    const index = this.currentTopic.aiProviders
      .findIndex(c => c.id === providerId)

    let providerConfig: AIProviderConfig
    if (index === -1) {
      // Add new provider if it doesn't exist
      const defaultConfig = providerId === 'local' 
        ? DEFAULT_LOCAL_CONFIG 
        : DEFAULT_CLOUD_CONFIG

      const { $type$, ...configWithoutType } = config
      providerConfig = {
        ...defaultConfig,
        ...configWithoutType,
        lastUpdated: Date.now()
      }
      this.currentTopic.aiProviders.push(providerConfig)
    } else {
      // Update existing provider
      const { $type$, ...configWithoutType } = config
      const { $type$: _, ...existingWithoutType } = this.currentTopic.aiProviders[index]
      providerConfig = {
        $type$: 'AIProviderConfig',
        ...existingWithoutType,
        ...configWithoutType,
        settings: {
          ...existingWithoutType.settings,
          ...configWithoutType.settings
        },
        lastUpdated: Date.now(),
        rule: []
      }
      this.currentTopic.aiProviders[index] = providerConfig
    }

    // Store and send updated config
    const { hash: configHash } = await storeUnversionedObject(providerConfig)
    await this.currentRoom.sendMessageWithAttachmentAsHash(
      `Updated ${providerConfig.name} configuration`,
      [configHash],
      this.myPersonId
    )
  }

  /**
   * Enable or disable a specific AI provider
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    if (!this.currentTopic || !this.currentRoom || !this.myPersonId) {
      throw new Error('Must enter a topic room first')
    }

    // If enabling local provider, check if we have any models
    if (enabled && providerId === 'local') {
      const modelManager = new ModelManager();
      const models = await modelManager.listModels();
      if (models.length === 0) {
        throw new Error('No local models available. Please download a model in Settings first.');
      }
    }

    // If enabling this provider, disable others
    const updatedProviders = enabled
      ? this.currentTopic.aiProviders.map(config => {
          const { $type$: _, ...configWithoutType } = config
          const newConfig: AIProviderConfig = {
            $type$: 'AIProviderConfig',
            ...configWithoutType,
            enabled: config.id === providerId,
            lastUpdated: Date.now(),
            rule: []
          }
          return newConfig
        })
      : this.currentTopic.aiProviders.map(config => {
          if (config.id !== providerId) return config
          const { $type$: _, ...configWithoutType } = config
          const newConfig: AIProviderConfig = {
            $type$: 'AIProviderConfig',
            ...configWithoutType,
            enabled: false,
            lastUpdated: Date.now(),
            rule: []
          }
          return newConfig
        })

    // Store and send updated configs
    const configHashes = await Promise.all(
      updatedProviders.map(config => storeUnversionedObject(config))
    )

    await this.currentRoom.sendMessageWithAttachmentAsHash(
      enabled 
        ? `Enabled ${providerId} provider`
        : `Disabled ${providerId} provider`,
      configHashes.map(result => result.hash),
      this.myPersonId
    )

    this.currentTopic.aiProviders = updatedProviders
  }

  /**
   * Handle a message using the local LLM provider
   */
  private async handleLocalMessage(message: ObjectData<ChatMessage>, settings: LocalAISettings): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    if (!settings.modelBlobHash) {
      throw new Error('Model blob hash is required for local AI')
    }

    // Initialize Llama if needed
    if (!this.llamaInstance) {
      await this.initializeLlama(settings)
    }

    // Create and store processing status
    const processingStatus: AIProcessingStatus = {
      $type$: 'AIProcessingStatus',
      messageId: message.channelEntryHash,
      provider: 'local',
      startTime: Date.now()
    }

    const { hash: processingHash } = await storeUnversionedObject(processingStatus)
    await this.currentRoom.sendMessageWithAttachmentAsHash(
      'Processing message...',
      [processingHash],
      this.myPersonId
    )

    try {
      const startTime = Date.now()
      const params: GenerateParams = {
        input: message.data.text,
        temperature: settings.temperature || 0.7
      }
      const result = await this.llamaInstance!.generate(params)

      // Create and store AI response
      const aiResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: 'local',
        model: 'llama.rn',
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      }

      const { hash: responseHash } = await storeUnversionedObject(aiResponse)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        result.text,
        [responseHash],
        this.myPersonId
      )
    } catch (error) {
      // Create and store error response
      const errorResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: 'local',
        model: 'llama.rn',
        tokens: 0,
        processingTime: 0,
        content: error instanceof Error ? error.message : 'Unknown error'
      }

      const { hash: errorHash } = await storeUnversionedObject(errorResponse)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        error instanceof Error ? error.message : 'Unknown error',
        [errorHash],
        this.myPersonId
      )
    }
  }

  /**
   * Handle a message using the cloud LLM provider
   */
  private async handleCloudMessage(message: ObjectData<ChatMessage>, config: AIProviderConfig): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    if (!this.isCloudSettings(config.settings)) {
      throw new Error('Invalid cloud provider settings')
    }

    // Get API key from config
    const apiKey = config.settings.apiKey
    if (!apiKey) {
      throw new Error('No API key configured for cloud LLM')
    }

    // Create and store processing status
    const processingStatus: AIProcessingStatus = {
      $type$: 'AIProcessingStatus',
      messageId: message.channelEntryHash,
      provider: 'cloud',
      startTime: Date.now()
    }

    const { hash: processingHash } = await storeUnversionedObject(processingStatus)
    await this.currentRoom.sendMessageWithAttachmentAsHash(
      'Processing message...',
      [processingHash],
      this.myPersonId
    )

    try {
      // TODO: Call cloud LLM through API
      // For now just echo the message
      const aiResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: 'cloud',
        model: 'cloud-model',
        tokens: message.data.text.length,
        processingTime: 0,
        content: `[Cloud LLM] Echo: ${message.data.text}`
      }

      const { hash: responseHash } = await storeUnversionedObject(aiResponse)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        aiResponse.content,
        [responseHash],
        this.myPersonId
      )
    } catch (error) {
      const errorResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: 'cloud',
        model: 'cloud-model',
        tokens: 0,
        processingTime: 0,
        content: error instanceof Error ? error.message : 'Unknown error'
      }

      const { hash: errorHash } = await storeUnversionedObject(errorResponse)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        error instanceof Error ? error.message : 'Unknown error',
        [errorHash],
        this.myPersonId
      )
    }
  }

  private async handleNewMessage(channelId: string): Promise<void> {
    // Get latest message
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending
    })

    if (!messages || messages.length === 0) return

    const message = messages[0]

    // Skip our own messages
    if (message.data.sender === this.myPersonId) {
      return
    }

    // Get enabled provider
    const providerId = this.getEnabledAIProvider()
    if (!providerId) return

    // Get provider config
    const config = this.getProviderConfig(providerId)
    if (!config) return

    try {
      // Handle message based on provider
      if (providerId === 'local' && this.isLocalSettings(config.settings)) {
        await this.handleLocalMessage(message, config.settings)
      } else if (providerId === 'cloud' && this.isCloudSettings(config.settings)) {
        await this.handleCloudMessage(message, config)
      }
    } catch (error) {
      console.error('Error handling message:', error)
      
      if (this.currentRoom && this.myPersonId) {
        await this.currentRoom.sendMessage(
          error instanceof Error ? error.message : 'Unknown error',
          this.myPersonId
        )
      }
    }
  }

  /**
   * Create a new local AI topic with the specified model blob
   */
  async createLocalAITopic(name: string, modelBuffer: ArrayBuffer): Promise<string> {
    // Store model as blob
    const { hash: modelBlobHash } = await storeArrayBufferAsBlob(modelBuffer)
    
    // Create topic
    const topic = await this.topicModel.createGroupTopic(name)
    
    // Send initialization message
    await this.currentRoom?.sendMessage(
      'Initializing local AI...',
      this.myPersonId
    )

    return topic.id
  }
} 
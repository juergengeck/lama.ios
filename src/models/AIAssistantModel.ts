import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIAssistantTopic, AIProviderConfig, AISummaryConfig, LocalAISettings, CloudAISettings, AIMetadata } from '../types/ai.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'
import type { SHA256Hash, SHA256IdHash, ensureHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Person, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import { BlobDescriptorRecipe } from '@refinio/one.models/lib/recipes/BlobRecipes.js'
import type { AIProcessingStatus, AIResponse, LocalAIConfig } from '../recipes/AIRecipes.js'
import { storeUnversionedObject, onUnversionedObj, getObject } from '@refinio/one.core/lib/storage-unversioned-objects'
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js'
import { LlamaModel } from './ai/LlamaModel';
import type { GenerateParams, GenerateResult } from './ai/types';
import { AIModelManager } from './ai/AIModelManager';
import { AIProviderConfigRecipe } from '../recipes/AIRecipes.js';
import { OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import { isAIProfile } from '../types/ai';
import { storeVersionedObject, storeIdObject } from '@refinio/one.core/lib/storage-versioned-objects.js'
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes'
import type { CommunicationEndpointTypes } from '@refinio/one.models/lib/recipes/Leute/CommunicationEndpoints'
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'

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
  $type$: 'Recipe',
  $versionHash$: undefined,
  type: 'AIProviderConfig',
  id: 'local',
  name: 'Local AI' as OneObjectTypeNames,
  model: 'llama2',
  capabilities: ['chat', 'code', 'summarize'],
  enabled: true,
  settings: {
    modelPath: 'models/local',
    modelName: 'Llama 2',
    architecture: 'llama',
    threads: 4,
    batchSize: 512,
    temperature: 0.7
  },
  lastUpdated: Date.now(),
  rule: []
};

const DEFAULT_CLOUD_CONFIG: AIProviderConfig = {
  $type$: 'Recipe',
  $versionHash$: undefined,
  type: 'AIProviderConfig',
  id: 'cloud',
  name: 'Cloud AI' as OneObjectTypeNames,
  model: 'gpt-4',
  capabilities: ['chat', 'code', 'summarize'],
  enabled: true,
  settings: {
    endpoint: 'https://api.anthropic.com/v1',
    maxTokens: 4096,
    temperature: 0.7,
    apiKey: ''
  },
  lastUpdated: Date.now(),
  rule: []
};

const DEFAULT_DEEPSEEK_CONFIG: AIProviderConfig = {
  $type$: 'Recipe',
  $versionHash$: undefined,
  type: 'AIProviderConfig',
  id: 'deepseek',
  name: 'DeepSeek' as OneObjectTypeNames,
  model: 'deepseek-coder-33b-instruct',
  capabilities: ['chat', 'code', 'summarize'],
  enabled: true,
  settings: {
    endpoint: 'https://api.deepseek.com/v1',
    maxTokens: 4096,
    temperature: 0.7,
    apiKey: process.env.DEEPSEEK_API_KEY || ''
  },
  lastUpdated: Date.now(),
  rule: []
};

const AVAILABLE_PROVIDERS = [
  DEFAULT_LOCAL_CONFIG,
  DEFAULT_CLOUD_CONFIG,
  DEFAULT_DEEPSEEK_CONFIG
] as const;

interface AIContactInfo {
  someone: {
    $type$: 'Someone';
    type: 'Someone';
    someoneId: SHA256IdHash<Someone>;
    mainProfile: SHA256IdHash<Profile>;
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>;
  };
  profile: {
    $type$: 'Profile';
    profileId: string;
    personId: SHA256IdHash<Person>;
    owner: SHA256IdHash<Person>;
    communicationEndpoint: SHA256Hash<CommunicationEndpointTypes>[];
    personDescription: SHA256Hash<PersonDescriptionTypes>[];
    metadata?: {
      ai?: boolean;
      modelType?: string;
      displayName?: string;
    };
  };
  metadata: AIMetadata;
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
    return 'modelPath' in settings && 'threads' in settings && 'batchSize' in settings;
  }

  private isCloudSettings(settings: LocalAISettings | CloudAISettings): settings is CloudAISettings {
    return 'endpoint' in settings && 'apiKey' in settings && 'maxTokens' in settings
  }

  private async initializeLlama(settings: LocalAISettings): Promise<void> {
    if (!settings.modelPath) {
      throw new Error('Model path is required for local AI');
    }

    const modelManager = await AIModelManager.getInstance();
    const modelPath = await modelManager.getModelPath(settings.modelPath);
    this.llamaInstance = new LlamaModel(modelPath, modelManager);
    await this.llamaInstance.initialize();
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
   * Store a model file in the filesystem and update provider config
   */
  async storeModel(modelBuffer: ArrayBuffer): Promise<void> {
    const modelManager = await AIModelManager.getInstance();
    const modelPath = await modelManager.storeModel(modelBuffer);
    
    // Update provider config with new model path
    const config = this.getProviderConfig('local');
    if (config && this.isLocalSettings(config.settings)) {
      await this.updateProviderConfig('local', {
        settings: {
          ...config.settings,
          modelPath
        }
      });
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
      const defaultConfig = AVAILABLE_PROVIDERS.find(p => p.id === providerId) || DEFAULT_CLOUD_CONFIG;

      const { $type$: _type1, ...configWithoutType } = config
      providerConfig = {
        ...defaultConfig,
        ...configWithoutType,
        $type$: 'Recipe',
        type: 'AIProviderConfig',
        lastUpdated: Date.now()
      }
      this.currentTopic.aiProviders.push(providerConfig)
    } else {
      // Update existing provider
      const { $type$: _type2, ...configWithoutType } = config
      const { $type$: _type3, ...existingWithoutType } = this.currentTopic.aiProviders[index]
      providerConfig = {
        ...existingWithoutType,
        ...configWithoutType,
        $type$: 'Recipe',
        type: 'AIProviderConfig',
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

    // Calculate topic ID for provider
    const topicId = `ai-${providerId}`;

    // Update provider config with topic ID
    await this.updateProviderConfig(providerId, {
      settings: {
        ...providerConfig.settings,
        topicId
      }
    });
  }

  /**
   * Enable or disable a specific AI provider
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    console.log('[AIAssistantModel] Setting provider enabled:', { providerId, enabled });
    
    if (!this.currentTopic || !this.currentRoom || !this.myPersonId) {
      console.error('[AIAssistantModel] No current topic/room/person');
      throw new Error('Must enter a topic room first')
    }

    // If enabling local provider, check if we have any models
    if (enabled && providerId === 'local') {
      console.log('[AIAssistantModel] Checking for local models...');
      const modelManager = await AIModelManager.getInstance()
      const models = await modelManager.listModels()
      console.log('[AIAssistantModel] Available models:', models);
      if (models.length === 0) {
        console.error('[AIAssistantModel] No models available');
        throw new Error('No local models available. Please import a model in Settings first.')
      }
    }

    console.log('[AIAssistantModel] Current providers:', this.currentTopic.aiProviders);

    // If enabling this provider, disable others
    const updatedProviders = enabled
      ? this.currentTopic.aiProviders.map(config => {
          console.log('[AIAssistantModel] Updating provider:', { id: config.id, enabled: config.id === providerId });
          const { $type$: _type4, ...configWithoutType } = config
          const newConfig: AIProviderConfig = {
            ...configWithoutType,
            $type$: 'Recipe',
            type: 'AIProviderConfig',
            enabled: config.id === providerId,
            lastUpdated: Date.now(),
            rule: []
          }
          return newConfig
        })
      : this.currentTopic.aiProviders.map(config => {
          if (config.id !== providerId) return config
          console.log('[AIAssistantModel] Disabling provider:', config.id);
          const { $type$: _type5, ...configWithoutType } = config
          const newConfig: AIProviderConfig = {
            ...configWithoutType,
            $type$: 'Recipe',
            type: 'AIProviderConfig',
            enabled: false,
            lastUpdated: Date.now(),
            rule: []
          }
          return newConfig
        })

    console.log('[AIAssistantModel] Updated providers:', updatedProviders);

    // Store and send updated configs
    try {
      const configHashes = await Promise.all(
        updatedProviders.map(config => storeUnversionedObject(config))
      )
      console.log('[AIAssistantModel] Stored provider configs:', configHashes);

      await this.currentRoom.sendMessageWithAttachmentAsHash(
        enabled 
          ? `Enabled ${providerId} provider`
          : `Disabled ${providerId} provider`,
        configHashes.map(result => result.hash),
        this.myPersonId
      )
      console.log('[AIAssistantModel] Sent message with updated configs');

      this.currentTopic.aiProviders = updatedProviders
      console.log('[AIAssistantModel] Updated topic providers');
    } catch (error) {
      console.error('[AIAssistantModel] Failed to update providers:', error);
      throw error;
    }
  }

  /**
   * Handle a message using the local LLM provider
   */
  private async handleLocalMessage(message: ObjectData<ChatMessage>, settings: LocalAISettings): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    if (!settings.modelPath) {
      throw new Error('Model path is required for local AI')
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

  /**
   * Process a message and get AI response
   */
  async processMessage(message: MessageData): Promise<AIResponse> {
    const provider = this.getEnabledAIProvider()
    
    switch (provider) {
      case 'local':
        return this.processLocalMessage(message)
      case 'cloud':
        return this.processCloudMessage(message)
      case 'deepseek':
        return this.processDeepSeekMessage(message)
      default:
        throw new Error('No AI provider enabled')
    }
  }

  private async processDeepSeekMessage(message: MessageData): Promise<AIResponse> {
    const config = this.getProviderConfig('deepseek')
    if (!config?.enabled || !config.settings || !this.isCloudSettings(config.settings)) {
      throw new Error('DeepSeek not configured')
    }

    const startTime = Date.now()
    const settings = config.settings

    try {
      const response = await fetch(settings.endpoint + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify({
          model: 'deepseek-coder-33b-instruct',
          messages: [{
            role: 'user',
            content: message.text
          }],
          max_tokens: settings.maxTokens,
          temperature: settings.temperature,
          stream: true
        })
      })

      if (!response.ok) {
        throw new Error(`DeepSeek API error: ${response.statusText}`)
      }

      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('No response stream')
      }

      let text = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        
        // Parse SSE data
        const chunk = new TextDecoder().decode(value)
        const lines = chunk.split('\n')
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(5))
            if (data.choices?.[0]?.delta?.content) {
              text += data.choices[0].delta.content
            }
          }
        }
      }

      return {
        $type$: 'AIResponse',
        messageId: Date.now().toString(),
        provider: 'deepseek',
        model: 'deepseek-coder-33b-instruct',
        tokens: Math.ceil(text.length / 4), // Approximate
        processingTime: Date.now() - startTime,
        content: text
      }
    } catch (error) {
      console.error('DeepSeek error:', error)
      throw error
    }
  }

  private async processCloudMessage(message: MessageData): Promise<AIResponse> {
    const config = this.getProviderConfig('cloud')
    if (!config?.enabled || !config.settings || !this.isCloudSettings(config.settings)) {
      throw new Error('Cloud AI not configured')
    }

    const startTime = Date.now()
    const settings = config.settings

    try {
      const response = await fetch(settings.endpoint + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${settings.apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4',
          messages: [{
            role: 'user',
            content: message.text
          }],
          max_tokens: settings.maxTokens,
          temperature: settings.temperature,
          stream: true
        })
      })

      if (!response.ok) {
        throw new Error(`Cloud API error: ${response.statusText}`)
      }

      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('No response stream')
      }

      let text = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        
        // Parse SSE data
        const chunk = new TextDecoder().decode(value)
        const lines = chunk.split('\n')
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(5))
            if (data.choices?.[0]?.delta?.content) {
              text += data.choices[0].delta.content
            }
          }
        }
      }

      return {
        $type$: 'AIResponse',
        messageId: Date.now().toString(),
        provider: 'cloud',
        model: 'gpt-4',
        tokens: Math.ceil(text.length / 4), // Approximate
        processingTime: Date.now() - startTime,
        content: text
      }
    } catch (error) {
      console.error('Cloud AI error:', error)
      throw error
    }
  }

  /**
   * Initialize topics and contacts for all available AI models
   */
  async initializeAITopics(): Promise<void> {
    if (!this.myPersonId) {
      const me = await this.leuteModel.me();
      this.myPersonId = await me.mainIdentity();
    }

    // First sync local models to ensure contacts exist
    await this.syncLocalModelContacts();

    // Initialize topics for all providers
    for (const provider of AVAILABLE_PROVIDERS) {
      const providerConfig = await this.getProviderConfig(provider.id);
      
      // Only initialize enabled providers
      if (!providerConfig?.enabled) {
        console.log(`Skipping disabled provider: ${provider.id}`);
        continue;
      }

      const topicId = `ai-${provider.id}`;
      
      try {
        // Get or create topic
        let topic = await this.topicModel.enterTopicRoom(topicId).catch(() => null);
        if (!topic) {
          console.log(`Creating new AI topic for ${provider.id}`);
          topic = await this.createAITopic(provider);
          
          // Update config with new topic ID
          await this.updateProviderConfig(provider.id, {
            ...providerConfig,
            settings: {
              ...providerConfig.settings,
              topicId
            }
          });
        }
        
        // Verify contact association
        const contacts = await this.getAIContacts();
        const hasContact = contacts.some(c => 
          c.profile.metadata?.ai && 
          c.profile.metadata.modelType === provider.id
        );
        
        if (!hasContact) {
          console.log(`Creating default contact for ${provider.id}`);
          await this.setupAIContact(provider.name);
        }
      } catch (e) {
        console.error(`AI topic initialization failed for ${provider.id}:`, e);
        // Store error state but continue with other providers
        await this.storeErrorState(provider.id, e);
      }
    }
  }

  private async storeErrorState(providerId: string, error: unknown) {
    await storeUnversionedObject({
      $type$: 'AIErrorState',
      provider: providerId,
      timestamp: Date.now(),
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }

  /**
   * Create a new AI topic for a provider
   */
  private async createAITopic(provider: AIProviderConfig): Promise<TopicRoom> {
    if (!this.myPersonId) {
      throw new Error('No person ID available');
    }

    const topicName = provider.name.toString();
    if (!topicName) {
      throw new Error('Topic name is required');
    }

    const topicId = `ai-${provider.id}`;
    
    // Create the topic first
    const topic = await this.topicModel.createGroupTopic(
      topicName,
      topicId,
      this.myPersonId
    );

    // Then enter the room
    const room = await this.topicModel.enterTopicRoom(topicId);

    // Update provider config with topic ID
    await this.updateProviderConfig(provider.id, {
      settings: {
        ...provider.settings,
        topicId
      }
    });

    return room;
  }

  /**
   * Get all available AI topics
   */
  async getAvailableAITopics(): Promise<AIAssistantTopic[]> {
    const topics: AIAssistantTopic[] = [];
    
    for (const provider of AVAILABLE_PROVIDERS) {
      try {
        const room = await this.topicModel.enterTopicRoom(`ai-${provider.id}`);
        const aiTopic = room.topic as AIAssistantTopic;
        if (aiTopic.type === 'ai-assistant') {
          topics.push(aiTopic);
        }
      } catch {
        // Topic doesn't exist yet
        continue;
      }
    }

    return topics;
  }

  /**
   * Set the DeepSeek API key and ensure contact exists
   */
  async setDeepSeekApiKey(apiKey: string): Promise<void> {
    const config = this.getProviderConfig('deepseek');
    if (!config) {
      throw new Error('DeepSeek provider not found');
    }

    // First update the API key
    await this.updateProviderConfig('deepseek', {
      settings: {
        ...config.settings,
        apiKey
      }
    });

    // Check if contact already exists
    const aiContacts = await this.getAIContacts();
    const deepseekContact = aiContacts.find(c => 
      c.metadata.displayName === 'DeepSeek' || 
      c.profile.metadata?.modelType === 'deepseek'
    );

    if (!deepseekContact) {
      // Create contact if missing
      await this.setupAIContact('DeepSeek');
    } else {
      // Ensure provider config has contact reference
      await this.updateProviderConfig('deepseek', {
        settings: {
          contactId: deepseekContact.someone.someoneId as SHA256IdHash<Someone>,
          topicId: await this.createAIContactTopic(deepseekContact.someone.someoneId)
        } as CloudAISettings
      });
    }

    // Enable provider after contact creation
    await this.setProviderEnabled('deepseek', true);
  }

  /**
   * Creates a contact for an AI model
   * @returns The Someone ID of the created AI contact
   */
  async createAIContact(modelName: string): Promise<SHA256IdHash<Someone>> {
    // Create Person ID
    const personId = await calculateIdHashOfObj({
      $type$: 'Person',
      email: `ai-${modelName.toLowerCase()}@local`
    } as Person) as SHA256IdHash<Person>;

    // Create Profile (just basic identity info)
    const profile: Profile = {
      $type$: 'Profile',
      profileId: `ai-${modelName.toLowerCase()}`,
      personId,
      owner: await this.leuteModel.myMainIdentity(),
      communicationEndpoint: [],
      personDescription: []
    };

    // Store profile and get ID hash
    const { idHash: profileIdHash } = await storeIdObject(profile);

    // Create Someone with new ID
    const someone: Someone = {
      $type$: 'Someone',
      someoneId: await calculateIdHashOfObj({
        $type$: 'Someone',
        someoneId: `ai-${modelName.toLowerCase()}`
      }),
      mainProfile: profileIdHash,
      identities: new Map([[personId, new Set([profileIdHash])]])
    };

    // Store someone and get ID hash
    const { idHash: someoneIdHash } = await storeIdObject(someone);

    // Store and add contact using Someone ID
    await this.leuteModel.addSomeoneElse(someoneIdHash);
    return someoneIdHash;
  }

  /**
   * Creates a topic for an AI contact using Someone ID
   */
  async createAIContactTopic(someoneId: SHA256IdHash<Someone>): Promise<string> {
    const someone = await this.leuteModel.getSomeone(someoneId as unknown as SHA256IdHash<Person>);
    if (!someone) {
      throw new Error('AI contact not found in Leute model');
    }

    const mainIdentity = await someone.mainIdentity();
    const profile = await someone.mainProfile();
    if (!profile) {
      throw new Error('AI contact profile not found');
    }

    await profile.loadLatestVersion();
    const displayName = await someone.getMainProfileDisplayName();
    const topicId = `ai-${profile.profileId}`;

    // Create the topic
    await this.topicModel.createGroupTopic(
      displayName || 'AI Assistant',
      topicId,
      mainIdentity
    );

    return topicId;
  }

  /**
   * Creates an AI contact and a topic for it
   * @param modelName The name of the AI model
   * @returns The topic ID for chatting with the AI
   * @throws {Error} If any step in the contact/topic creation fails
   */
  async setupAIContact(modelName: string): Promise<string> {
    let contactStatus = 'initializing';
    try {
      // Create the AI contact
      contactStatus = 'creating-contact';
      const someoneId = await this.createAIContact(modelName);
      
      // Create a topic for chatting with the AI
      contactStatus = 'creating-topic';
      const topicId = await this.createAIContactTopic(someoneId);
      
      // Update provider config with contact info
      contactStatus = 'updating-config';
      await this.updateProviderConfig('deepseek', {
        settings: {
          ...this.getProviderConfig('deepseek')?.settings,
          contactId: someoneId as SHA256IdHash<Someone>,
          topicId
        } as CloudAISettings
      });

      return topicId;
    } catch (e) {
      const errorMessage = `Failed to setup AI contact (${contactStatus}): ${
        e instanceof Error ? e.message : 'Unknown error'
      }`;
      console.error('[AIAssistantModel]', errorMessage);
      
      // Store error state for UI recovery
      await storeUnversionedObject({
        $type$: 'AIErrorState',
        timestamp: Date.now(),
        modelName,
        stage: contactStatus,
        error: errorMessage
      });

      throw new Error(errorMessage);
    }
  }

  /**
   * Get all AI contacts from LeuteModel
   */
  async getAIContacts(): Promise<AIContactInfo[]> {
    const contacts = await this.leuteModel.others();
    const aiContacts: AIContactInfo[] = [];

    for (const someoneModel of contacts) {
      try {
        const profileModel = await someoneModel.mainProfile();
        if (!profileModel) continue;

        await profileModel.loadLatestVersion();
        const someoneId = await someoneModel.mainIdentity();
        const profileId = profileModel.profileId;
        const personId = profileModel.personId;
        const owner = profileModel.owner;

        // Convert ProfileModel to Profile interface
        const profile: Profile = {
          $type$: 'Profile',
          profileId,
          personId,
          owner,
          communicationEndpoint: [],
          personDescription: []
        };

        // Convert SomeoneModel to Someone interface
        const someone: Someone = {
          $type$: 'Someone',
          someoneId: someoneId as unknown as string,
          mainProfile: profileId as unknown as SHA256IdHash<Profile>,
          identities: new Map([[personId, new Set([profileId as unknown as SHA256IdHash<Profile>])]])
        };

        // Look up AI metadata for this someone
        const metadata = await this.getAIMetadata(profile, someone);

        if (metadata) {
          aiContacts.push({ 
            someone: {
              $type$: 'Someone',
              type: 'Someone',
              someoneId: someoneId as unknown as SHA256IdHash<Someone>,
              mainProfile: profileId as unknown as SHA256IdHash<Profile>,
              identities: new Map([[personId, new Set([profileId as unknown as SHA256IdHash<Profile>])]])
            },
            profile: {
              $type$: 'Profile',
              profileId,
              personId,
              owner,
              communicationEndpoint: [],
              personDescription: [],
              metadata: {
                ai: true,
                modelType: metadata.modelType,
                displayName: metadata.displayName || 'AI Assistant'
              }
            },
            metadata 
          });
        }
      } catch (e) {
        console.warn('[AIAssistantModel] Error checking AI contact:', e);
      }
    }

    return aiContacts;
  }

  /**
   * Get AI metadata for a Someone if it exists
   */
  private async getAIMetadata(profile: Profile, someone: Someone): Promise<AIMetadata | undefined> {
    try {
      // Create metadata recipe using proper types from one.models
      const metadataRecipe = {
        $type$: 'Recipe',
        name: 'AIMetadata' as OneObjectTypeNames,
        type: 'AIMetadata',
        someoneId: someone.someoneId,
        personId: profile.personId,
        modelType: 'local',
        capabilities: ['chat'],
        lastInitialized: Date.now(),
        localModel: {
          loaded: false
        },
        displayName: profile.profileId,
        status: 'online',
        lastSeen: Date.now(),
        modelInfo: {
          name: profile.profileId,
          version: '1.0.0'
        }
      } as AIMetadata;
      
      // Store metadata using proper recipes
      const { idHash: metadataId } = await storeIdObject(metadataRecipe);
      const { hash: metadataHash } = await storeVersionedObject(metadataRecipe);
      
      // Get metadata
      const metadata = await getObject<AIMetadata>(metadataHash);
      if (metadata && metadata.$type$ === 'Recipe') {
        return metadata;
      }
      return undefined;
    } catch (e) {
      console.warn('[AIAssistantModel] Error getting AI metadata:', e);
      return undefined;
    }
  }

  /**
   * Get installed local models with contact info
   */
  async getLocalModels(): Promise<Array<{
    modelInfo: LocalAISettings;
    contactInfo?: {
      someone: Someone;
      profile: Profile & { metadata?: Record<string, unknown> };
    };
  }>> {
    const modelManager = await AIModelManager.getInstance();
    const models = await modelManager.listModels() as unknown as LocalAISettings[];
    const aiContacts = await this.getAIContacts();

    return models.map(model => ({
      modelInfo: model,
      contactInfo: aiContacts.find(c => 
        c.profile.metadata?.ai && 
        model.modelName &&
        c.metadata.displayName?.toLowerCase() === model.modelName.toLowerCase()
      )
    }));
  }

  /**
   * Sync local models with AI contacts
   */
  async syncLocalModelContacts(): Promise<void> {
    const localModels = await this.getLocalModels();
    
    for (const {modelInfo, contactInfo} of localModels) {
      if (!contactInfo && modelInfo.modelName) {
        // Create contact for missing models
        await this.setupAIContact(modelInfo.modelName);
        
        // Update local provider config
        await this.updateProviderConfig('local', {
          settings: {
            ...this.getLocalAISettings(),
            modelPath: modelInfo.modelPath,
            modelName: modelInfo.modelName,
            threads: modelInfo.threads || 4,
            batchSize: modelInfo.batchSize || 512,
            temperature: modelInfo.temperature || 0.7
          } as LocalAISettings
        });
      }
    }
  }
} 
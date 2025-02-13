import type { ChatMessage, Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { LLMAssistantTopic, LLMSummaryConfig, LocalModelConfig, CloudModelConfig, ModelBackend } from '../types/llm'
import type { LLM } from '../types/one'
import type { LLMProviderConfig, LocalLLMSettings, BaseLLMSettings, LLMProcessingStatus, LLMResponse, CloudLLMSettings, LLMCapability } from '../recipes/llm-types'
import { LLMManager } from './ai/LLMManager'
import { LamaOneModel } from './ai/LamaOneModel'
import type { GenerateParams, GenerateResult, ModelState } from './ai/types'
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js'
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js'
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js'
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js'
import { storeVersionedObject, getCurrentVersion, storeIdObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js'
import { createError } from '@refinio/one.core/lib/errors.js'
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel'
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object'
import * as FileSystem from 'expo-file-system'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { JournalEntry } from '../recipes/JournalRecipes'
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import * as BufferUtils from '@refinio/one.core/lib/system/expo/buffer'
import type { SettingsManager } from '../settings/SettingsManager'

interface MessageData {
  sender: string
  text: string
}

interface AIContactInfo {
  someone: {
    $type$: 'Someone'
    mainProfile: SHA256IdHash<Profile>
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>
  }
  profile: Profile
  metadata: LLM
}

/**
 * Convert a standard Topic to an LLMAssistantTopic
 */
function convertToAITopic(topic: Topic, metadata: LLM): LLMAssistantTopic {
  if (!metadata.personId) {
    throw new Error('Invalid metadata: missing personId');
  }

  const aiTopic: LLMAssistantTopic = {
    $type$: topic.$type$,
    id: topic.id,
    channel: topic.channel,
    name: topic.name,
    type: 'ai-assistant',
    capabilities: metadata.capabilities || [],
    summary: {
      config: {
        enabled: true,
        maxTokens: metadata.contextLength || 4096,
        temperature: 0.7,
        topP: 1.0,
        frequencyPenalty: 0.0,
        presencePenalty: 0.0
      }
    },
    metadata
  };
  return aiTopic;
}

/**
 * Model for managing AI assistant functionality
 * Uses LLM metadata to track capabilities and state
 * Handles owner identity for management and LLM identity for chat
 */
export class AIAssistantModel {
  private readonly topicModel: TopicModel
  private readonly leuteModel: LeuteModel
  private readonly channelManager: ChannelManager
  private readonly ownerPersonId: SHA256IdHash<Person>
  private readonly ownerProfileId: SHA256IdHash<Profile>
  private readonly settingsManager: SettingsManager
  private currentRoom?: TopicRoom
  private currentTopic?: LLMAssistantTopic
  private myPersonId?: SHA256IdHash<Person>  // Owner's personId for management
  private unsubscribe?: () => void
  private llamaInstance?: LamaOneModel
  private model: LLM | null = null;

  constructor(
    topicModel: TopicModel,
    leuteModel: LeuteModel,
    channelManager: ChannelManager,
    ownerPersonId: SHA256IdHash<Person>,
    ownerProfileId: SHA256IdHash<Profile>,
    settingsManager: SettingsManager
  ) {
    this.topicModel = topicModel
    this.leuteModel = leuteModel
    this.channelManager = channelManager
    this.ownerPersonId = ownerPersonId
    this.ownerProfileId = ownerProfileId
    this.settingsManager = settingsManager

    // Initialize with best available model
    this.initializeBestModel().catch(err => {
      console.log('[AIAssistantModel] Note: Could not auto-load model:', err);
    });
  }

  /**
   * Get the owner's profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this.ownerProfileId;
  }

  /**
   * Get the channel manager instance
   */
  getChannelManager(): ChannelManager {
    return this.channelManager;
  }

  /**
   * Get the current model instance, initializing if needed
   */
  async getModel(): Promise<LamaOneModel> {
    if (!this.model) {
      throw new Error('No model configured');
    }

    // Return existing initialized instance if available
    if (this.llamaInstance) {
      return this.llamaInstance;
    }

    // Initialize new instance if needed
    const llmManager = await LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );

    // Store current model to get version hash
    const result = await storeVersionedObject(this.model);
    const modelPath = await llmManager.getModelPath(result.hash);
    if (!modelPath) {
      throw new Error('Model path not found');
    }

    // Create and initialize new instance
    this.llamaInstance = new LamaOneModel(modelPath);
    await this.llamaInstance.initialize();
    return this.llamaInstance;
  }

  /**
   * Clean up model resources when done
   */
  async cleanup(): Promise<void> {
    if (this.llamaInstance) {
      await this.llamaInstance.cleanup();
      this.llamaInstance = undefined;
    }
  }

  /**
   * Generate text using the current model
   */
  async generate(params: GenerateParams): Promise<{ text: string; tokens: number }> {
    const model = await this.getModel();
    try {
      const result = await model.generate(params);
      return {
        text: result.text,
        tokens: result.text.split(/\s+/).length // Approximate token count
      };
    } finally {
      // Don't cleanup - model is managed by LLMManager
    }
  }

  /**
   * Get current model status
   */
  async getModelStatus(): Promise<{
    state: ModelState;
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }> {
    try {
      const model = await this.getModel();
      const modelInfo = await model.getModelInfo();
      return {
        state: 'ready',
        isInitialized: true,
        metalEnabled: modelInfo.device === 'gpu',
        metalReason: modelInfo.device === 'cpu' ? 'Running on CPU' : undefined
      };
    } catch (error) {
      return {
        state: 'error',
        isInitialized: false,
        metalEnabled: false,
        metalReason: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Set the current model
   */
  async setModel(model: LLM): Promise<void> {
    // Clean up existing model first
    await this.cleanup();
    
    this.model = model;
  }

  /**
   * Get the current model configuration
   */
  getCurrentModel(): LLM | null {
    return this.model;
  }

  /**
   * Check if a model is configured and available
   */
  async isModelAvailable(): Promise<boolean> {
    try {
      await this.getModel();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Initialize a model from configuration
   */
  async initializeModel(modelConfig: LLM): Promise<void> {
    if (!modelConfig.personId) {
      throw new Error('Model configuration must include personId');
    }

    // Initialize model
    const model = {
      $type$: 'LLM',
      $version$: 1,
      name: modelConfig.name,
      filename: modelConfig.filename,
      modelType: modelConfig.modelType,
      deleted: modelConfig.deleted,
      createdAt: modelConfig.createdAt,
      size: modelConfig.size,
      capabilities: modelConfig.capabilities,
      lastInitialized: Date.now(),
      lastUsed: modelConfig.lastUsed,
      usageCount: modelConfig.usageCount,
      personId: modelConfig.personId,
      architecture: modelConfig.architecture,
      parameters: modelConfig.parameters,
      contextLength: modelConfig.contextLength,
      threads: modelConfig.threads,
      quantization: modelConfig.quantization,
      localModel: modelConfig.localModel ? {
        path: modelConfig.localModel.path,
        loaded: false
      } : undefined
    } as const;

    // Store metadata and get version hash
    const result = await storeVersionedObject(model as unknown as LLM);
    const versionHash = result.hash;

    // Get model path from manager
    const llmManager = await LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );
    const modelPath = await llmManager.getModelPath(versionHash);
    if (!modelPath) {
      throw new Error('Model path not found');
    }

    // Update model path with version hash if needed
    if (model.localModel) {
      const updatedModel = {
        ...result.obj,
        localModel: {
          ...result.obj.localModel,
          path: await llmManager.getModelPath(result.hash)
        }
      };
      await storeVersionedObject(updatedModel);
    }
  }

  async createNewTopic(name: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    return topic.id
  }

  /**
   * Enter a topic room for chat
   */
  async enterTopicRoom(topicId: string): Promise<void> {
    // Clean up any existing model first
    await this.cleanup();

    // Get and enter the room
    const room = await this.topicModel.enterTopicRoom(topicId);
    this.currentRoom = room;
    this.currentTopic = room.topic as LLMAssistantTopic;
    
    // Subscribe to channel updates for this room
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    this.unsubscribe = this.channelManager.onUpdated.listen(() => {
      this.handleNewMessage(topicId);
    });

    // Handle any existing messages
    await this.handleNewMessage(topicId);
  }

  async addMessage(message: ChatMessage): Promise<void> {
    if (!this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }
    await this.currentRoom.sendMessage(message.text)
  }

  async updateMessage(message: ChatMessage): Promise<void> {
    throw new Error('Message updates not supported')
  }

  async deleteMessage(messageId: string): Promise<void> {
    throw new Error('Message deletion not supported')
  }

  /**
   * Update AI metadata
   */
  private async updateAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel, metadata: LLM): Promise<void> {
    // one.core will handle versioning and id object storage
    await storeVersionedObject(metadata)
  }

  /**
   * Process a message using the appropriate AI model based on metadata
   */
  private async processAIMessage(message: ObjectData<ChatMessage>, metadata: LLM): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    // Create and store processing status
    const processingStatus: LLMProcessingStatus = {
      $type$: 'LLMProcessingStatus',
      messageId: message.channelEntryHash,
      provider: metadata.modelType,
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
      let result: { text: string; tokens: number }

      if (metadata.modelType === 'local') {
        if (!this.llamaInstance) {
          await this.initializeModel(metadata as LLM)
        }

        const params: GenerateParams = {
          prompt: message.data.text,
          temperature: 0.7,
          maxTokens: 2048
        }
        result = await this.generate(params)
      } else {
        // Cloud model processing would go here
        throw new Error('Cloud AI not implemented')
      }

      // Create and store AI response
      const response: LLMResponse = {
        $type$: 'LLMResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType,
        model: metadata.name || 'unknown',
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      }

      const { hash: responseHash } = await storeUnversionedObject(response)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        result.text,
        [responseHash],
        this.myPersonId
      )
    } catch (error) {
      console.error('Error processing message:', error)
      throw error
    }
  }

  private async handleNewMessage(channelId: string): Promise<void> {
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending
    })

    if (!messages || messages.length === 0) return

    const message = messages[0]
    if (message.data.sender === this.myPersonId) return

    if (!this.currentTopic?.metadata) return

    try {
      await this.processAIMessage(message, this.currentTopic.metadata)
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
   * Set up an AI assistant for a newly imported model
   * @param metadata Model metadata
   */
  async setupAIAssistant(metadata: LLM): Promise<void> {
    try {
      console.log('[AIAssistantModel] Setting up AI assistant for:', metadata.name);

      // 1. Create AI contact with minimal required config
      const aiContact = await this.createAIContact(
        metadata.name,
        'local',
        metadata
      );

      // 2. Create provider config
      const settings: LocalLLMSettings = {
        modelPath: metadata.localModel?.path || '',
        modelName: metadata.name || '',
        threads: metadata.threads || 4,
        batchSize: 512,
        temperature: 0.7,
        maxTokens: metadata.contextLength || 2048
      };

      const config = {
        $type$: 'LLMProviderConfig',
        $version$: 1,
        name: metadata.name,
        modelName: metadata.name,
        type: 'local',
        capabilities: metadata.capabilities || [],
        enabled: true,
        lastUpdated: Date.now(),
        temperature: 0.7,
        maxTokens: metadata.contextLength || 2048,
        settings
      } as const;

      // Store the config - one.core will handle ID calculation based on name field
      const result = await storeVersionedObject(config as unknown as LLMProviderConfig);
      
      // Update provider config with stored version
      await this.updateProviderConfig(result.obj);

      console.log('[AIAssistantModel] AI assistant setup complete');

    } catch (error) {
      console.error('[AIAssistantModel] Setup failed:', error);
      throw createError('SetupFailed', { cause: error });
    }
  }

  /**
   * Initialize AI topics
   */
  async initializeAITopics(): Promise<void> {
    // Get current model
    const model = await this.getModel().catch(err => {
      console.log('[AIAssistantModel] Note: No model available yet:', err);
      return null;
    });
    
    if (!model) {
      // No model yet - this is an expected state
      console.log('[AIAssistantModel] No model configured yet - skipping topic initialization');
      return;
    }

    // Get model info
    const modelInfo = await model.getModelInfo().catch(err => {
      console.warn('[AIAssistantModel] Could not get model info:', err);
      return null;
    });

    if (!modelInfo) {
      console.log('[AIAssistantModel] No model info available - using defaults');
      return;
    }

    // Create AI topic if it doesn't exist
    const topics = await this.topicModel.topics;
    const aiTopic = Object.values(topics).find(t => {
      if (!t || typeof t === 'function') return false;
      const topic = t as Topic;
      return (topic as LLMAssistantTopic).type === 'ai-assistant';
    }) as LLMAssistantTopic | undefined;

    if (!aiTopic) {
      // Create new AI topic
      const mainIdentity = await this.leuteModel.myMainIdentity();
      const topic = await this.topicModel.createOneToOneTopic(
        this.ownerPersonId,
        mainIdentity,
        this.ownerPersonId  // Owner is the channel owner
      );

      // Add AI assistant metadata
      const aiTopicData = convertToAITopic(topic, {
        $type$: 'LLM',
        $version$: 1,
        name: modelInfo.name || 'AI Assistant',
        filename: modelInfo.path || '',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: modelInfo.size || 0,
        capabilities: modelInfo.capabilities || ['chat'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: mainIdentity,
        architecture: modelInfo.backend || 'unknown',
        parameters: 1100000000,
        contextLength: 2048,
        threads: 4,
        localModel: modelInfo.path ? {
          path: modelInfo.path,
          loaded: false
        } : undefined
      } as const);

      // Store the AI topic metadata - one.core will handle ID calculation based on name field
      const result = await storeVersionedObject(aiTopicData.metadata as unknown as LLM);
      aiTopicData.metadata = result.obj;

      // Create journal entry for new topic
      const journalEntry = {
        $type$: 'JournalEntry',
        $version$: 1,
        timestamp: Date.now(),
        type: 'llm-topic-created',
        data: {
          topicId: topic.id,
          modelId: aiTopicData.metadata.localModel?.path || '',
          name: aiTopicData.metadata.name,
          capabilities: aiTopicData.metadata.capabilities,
          architecture: aiTopicData.metadata.architecture,
          parameters: aiTopicData.metadata.parameters,
          size: aiTopicData.metadata.size
        }
      } as const;

      // Store the journal entry - one.core will handle ID calculation based on timestamp field
      await storeVersionedObject(journalEntry as unknown as JournalEntry);
    }
  }

  /**
   * Create a new AI contact with the given model configuration
   */
  async createAIContact(displayName: string, modelType: 'local' | 'cloud', modelConfig: LLM): Promise<SHA256IdHash<Person>> {
    if (!modelConfig.personId) {
      throw new Error('Model configuration must include personId');
    }

    // Get LLMManager instance for model management
    const llmManager = await LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );

    // Create AI assistant model
    const aiModel = new AIAssistantModel(
      this.topicModel,
      this.leuteModel,
      this.channelManager,
      this.ownerPersonId,
      this.ownerProfileId,
      this.settingsManager
    );

    // Create metadata
    const metadata = {
      $type$: 'LLM',
      $version$: 1,
      name: displayName || `ai-${modelType}-${Date.now()}`,
      filename: modelConfig.filename || '',
      modelType,
      deleted: false,
      createdAt: new Date().toISOString(),
      size: modelConfig.size || 0,
      capabilities: modelConfig.capabilities || [],
      lastInitialized: Date.now(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      architecture: modelConfig.architecture || 'unknown',
      parameters: modelConfig.parameters || 0,
      contextLength: modelConfig.contextLength || 2048,
      threads: modelConfig.threads || 4,
      quantization: modelConfig.quantization,
      backend: modelConfig.backend as ModelBackend | undefined,
      localModel: modelConfig.localModel ? {
        path: modelConfig.localModel.path,
        loaded: false
      } : undefined,
      personId: modelConfig.personId as SHA256IdHash<Person>
    } as const;

    // Store metadata and get version hash
    const result = await storeVersionedObject(metadata as unknown as LLM);

    // Return the person ID for reference
    return modelConfig.personId as SHA256IdHash<Person>;
  }

  /**
   * Get all AI contacts with proper type assertions
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    const contacts = await this.leuteModel.others()
    const aiContacts: SomeoneModel[] = []

    for (const someone of contacts) {
      const profile = await someone.mainProfile()
      if (!profile?.loadedVersion) continue
      aiContacts.push(someone)
    }

    return aiContacts
  }

  /**
   * Set up an AI assistant for a provider
   * @param providerId The provider ID (e.g., 'anthropic', 'cloud')
   * @param enabled Whether to enable or disable the provider
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    try {
      console.log(`[AIAssistantModel] ${enabled ? 'Enabling' : 'Disabling'} provider:`, providerId);

      if (enabled) {
        // Create AI contact for the provider if it doesn't exist
        const displayName = providerId === 'anthropic' ? 'Claude' : 
                          providerId === 'cloud' ? 'Cloud AI' :
                          providerId === 'huggingface' ? 'HuggingFace AI' : 
                          'AI Assistant';

        // Create basic metadata for the AI assistant
        const metadata: LLM = {
          $type$: 'LLM',
          $version$: 1,
          name: displayName,
          filename: `${providerId}-${Date.now()}`,
          modelType: providerId as 'cloud' | 'anthropic' | 'huggingface' | 'local',
          deleted: false,
          createdAt: new Date().toISOString(),
          size: 0,
          capabilities: ['chat'],
          lastInitialized: Date.now(),
          lastUsed: new Date().toISOString(),
          usageCount: 0,
          architecture: 'cloud',
          parameters: 0,
          contextLength: 8192,
          threads: 1,
          personId: await this.leuteModel.myMainIdentity()
        };

        // Create the AI contact
        await this.createAIContact(displayName, providerId as 'cloud' | 'local', metadata);

        // Initialize AI topics
        await this.initializeAITopics();

        // Create journal entry for provider enablement
        const journalEntry = {
          $type$: 'JournalEntry',
          $version$: 1,
          timestamp: Date.now(),
          type: 'llm-provider-enabled',
          data: {
            providerId,
            name: displayName,
            capabilities: metadata.capabilities
          }
        } as const;

        await this.channelManager.postToChannel('journal', journalEntry);
      }

      console.log(`[AIAssistantModel] Provider ${providerId} ${enabled ? 'enabled' : 'disabled'} successfully`);
    } catch (error) {
      console.error(`[AIAssistantModel] Failed to ${enabled ? 'enable' : 'disable'} provider:`, error);
      throw error;
    }
  }

  /**
   * Update provider configuration
   */
  async updateProviderConfig(config: LLMProviderConfig): Promise<void> {
    // Get current metadata
    const currentUser = await this.leuteModel.me();
    const profile = await currentUser.mainProfile();
    if (!profile?.loadedVersion) return;

    const metadata = profile.loadedVersion as unknown as LLM;
    if (!metadata) return;

    // Update metadata based on model type
    if (config.name === metadata.name) {  // Match by name instead of providerType
      const settings = config.settings;
      if ('modelPath' in settings) {  // Check for LocalAISettings
        metadata.localModel = {
          path: settings.modelPath || '',
          loaded: true
        };
        metadata.name = settings.modelName || '';
        metadata.threads = settings.threads;
      }
      
      metadata.lastInitialized = config.lastUpdated!;
      metadata.capabilities = config.capabilities;

      await profile.onUpdate(async () => {
        await storeVersionedObject(metadata);
      });
    }
  }

  /**
   * Import a model from a file
   */
  async importModel(buffer: ArrayBuffer, metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Person ID required');
    }

    const llmManager = await LLMManager.getInstance(
      metadata.personId as SHA256IdHash<Person>,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );

    // Create temporary file
    const tempPath = `${FileSystem.cacheDirectory}/temp-${Date.now()}.gguf`;
    const binaryBuffer = BufferUtils.fromBinary(buffer);
    const base64Data = binaryBuffer.toString('base64');
    await FileSystem.writeAsStringAsync(tempPath, base64Data, { encoding: FileSystem.EncodingType.Base64 });

    try {
      // Import the model file
      await llmManager.importFromFile(tempPath, metadata);
    } finally {
      // Clean up temp file
      await FileSystem.deleteAsync(tempPath);
    }
  }

  /**
   * Update model configuration
   */
  async updateModel(metadata: LLM): Promise<void> {
    if (metadata.modelType === 'local') {
      if (!this.model) {
        await this.initializeModel(metadata);
      }
    }
  }

  async loadModel(metadata: LLM): Promise<void> {
    // Create one-to-one topic for chat between owner and LLM
    await this.topicModel.createOneToOneTopic(
      this.ownerPersonId,
      metadata.personId,
      this.ownerPersonId  // Owner is the channel owner
    );
  }

  async loadModelMetadata(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    // ... rest of the function ...
  }

  async initializeAI(llmManager: LLMManager): Promise<void> {
    const models = await llmManager.listModels();
    const model = models[0]; // Get first available model
    if (!model) {
      throw new Error('No model available');
    }

    await this.initializeModel(model);
  }

  async loadAI(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    await this.loadModel(metadata);
  }

  async updateAIStatus(status: ModelState): Promise<void> {
    const model = await this.getCurrentModel();
    if (!model) {
      throw new Error('No model loaded');
    }

    // Update model status
    await this.updateModelStatus(model.personId, status);
  }

  private async updateModelStatus(personId: SHA256IdHash<Person>, status: ModelState): Promise<void> {
    const profile = await this.leuteModel.getMainProfile(personId);
    profile.setStatus(status, 'lama.ai-assistant');
    await profile.saveAndLoad();
  }

  /**
   * Find and initialize the best available model
   */
  private async initializeBestModel(): Promise<void> {
    try {
      // Get LLMManager instance
      const llmManager = await LLMManager.getInstance(
        this.ownerPersonId,
        this.channelManager,
        this.leuteModel,
        this.topicModel,
        this.settingsManager
      );

      // List available models
      const models = await llmManager.listModels();
      if (!models.length) {
        console.log('[AIAssistantModel] No models available for auto-loading');
        return;
      }

      // Find the most recently used model
      const lastUsedModel = models.reduce((best, current) => {
        if (!best) return current;
        const bestTime = new Date(best.lastUsed).getTime();
        const currentTime = new Date(current.lastUsed).getTime();
        return currentTime > bestTime ? current : best;
      });

      if (lastUsedModel) {
        console.log('[AIAssistantModel] Auto-loading model:', lastUsedModel.name);
        await this.setModel(lastUsedModel);
      }
    } catch (error) {
      console.warn('[AIAssistantModel] Auto-load failed:', error);
      throw error;
    }
  }
} 
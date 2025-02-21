/**
 * @file AIAssistantModel.ts
 * @description Core model for managing AI assistant functionality in the system.
 * Handles identity management, chat interactions, and model configuration.
 */

import type { ChatMessage, Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { LLMAssistantTopic, LLMSummaryConfig, LLMBackend, LLMInfo, ModelState, LLMCapability } from '@src/recipes/llm'
import type { LLM } from '../recipes/llm'
import type { LLMSettings, LLMProcessingStatus, LLMResponse } from '@src/recipes/llm'
import { LLMManager } from './llm/LLMManager'
import { LamaOneModel } from './LamaOneModel'
import type { GenerateParams, GenerateResult } from '@src/recipes/llm'
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js'
import { storeVersionedObject, getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js'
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
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { LLMProvider } from '@src/recipes/llm'
import { Model } from '@refinio/one.models/lib/models/Model.js'
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js'
import { createSomeoneWithDescription, findSomeoneByEmail } from '@src/utils/identity'
import type { PersonName, PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import { calculatePersonIdHash } from '@src/utils/identity'
import type { ILLMProvider } from '@src/models/llm/ILLMProvider'
import type { ILLMModel } from '@src/models/llm/ILLMModel'
import { convertToLLMAssistantTopic } from '../recipes/llm'
import type { LLMChannelData } from '../models/TopicModelExtended'
import { TopicModelExtended } from '../models/TopicModelExtended'

/**
 * Represents the structure of a chat message
 * @interface MessageData
 * @property {string} sender - The ID of the message sender
 * @property {string} text - The text content of the message
 */
interface MessageData {
  sender: string
  text: string
}

/**
 * Represents an AI contact's complete information including identity and capabilities
 * @interface AIContactInfo
 * @property {object} someone - The Someone object representing the AI's identity
 * @property {Profile} profile - The AI's profile information
 * @property {LLM} metadata - The LLM configuration and capabilities
 */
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
 * Type guard to validate LLM metadata objects
 * @param {unknown} value - The value to check
 * @returns {boolean} True if the value is valid LLM metadata
 */
function isLLMMetadata(value: unknown): value is LLM {
  return typeof value === 'object' && 
    value !== null && 
    '$type$' in value && 
    value.$type$ === 'LLM' &&
    'llmName' in value &&
    'architecture' in value &&
    'parameters' in value &&
    'contextLength' in value &&
    'quantization' in value &&
    'temperature' in value &&
    'maxTokens' in value &&
    'capabilities' in value;
}

/**
 * Core model for managing AI assistant functionality
 * Handles:
 * - AI identity and profile management
 * - Chat topic creation and management
 * - Message processing and responses
 * - Model configuration and status tracking
 * - Integration with LLM providers
 * 
 * @class AIAssistantModel
 * @implements {ILLMModel}
 */
export class AIAssistantModel implements ILLMModel {
  private readonly topicModel: TopicModel
  private readonly leuteModel: LeuteModel
  private readonly channelManager: ChannelManager
  private readonly ownerPersonId: SHA256IdHash<Person>
  private readonly ownerProfileId: SHA256IdHash<Profile>
  private readonly settingsManager: SettingsManager
  private currentRoom?: TopicRoom
  private currentLLMData?: LLMChannelData
  private myPersonId?: SHA256IdHash<Person>  // Owner's personId for management
  private unsubscribe?: () => void
  private llmProvider?: ILLMProvider

  /**
   * Creates a new AIAssistantModel instance
   * @param {TopicModel} topicModel - Model for managing chat topics
   * @param {LeuteModel} leuteModel - Model for managing user identities
   * @param {ChannelManager} channelManager - Manager for communication channels
   * @param {SHA256IdHash<Person>} ownerPersonId - ID of the owner's person record
   * @param {SHA256IdHash<Profile>} ownerProfileId - ID of the owner's profile
   * @param {SettingsManager} settingsManager - Manager for system settings
   */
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
  }

  /**
   * Gets the owner's profile ID
   * @returns {SHA256IdHash<Profile>} The profile ID of the owner
   */
  get profileId(): SHA256IdHash<Profile> {
    return this.ownerProfileId;
  }

  /**
   * Gets the channel manager instance
   * @returns {ChannelManager} The channel manager
   */
  getChannelManager(): ChannelManager {
    return this.channelManager;
  }

  /**
   * Gets the current model status including initialization and Metal acceleration state
   * @returns {Promise<Object>} The current model status
   */
  async getModelStatus(): Promise<{
    state: ModelState;
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }> {
    const settings = await this.settingsManager.getValue('llm');
    
    // Type guard for provider settings
    const isProviderSettings = (value: unknown): value is { enabled: boolean; backend?: LLMBackend } => {
      return typeof value === 'object' && value !== null && 'enabled' in value;
    };
    
    const provider = settings?.providers ? 
      Object.entries(settings.providers).find(([_, p]) => isProviderSettings(p) && p.enabled) : undefined;
    
    if (!provider) {
      return {
        state: 'offline',
        isInitialized: false,
        metalEnabled: false,
        metalReason: 'No provider enabled'
      };
    }

    const [providerId] = provider;
    const isLocal = providerId === 'local';
    const llmConfig = await this.settingsManager.getValue('llm');
    const providerConfig = llmConfig?.providers?.[providerId];

    if (!isProviderSettings(providerConfig)) {
      return {
        state: 'error',
        isInitialized: false,
        metalEnabled: false,
        metalReason: 'Invalid provider configuration'
      };
    }

    // Check if backend is specifically 'llama' for Metal acceleration
    const hasMetalBackend = providerConfig.backend === 'llama';
    return {
      state: 'ready',
      isInitialized: true,
      metalEnabled: isLocal && hasMetalBackend,
      metalReason: isLocal && !hasMetalBackend ? 
        'Metal acceleration not available' : undefined
    };
  }

  /**
   * Generates text using the current model
   * @param {GenerateParams} params - Generation parameters
   * @returns {Promise<Object>} The generated text and token count
   * @throws {Error} If the LLM provider is not initialized
   */
  async generate(params: GenerateParams): Promise<{ text: string; tokens: number }> {
    if (!this.llmProvider) {
      throw new Error('LLMProvider not initialized');
    }
    const model = await this.llmProvider.getModel();
    const result = await model.generate(params);
    return {
      text: result.text,
      tokens: result.text.split(/\s+/).length // Approximate token count
    };
  }

  /**
   * Gets the current model configuration
   * @returns {LLM | null} The current model configuration or null if not available
   */
  getCurrentModel(): LLM | null {
    if (!this.llmProvider) {
        return null;
    }
    return this.llmProvider.getCurrentModel() || null;
  }

  /**
   * Check if a model is configured and available
   */
  async isModelAvailable(): Promise<boolean> {
    return !!this.llmProvider;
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
    
    // Get LLM data from channel
    this.currentLLMData = await (this.topicModel as TopicModelExtended).getLLMData(room.topic);
    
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
   * Updates the AI metadata for a profile
   * @param {Profile | ProfileModel} profile - The profile to update
   * @param {Someone | SomeoneModel} someone - The Someone record
   * @param {LLM} metadata - The new metadata
   * @returns {Promise<void>}
   */
  private async updateAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel, metadata: LLM): Promise<void> {
    // Store metadata using one.core helper
    await storeVersionedObject({
        ...metadata,
        $type$: 'LLM'
    });
  }

  /**
   * Processes an AI message using the appropriate model
   */
  private async processAIMessage(message: ObjectData<ChatMessage>): Promise<void> {
    if (!this.currentRoom || !this.myPersonId || !this.currentLLMData) return;

    // Create and store processing status
    const processingStatus: LLMProcessingStatus = {
      messageId: message.channelEntryHash,
      provider: this.currentLLMData.modelType,
      startTime: Date.now()
    };

    const { hash: processingHash } = await storeUnversionedObject(processingStatus);
    await this.currentRoom.sendMessageWithAttachmentAsHash(
      'Processing message...',
      [processingHash],
      this.myPersonId
    );

    try {
      const startTime = Date.now();
      let result: { text: string; tokens: number };

      if (this.currentLLMData.modelType === 'local') {
        if (!this.llmProvider) {
          throw new Error('LLMProvider not initialized');
        }
        const model = await this.llmProvider.getModel();
        const params: GenerateParams = {
          prompt: message.data.text,
          temperature: this.currentLLMData.temperature,
          maxTokens: this.currentLLMData.maxTokens
        };
        result = await this.generate(params);
      } else {
        // Cloud model processing would go here
        throw new Error('Cloud AI not implemented');
      }

      // Create and store AI response
      const response: LLMResponse = {
        messageId: message.channelEntryHash,
        provider: this.currentLLMData.modelType,
        model: this.currentLLMData.llmName,
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      };

      const { hash: responseHash } = await storeUnversionedObject(response);
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        result.text,
        [responseHash],
        this.myPersonId
      );
    } catch (error) {
      console.error('Error processing message:', error);
      throw error;
    }
  }

  /**
   * Handles new messages in the current topic
   */
  private async handleNewMessage(channelId: string): Promise<void> {
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
        channelId,
        orderBy: Order.Descending
    });

    if (!messages || messages.length === 0) return;

    const message = messages[0];
    if (message.data.sender === this.myPersonId) return;

    if (!this.currentLLMData) return;

    try {
        await this.processAIMessage(message);
    } catch (error) {
        console.error('Error handling message:', error);
        
        if (this.currentRoom && this.myPersonId) {
            await this.currentRoom.sendMessage(
                error instanceof Error ? error.message : 'Unknown error',
                this.myPersonId
            );
        }
    }
  }

  /**
   * Clean up model resources when done
   */
  async cleanup(): Promise<void> {
    if (this.llmProvider) {
      await this.llmProvider.cleanup();
      this.llmProvider = undefined;
    }
  }

  /**
   * Import a model from a file
   */
  async importModel(buffer: ArrayBuffer, metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Person ID required');
    }

    if (!this.llmProvider) {
      throw new Error('LLMProvider not initialized');
    }

    // Create temporary file
    const tempPath = `${FileSystem.cacheDirectory}/temp-${Date.now()}.gguf`;
    const binaryBuffer = BufferUtils.fromBinary(buffer);
    const base64Data = binaryBuffer.toString('base64');
    await FileSystem.writeAsStringAsync(tempPath, base64Data, { encoding: FileSystem.EncodingType.Base64 });

    try {
      // Import the model file
      await this.llmProvider.importFromFile(tempPath, metadata);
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
      if (!this.llmProvider) {
        throw new Error('LLMProvider not initialized');
      }
      await this.llmProvider.updateModel(metadata);
    }
  }

  /**
   * Load a model and create necessary topics
   */
  async loadModel(metadata: LLM): Promise<void> {
    // Create LLM topic with channel data
    const topic = await (this.topicModel as TopicModelExtended).createLLMTopic(
        this.ownerPersonId,
        metadata.personId,
        {
            llmName: metadata.llmName,
            modelType: metadata.modelType,
            capabilities: metadata.capabilities,
            personId: metadata.personId,
            temperature: metadata.temperature,
            maxTokens: metadata.maxTokens,
            lastInitialized: Date.now()
        },
        this.ownerPersonId  // Owner is the channel owner
    );

    // Ensure channel exists and is ready
    if (!topic.channel) {
        throw new Error('Topic created without channel ID');
    }

    const channelExists = await this.channelManager.hasChannel(topic.channel, this.ownerPersonId);
    if (!channelExists) {
        console.log('[AIAssistantModel] Creating channel for topic:', topic.id);
        await this.channelManager.createChannel(topic.channel, this.ownerPersonId);
        
        // Verify channel was created
        const channelCreated = await this.channelManager.hasChannel(topic.channel, this.ownerPersonId);
        if (!channelCreated) {
            throw new Error('Failed to create channel for topic');
        }
        console.log('[AIAssistantModel] Channel created and verified for topic:', topic.id);
    }
  }

  async loadModelMetadata(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    // ... rest of the function ...
  }

  async initializeAI(manager: LLMManager): Promise<void> {
    try {
      this.llmProvider = manager;
      // Use manager's identity creation if needed
      const model = await manager.getCurrentModel();
      if (model && model.personId) {
        this.myPersonId = model.personId;
      }
    } catch (err: unknown) {
      console.error('Failed to initialize AI:', err);
      throw err;
    }
  }

  /**
   * Load AI with metadata
   */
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

  /**
   * Update model status
   */
  private async updateModelStatus(personId: SHA256IdHash<Person>, status: ModelState): Promise<void> {
    const profile = await this.leuteModel.getMainProfile(personId);
    if (profile) {
      await profile.setStatus(status, 'lama.ai-assistant');
      await profile.saveAndLoad();
    }
  }

  /**
   * Initialize AI topics
   */
  async initializeAITopics(): Promise<void> {
    // Get current model
    const model = await this.llmProvider?.getModel().catch(err => {
      console.log('[AIAssistantModel] Note: No model available yet:', err);
      return null;
    });
    
    if (!model) {
      console.log('[AIAssistantModel] No model configured yet - skipping topic initialization');
      return;
    }

    // Get model info
    const modelInfo = await this.getModelInfo().catch(err => {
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
      return (t as LLMAssistantTopic).type === 'ai-assistant';
    }) as LLMAssistantTopic | undefined;

    if (!aiTopic) {
      // Create new AI topic
      const mainIdentity = await this.leuteModel.myMainIdentity();
      const topic = await this.topicModel.createOneToOneTopic(
        this.ownerPersonId,
        mainIdentity,
        this.ownerPersonId
      );

      // Store LLM metadata first
      const llmMetadata = await storeVersionedObject({
        $type$: 'LLM' as const,
        llmName: modelInfo.llmName || 'AI Assistant',
        architecture: modelInfo.backend,
        capabilities: ['chat'] as LLMCapability[],
        temperature: 0.7,
        maxTokens: 2048,
        parameters: 1100000000,
        contextLength: 2048,
        quantization: 'int8',
        createdAt: new Date().toISOString(),
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: mainIdentity,
        deleted: false,
        modelType: 'local' as const,
        size: modelInfo.size || 0,
        threads: 4,
        backend: modelInfo.backend === 'llama' || modelInfo.backend === 'gguf' || modelInfo.backend === 'onnx' 
          ? modelInfo.backend 
          : 'llama' as LLMBackend,
        path: modelInfo.path || '',
        loaded: false
      } as LLM);

      // Convert to LLM assistant topic and store
      const baseTopic = {
        $type$: 'Topic',
        id: topic.id,
        channel: topic.channel,
        name: topic.name || ''
      } as Topic;

      const aiTopicData = convertToLLMAssistantTopic(baseTopic, llmMetadata.obj);
      await storeVersionedObject(aiTopicData);
      await this.channelManager.postToChannel(topic.id, aiTopicData);

      // Create journal entry
      await storeVersionedObject({
        $type$: 'JournalEntry',
        timestamp: Date.now(),
        type: 'llm-topic-created',
        data: {
          topicId: topic.id,
          modelId: llmMetadata.obj.path || '',
          llmName: llmMetadata.obj.llmName,
          capabilities: llmMetadata.obj.capabilities,
          architecture: llmMetadata.obj.architecture,
          parameters: llmMetadata.obj.parameters,
          size: llmMetadata.obj.size
        }
      });
    }
  }

  /**
   * Get all AI contacts with proper type assertions
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    const contacts = await this.leuteModel.others();
    const aiContacts: SomeoneModel[] = [];

    for (const someone of contacts) {
      const profile = await someone.mainProfile();
      if (!profile?.loadedVersion) continue;
      aiContacts.push(someone);
    }

    return aiContacts;
  }

  // Fix other error handlers
  private handleError(err: unknown): void {
    console.error('AI error:', err);
  }

  private async handleGenerateError(err: unknown): Promise<void> {
    console.error('Generation error:', err);
  }

  private async handleStreamError(err: unknown): Promise<void> {
    console.error('Stream error:', err);
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<LLMInfo | null> {
    if (!this.llmProvider) {
        throw new Error('LLMProvider not initialized');
    }
    const model = await this.llmProvider.getModel();
    if (!model) {
        return null;
    }
    const currentModel = this.getCurrentModel();
    if (!currentModel) {
        return null;
    }
    return {
        llmName: currentModel.llmName,
        path: currentModel.path || '',
        size: currentModel.size || 0,
        backend: currentModel.backend || 'llama',
        device: 'cpu',
        capabilities: currentModel.capabilities
    };
  }
} 
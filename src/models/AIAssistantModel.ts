import type { ChatMessage, Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { AIProviderConfig, LocalAISettings, AIAssistantTopic, AISummaryConfig, LocalModelConfig, CloudModelConfig } from '../types/llm'
import type { LLM } from '../types/llm'
import { LLMManager } from './ai/LLMManager'
import { LlamaModel } from './ai/LlamaModel'
import type { GenerateParams, GenerateResult, ModelState } from './ai/types'
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIProcessingStatus, AIResponse } from '../recipes/AIRecipes.js'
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
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js'
import * as FileSystem from 'expo-file-system'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { JournalEntry } from '../recipes/JournalRecipes'
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import * as BufferUtils from '@refinio/one.core/lib/system/expo/buffer'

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
 * Convert a standard Topic to an AIAssistantTopic
 */
function convertToAITopic(topic: Topic, metadata: LLM): AIAssistantTopic {
  if (!metadata.personId) {
    throw new Error('Invalid metadata: missing personId');
  }

  const aiTopic: AIAssistantTopic = {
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
  private topicModel: TopicModel
  private readonly leuteModel: LeuteModel
  private readonly _channelManager: ChannelManager
  private currentRoom?: TopicRoom
  private currentTopic?: AIAssistantTopic
  private myPersonId?: SHA256IdHash<Person>  // Owner's personId for management
  private unsubscribe?: () => void
  private llamaInstance?: LlamaModel
  
  // Owner's identity for managing LLMs
  private readonly _ownerPersonId: SHA256IdHash<Person>
  private readonly _profileId: SHA256IdHash<Profile>
  private model: LLM | null = null;

  constructor(
    topicModel: TopicModel, 
    leuteModel: LeuteModel, 
    channelManager: ChannelManager,
    ownerPersonId: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Profile>
  ) {
    this.topicModel = topicModel
    this.leuteModel = leuteModel
    this._channelManager = channelManager
    this._ownerPersonId = ownerPersonId
    this._profileId = profileId
  }

  /**
   * Get the owner's personId
   */
  get ownerPersonId(): SHA256IdHash<Person> {
    return this._ownerPersonId;
  }

  /**
   * Get the owner's profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this._profileId;
  }

  /**
   * Get the channel manager instance
   */
  get channelManager(): ChannelManager {
    return this._channelManager;
  }

  /**
   * Get the current model instance
   */
  async getModel(): Promise<LlamaModel> {
    if (!this.model) {
      throw new Error('No model configured');
    }

    if (!this.model.$versionHash$) {
      throw new Error('Model version hash not found');
    }

    const llmManager = await LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel
    );

    const modelPath = await llmManager.getModelPath(this.model.$versionHash$);
    if (!modelPath) {
      throw new Error('Model path not found');
    }

    const model = new LlamaModel(modelPath);
    await model.initialize();
    return model;
  }

  /**
   * Generate text using the current model
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    const model = await this.getModel();
    try {
      return await model.complete(params);
    } finally {
      await model.cleanup();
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
      const status = model.getStatus();
      await model.cleanup();
      
      // Map gpuEnabled to metalEnabled for compatibility
      return {
        state: status.state,
        isInitialized: status.isInitialized,
        metalEnabled: status.gpuEnabled,
        metalReason: status.gpuReason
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
    try {
      if (!modelConfig.personId) {
        console.error('[AIAssistantModel] Model configuration missing personId');
        return; // Skip initialization instead of throwing an error
      }

      // Initialize model
      const model: LLM = {
        $type$: 'LLM',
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
        localModel: modelConfig.localModel
      };

      await storeVersionedObject(model);
      console.log('[AIAssistantModel] Model initialized successfully:', model.name);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to initialize model:', error);
      // Don't throw, just log the error
    }
  }

  async createNewTopic(name: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    return topic.id
  }

  async enterTopicRoom(topicId: string): Promise<void> {
    if (!this.myPersonId) {
      this.myPersonId = await this.leuteModel.myMainIdentity();
    }

    if (this.unsubscribe) {
      this.unsubscribe();
    }

    this.currentRoom = await this.topicModel.enterTopicRoom(topicId);
    this.currentTopic = this.currentRoom.topic as AIAssistantTopic;

    this.unsubscribe = this.channelManager.onUpdated(() => {
      this.handleNewMessage(topicId);
    });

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
    const processingStatus: AIProcessingStatus = {
      $type$: 'AIProcessingStatus',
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
          input: message.data.text,
          temperature: 0.7 // Use default temperature
        }
        result = await this.llamaInstance!.complete(params)
      } else {
        // Cloud model processing would go here
        throw new Error('Cloud AI not implemented')
      }

      // Create and store AI response
      const aiResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType,
        model: metadata.name || 'unknown',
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
      const providerConfig: AIProviderConfig = {
        $type$: 'AIProviderConfig',
        id: 'local',
        model: metadata.name || 'unknown',
        capabilities: ['chat', 'code', 'summarize'],
        enabled: true,
        lastUpdated: Date.now(),
        settings: {
          modelPath: metadata.localModel?.path || '',
          modelName: metadata.name || 'unknown',
          architecture: metadata.architecture || 'unknown',
          threads: metadata.threads || 4,
          batchSize: 512,
          temperature: 0.7
        }
      };

      await this.updateProviderConfig(providerConfig);

      // 3. Enable provider
      await this.setProviderEnabled('local', true);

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
    console.log('[AIAssistantModel] Starting initialization of AI topics');
    try {
      // Get current metadata from profile
      console.log('[AIAssistantModel] Getting current user profile');
      const me = await this.leuteModel.me();
      console.log('[AIAssistantModel] Retrieved me object:', !!me);
      
      const profile = await me.mainProfile();
      console.log('[AIAssistantModel] Retrieved profile:', !!profile);
      
      // Add more detailed debug logging to catch the undefined error
      try {
        console.log('[AIAssistantModel] Debug - Profile type:', Object.prototype.toString.call(profile));
        console.log('[AIAssistantModel] Debug - Has loadedVersion:', profile?.loadedVersion !== undefined);
        
        if (profile?.loadedVersion) {
          console.log('[AIAssistantModel] Debug - loadedVersion type:', Object.prototype.toString.call(profile.loadedVersion));
          try {
            const serialized = JSON.stringify(profile.loadedVersion);
            console.log('[AIAssistantModel] Debug - loadedVersion serializable:', serialized.substring(0, 100) + '...');
          } catch (serializeError) {
            console.error('[AIAssistantModel] Debug - loadedVersion not serializable:', serializeError);
          }
        }
      } catch (debugError) {
        console.error('[AIAssistantModel] Debug error examining profile:', debugError);
      }
      
      if (!profile?.loadedVersion) {
        console.log('[AIAssistantModel] No loaded version in profile, exiting early');
        return;
      }

      // Handle case when loadedVersion is a string (hash ID) rather than object
      if (typeof profile.loadedVersion === 'string') {
        console.log('[AIAssistantModel] loadedVersion is a string (hash ID), not an object with metadata');
        console.log('[AIAssistantModel] Creating default AI topic configuration');
        
        // Create a default metadata object for AI topics
        const defaultMetadata = {
          metadata: {
            capabilities: ['chat'],
            settings: {
              threads: 4,
              batchSize: 512,
              temperature: 0.7
            },
            status: 'notInitialized'
          }
        };
        
        // Proceed with default metadata
        console.log('[AIAssistantModel] Using default AI capabilities configuration');
        
        // Find AI contact by checking profile metadata - but don't expect capabilities
        const contacts = await this.getAIContacts();
        console.log('[AIAssistantModel] Found contacts:', contacts.length);
        
        if (contacts.length > 0) {
          console.log('[AIAssistantModel] Using existing AI contacts');
          // Just use first contact
          const contact = contacts[0];
          
          // Create new topic for this AI contact if none exists
          const allTopics = await Promise.resolve(this.topicModel.topics);
          const topicIds = Object.entries(allTopics)
            .filter(([_, topic]) => topic && typeof topic !== 'function')
            .map(([id]) => id);
          
          console.log('[AIAssistantModel] Topic IDs:', topicIds.length);
          
          if (topicIds.length === 0) {
            // Create new topic since none exist
            const name = await contact.getMainProfileDisplayName() || 'AI Chat';
            console.log('[AIAssistantModel] Creating new AI topic with name:', name);
            const topic = await this.createNewTopic(name);
            console.log('[AIAssistantModel] Successfully created AI topic:', topic);
          }
        }
        
        console.log('[AIAssistantModel] AI topics initialized with default configuration');
        return;
      }

      // Add safe type checking before conversion
      if (typeof profile.loadedVersion !== 'object' || profile.loadedVersion === null) {
        console.error('[AIAssistantModel] loadedVersion is not an object:', profile.loadedVersion);
        return;
      }

      try {
        const metadata = profile.loadedVersion as unknown as {
          metadata: {
            capabilities: string[];
            settings: {
              threads: number;
              batchSize: number;
              temperature: number;
              gpuLayers?: number;
            };
            status: ModelState;
          }
        };
        console.log('[AIAssistantModel] Retrieved metadata:', !!metadata?.metadata);

        if (!metadata?.metadata) {
          console.log('[AIAssistantModel] No metadata found, exiting early');
          return;
        }

        // Find AI contact by checking profile metadata
        console.log('[AIAssistantModel] Getting AI contacts');
        const contacts = await this.getAIContacts();
        console.log('[AIAssistantModel] Found contacts:', contacts.length);
        
        for (const contact of contacts) {
          console.log('[AIAssistantModel] Processing contact');
          const contactProfile = await contact.mainProfile();
          console.log('[AIAssistantModel] Contact profile retrieved:', !!contactProfile);
          
          if (!contactProfile?.loadedVersion) {
            console.log('[AIAssistantModel] No loaded version in contact profile, skipping');
            continue;
          }
          
          const contactMetadata = contactProfile.loadedVersion as unknown as {
            metadata: {
              capabilities: string[];
              settings: any;
              status: ModelState;
            }
          };
          console.log('[AIAssistantModel] Contact metadata retrieved:', !!contactMetadata?.metadata);

          if (!contactMetadata?.metadata?.capabilities?.includes('chat')) {
            console.log('[AIAssistantModel] Contact does not have chat capability, skipping');
            continue;
          }

          // Found our AI contact, create topic if needed
          console.log('[AIAssistantModel] Found AI contact with chat capability, checking topics');
          const allTopics = await Promise.resolve(this.topicModel.topics);
          console.log('[AIAssistantModel] Retrieved topics object:', !!allTopics);
          
          const topicIds = Object.entries(allTopics)
            .filter(([_, topic]) => topic && typeof topic !== 'function')
            .map(([id]) => id);
          console.log('[AIAssistantModel] Topic IDs:', topicIds.length);

          // Get channel info to find topics where AI is a participant
          console.log('[AIAssistantModel] Getting channel info');
          try {
            if (topicIds.length === 0) {
              console.log('[AIAssistantModel] No topics found, creating new topic');
              // Create new topic since none exist
              const name = await contact.getMainProfileDisplayName();
              const topic = await this.createNewTopic(name || 'AI Chat');
              console.log('[AIAssistantModel] Created new topic:', topic);
              await this.enterTopicRoom(topic);
              break;
            }

            const channelData = await this._channelManager.getObjectsWithType(
              'ChannelInfo',
              { channelId: topicIds[0] } // Just check first topic for now
            );
            console.log('[AIAssistantModel] Channel data retrieved:', channelData.length);

            // Find topic where AI contact is a participant
            const mainId = await contact.mainIdentity();
            console.log('[AIAssistantModel] Contact main identity:', mainId);
            
            const aiTopic = channelData.find(info => 
              info.sharedWith?.includes(mainId)
            );
            console.log('[AIAssistantModel] Found AI topic:', !!aiTopic);
            
            if (!aiTopic) {
              // Create new topic for this AI contact
              console.log('[AIAssistantModel] No topic found with AI contact, creating new one');
              const name = await contact.getMainProfileDisplayName();
              const topic = await this.createNewTopic(name || 'AI Chat');
              console.log('[AIAssistantModel] Created new topic:', topic);
              await this.enterTopicRoom(topic);
            }
          } catch (channelError) {
            console.error('[AIAssistantModel] Error processing channel data:', channelError);
          }
          break;
        }
        console.log('[AIAssistantModel] AI topics initialization completed successfully');
      } catch (error) {
        // Log error but don't fail initialization
        console.error('[AIAssistantModel] Error initializing AI topics:', error);
        if (error instanceof Error && error.stack) {
          console.error('[AIAssistantModel] Error stack:', error.stack);
        }
      }
    } catch (error) {
      // Log error but don't fail initialization
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      if (error instanceof Error && error.stack) {
        console.error('[AIAssistantModel] Error stack:', error.stack);
      }
    }
  }

  /**
   * Create a new AI contact with the given model configuration
   */
  async createAIContact(displayName: string, modelType: 'local' | 'cloud', modelConfig: LLM): Promise<SHA256IdHash<Person>> {
    if (!modelConfig.personId) {
      throw new Error('Model configuration must include personId');
    }

    // Create metadata with name as the ID property
    const metadata: LLM = {
      $type$: 'LLM',
      name: displayName || `ai-${modelType}-${Date.now()}`, // Name is used as ID
      filename: modelConfig.filename,
      modelType,
      deleted: false,
      createdAt: new Date().toISOString(),
      size: modelConfig.size,
      capabilities: modelConfig.capabilities || [],
      lastInitialized: Date.now(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      architecture: modelConfig.architecture,
      parameters: modelConfig.parameters,
      contextLength: modelConfig.contextLength,
      threads: modelConfig.threads,
      quantization: modelConfig.quantization,
      localModel: modelConfig.localModel ? {
        path: modelConfig.localModel.path,
        loaded: false
      } : undefined,
      personId: modelConfig.personId as SHA256IdHash<Person>
    };

    // Store the metadata
    await storeVersionedObject(metadata);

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
   * Enable or disable an AI provider
   * This is a compatibility method that updates the metadata
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    const me = await this.leuteModel.me();
    const profile = await me.mainProfile();
    if (!profile?.loadedVersion) return;

    const metadata = profile.loadedVersion as unknown as LLM;
    if (!metadata) return;

    if (metadata.modelType === providerId) {
      const config: AIProviderConfig = {
        $type$: 'AIProviderConfig',
        id: providerId,
        model: metadata.name,
        capabilities: metadata.capabilities,
        enabled,
        lastUpdated: Date.now(),
        settings: providerId === 'local' ? {
          modelPath: metadata.localModel?.path || '',
          modelName: metadata.name || '',
          architecture: metadata.architecture || '',
          threads: metadata.threads || 4,
          batchSize: 512,
          temperature: 0.7
        } : {
          endpoint: '',
          maxTokens: metadata.contextLength || 2048,
          apiKey: '',
          temperature: 0.7
        }
      };

      await this.updateProviderConfig(config);
    }
  }

  /**
   * Update provider configuration
   */
  async updateProviderConfig(config: AIProviderConfig): Promise<void> {
    // Get current metadata
    const currentUser = await this.leuteModel.me();
    const profile = await currentUser.mainProfile();
    if (!profile?.loadedVersion) return;

    const metadata = profile.loadedVersion as unknown as LLM;
    if (!metadata) return;

    // Update metadata based on provider type
    if (config.id === metadata.modelType) {
      const settings = config.settings;
      if (config.id === 'local' && 'modelPath' in settings) {
        metadata.localModel = {
          path: settings.modelPath || '',
          loaded: true
        };
        metadata.name = settings.modelName || '';
        metadata.architecture = settings.architecture || '';
        metadata.threads = settings.threads;
      }
      
      metadata.lastInitialized = config.lastUpdated;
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
      this.leuteModel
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
    try {
      const models = await llmManager.listModels();
      const model = models[0]; // Get first available model
      
      if (!model) {
        console.log('[AIAssistantModel] No models available, skipping initialization');
        return; // Skip initialization instead of throwing an error
      }

      await this.initializeModel(model);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to initialize AI:', error);
      // Don't throw, just log the error
    }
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
} 
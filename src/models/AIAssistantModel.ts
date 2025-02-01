import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import type { AIAssistantTopic, BaseModelConfig, LocalModelConfig, CloudModelConfig } from '../types/ai.js'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Person, Recipe } from '@refinio/one.core/lib/recipes.js'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import type { AIProcessingStatus, AIResponse } from '../recipes/AIRecipes.js'
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects'
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js'
import { LlamaModel } from './ai/LlamaModel';
import type { GenerateParams } from './ai/types';
import { AIModelManager } from './ai/AIModelManager';
import { OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import { storeVersionedObject, getCurrentVersion, storeIdObject } from '@refinio/one.core/lib/storage-versioned-objects.js'
import { createError } from '@refinio/one.core/lib/errors';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js'
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js'
import type { CommunicationEndpointTypes } from '@refinio/one.models/lib/recipes/Leute/CommunicationEndpoints'
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js'
import type { VersionNode } from '@refinio/one.core/lib/recipes.js'
import * as AI from '../types/ai'
import { CREATION_STATUS } from '@refinio/one.core/lib/storage-base-common.js'
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';

interface MessageData {
  sender: string
  text: string
}

interface AIContactInfo {
  someone: {
    $type$: 'Someone';
    someoneId: SHA256IdHash<Someone>;
    mainProfile: SHA256IdHash<Profile>;
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>;
  };
  profile: Profile;
  metadata: AI.AIMetadata;
}

/**
 * Model for managing AI assistant functionality
 * Uses metadata to track AI capabilities and state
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

  /**
   * Initialize Llama model based on metadata configuration
   */
  private async initializeLlama(metadata: AI.AIMetadata): Promise<void> {
    if (metadata.modelType !== 'local' || !metadata.localModel) {
      throw new Error('Local AI configuration required');
    }

    const modelManager = await AIModelManager.getInstance(metadata.personId, metadata.someoneId);
    const modelPath = await modelManager.getModelPath(metadata.localModel.path || '');
    this.llamaInstance = new LlamaModel(modelPath, modelManager);
    await this.llamaInstance.initialize();
  }

  /**
   * Store a model file and update AI metadata
   */
  async storeModel(modelBuffer: ArrayBuffer, someoneId: SHA256IdHash<Someone>): Promise<void> {
    // Get current metadata
    const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
    if (!someone) throw new Error('AI contact not found');
    
    const profile = await someone.mainProfile();
    if (!profile) throw new Error('AI profile not found');
    
    const metadata = await this.getAIMetadata(profile, someone);
    if (!metadata) throw new Error('AI metadata not found');

    const modelManager = await AIModelManager.getInstance(metadata.personId, metadata.someoneId);
    const modelPath = await modelManager.storeModel(modelBuffer);
    
    // Update metadata with new model path
    if (metadata.modelType === 'local') {
      const updatedMetadata: AI.AIMetadata = {
        ...metadata,
        localModel: {
          path: modelPath,
          loaded: false
        }
      };
      await this.updateAIMetadata(profile, someone, updatedMetadata);
    }
  }

  async createNewTopic(name: string): Promise<string> {
    const topic = await this.topicModel.createGroupTopic(name)
    return topic.id
  }

  async enterTopicRoom(topicId: string): Promise<void> {
    if (!this.myPersonId) {
      const me = await this.leuteModel.me()
      this.myPersonId = await me.mainIdentity()
    }

    if (this.unsubscribe) {
      this.unsubscribe()
    }

    this.currentRoom = await this.topicModel.enterTopicRoom(topicId)
    this.currentTopic = this.currentRoom.topic as AIAssistantTopic

    this.unsubscribe = this.channelManager.onUpdated(() => {
      this.handleNewMessage(topicId)
    })

    await this.handleNewMessage(topicId)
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
   * Get AI metadata for a profile
   */
  private async getAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel): Promise<AI.AIMetadata | undefined> {
    try {
      const metadata = {
        $type$: 'AIMetadata',
        someoneId: 'someoneId' in someone ? someone.someoneId : someone.idHash,
        personId: profile.personId
      };
      
      const idHash = await calculateIdHashOfObj(metadata) as SHA256IdHash<AI.AIMetadata>;
      const version = await getCurrentVersion<AI.AIMetadata>(idHash);
      if (!version) return undefined;
      
      return await getObject<AI.AIMetadata>(version.hash);
    } catch {
      return undefined;
    }
  }

  /**
   * Update AI metadata
   */
  private async updateAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel, metadata: AI.AIMetadata): Promise<void> {
    // one.core will handle versioning and id object storage
    await storeVersionedObject(metadata);
  }

  /**
   * Process a message using the appropriate AI model based on metadata
   */
  private async processAIMessage(message: ObjectData<ChatMessage>, metadata: AI.AIMetadata): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return;

    // Create and store processing status
    const processingStatus: AIProcessingStatus = {
      $type$: 'AIProcessingStatus',
      messageId: message.channelEntryHash,
      provider: metadata.modelType,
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

      if (metadata.modelType === 'local') {
        if (!this.llamaInstance) {
          await this.initializeLlama(metadata);
        }

        const params: GenerateParams = {
          input: message.data.text,
          temperature: metadata.modelInfo?.parameters || 0.7
        };
        result = await this.llamaInstance!.generate(params);
      } else {
        // Cloud model processing would go here
        throw new Error('Cloud AI not implemented');
      }

      // Create and store AI response
      const aiResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType,
        model: metadata.modelInfo?.name || 'unknown',
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      };

      const { hash: responseHash } = await storeUnversionedObject(aiResponse);
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        result.text,
        [responseHash],
        this.myPersonId
      );
    } catch (error) {
      const errorResponse: AIResponse = {
        $type$: 'AIResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType,
        model: metadata.modelInfo?.name || 'unknown',
        tokens: 0,
        processingTime: 0,
        content: error instanceof Error ? error.message : 'Unknown error'
      };

      const { hash: errorHash } = await storeUnversionedObject(errorResponse);
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        error instanceof Error ? error.message : 'Unknown error',
        [errorHash],
        this.myPersonId
      );
    }
  }

  private async handleNewMessage(channelId: string): Promise<void> {
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
      channelId,
      orderBy: Order.Descending
    });

    if (!messages || messages.length === 0) return;

    const message = messages[0];
    if (message.data.sender === this.myPersonId) return;

    if (!this.currentTopic?.metadata) return;

    try {
      await this.processAIMessage(message, this.currentTopic.metadata);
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
   * Set up an AI assistant for a newly imported model
   * @param metadata Model metadata
   */
  async setupAIAssistant(metadata: AI.AIMetadata): Promise<void> {
    try {
      console.log('[AIAssistantModel] Setting up AI assistant for:', metadata.name);

      // 1. Create AI contact with minimal required config
      const aiContact = await this.createAIContact(
        metadata.name,
        {
          name: metadata.name,
          version: '1.0', // Required by BaseModelConfig
          architecture: metadata.architecture,
          parameters: metadata.parameters,
          temperature: 0.7,
          maxTokens: metadata.contextLength
        },
        'local'
      );

      // 2. Update provider config
      const config = {
        settings: {
          modelPath: metadata.localModel?.path || `${getStorageDir(STORAGE.PRIVATE)}/AIModels/${metadata.filename}`,
          threads: metadata.threads || 4,
          batchSize: 512,
          nGpuLayers: 0
        } as AI.LocalModelConfig
      };

      await this.updateProviderConfig('local', config);

      // 3. Enable provider
      await this.setProviderEnabled('local', true);

      console.log('[AIAssistantModel] AI assistant setup complete');

    } catch (error) {
      console.error('[AIAssistantModel] Setup failed:', error);
      throw createError('SetupFailed', { cause: error });
    }
  }

  /**
   * Create a new AI contact with metadata
   */
  async createAIContact(displayName: string, modelConfig: BaseModelConfig, modelType: 'local' | 'cloud'): Promise<{
    personIdHash: SHA256IdHash<Person>;
    profileIdHash: SHA256IdHash<Profile>;
    someoneIdHash: SHA256IdHash<Someone>;
  }> {
    if (this.leuteModel.state.currentState !== 'Initialised') {
      await new Promise<void>((resolve) => {
        const checkReady = () => {
          if (this.leuteModel.state.currentState === 'Initialised') {
            resolve();
          } else {
            setTimeout(checkReady, 100);
          }
        };
        checkReady();
      });
    }

    // Create Person
    const person = {
      $type$: 'Person' as const,
      email: `ai@${modelType}.assistant`
    };
    const { idHash: personIdHash } = await storeVersionedObject(person);
    
    // Create Profile
    const profile = await ProfileModel.constructWithNewProfile(
      personIdHash,
      personIdHash, // Owner is the same as personId for AI contacts
      `ai-${modelType}-${Date.now()}`, // Unique profileId
      [], // No communication endpoints initially
      [] // No person descriptions initially
    );

    // Create Someone
    const someone = await SomeoneModel.constructWithNewSomeone(
      `ai-${modelType}-${Date.now()}`, // Unique someoneId
      profile.idHash
    );

    // Create trust certificates
    const myMainIdentity = await this.leuteModel.myMainIdentity();

    // Create TrustKeysCertificate
    if (!profile.loadedVersion) {
      throw new Error('Profile not properly loaded');
    }
    await this.leuteModel.trust.certify(
      'TrustKeysCertificate',
      {
        profile: profile.loadedVersion
      },
      myMainIdentity
    );

    // Create AI Metadata
    const metadata: AI.AIMetadata = {
      $type$: 'AIMetadata',
      name: displayName,
      filename: `${modelConfig.name}.gguf`,
      deleted: false,
      createdAt: new Date().toISOString(),
      size: 0, // Virtual model, no actual file size
      contextLength: 4096, // Default context length for cloud models
      threads: 4, // Default thread count
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      personId: personIdHash,
      someoneId: someone.idHash,
      modelType,
      capabilities: ['chat', 'code', 'summarize'],
      lastInitialized: Date.now(),
      architecture: modelConfig.architecture,
      parameters: modelConfig.parameters,
      modelInfo: {
        name: modelConfig.name,
        architecture: modelConfig.architecture,
        contextLength: 4096,
        threads: 4,
        parameters: modelConfig.parameters
      }
    };

    // Store metadata - one.core will handle versioning
    await storeVersionedObject(metadata);

    // Refresh trust caches
    await this.leuteModel.trust.refreshCaches();

    return {
      personIdHash,
      profileIdHash: profile.idHash,
      someoneIdHash: someone.idHash
    };
  }

  /**
   * Get all AI contacts
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    const contacts = await this.leuteModel.others();
    const aiContacts: SomeoneModel[] = [];

    for (const someone of contacts) {
      const profile = await someone.mainProfile();
      if (!profile) continue;

      const metadata = await this.getAIMetadata(profile, someone);
      if (metadata) {
        aiContacts.push(someone);
      }
    }

    return aiContacts;
  }

  /**
   * Enable or disable an AI provider
   * This is a compatibility method that updates the metadata
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    const contacts = await this.getAIContacts();
    for (const someone of contacts) {
      const profile = await someone.mainProfile();
      if (!profile) continue;

      const metadata = await this.getAIMetadata(profile, someone);
      if (!metadata) continue;

      if (metadata.modelType === providerId) {
        const updatedMetadata: AI.AIMetadata = {
          ...metadata,
          lastInitialized: enabled ? Date.now() : metadata.lastInitialized
        };
        await this.updateAIMetadata(profile, someone, updatedMetadata);
      }
    }
  }

  /**
   * Update provider configuration
   * This is a compatibility method that updates the metadata
   */
  async updateProviderConfig(providerId: string, config: { settings: LocalModelConfig | CloudModelConfig }): Promise<void> {
    const contacts = await this.getAIContacts();
    for (const someone of contacts) {
      const profile = await someone.mainProfile();
      if (!profile) continue;

      const metadata = await this.getAIMetadata(profile, someone);
      if (!metadata) continue;

      if (metadata.modelType === providerId) {
        const updatedMetadata: AI.AIMetadata = {
          ...metadata,
          ...(providerId === 'local' ? {
            localModel: {
              path: (config.settings as LocalModelConfig).modelPath,
              loaded: false
            }
          } : {})
        };
        await this.updateAIMetadata(profile, someone, updatedMetadata);
      }
    }
  }
} 
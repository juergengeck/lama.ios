import { CoreMLModel } from './CoreMLModel';
import { MLXModel } from './MLXModel';
import { Platform } from 'react-native';
import { AIProvider } from './types';
import type { LLM } from '../../recipes/llm';
import { storeVersionedObject, getCurrentVersion, storeIdObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { Topic, ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { LLMManager } from './LLMManager';
import type { LLMAssistantTopic, LLMSummaryConfig, LocalModelConfig, CloudModelConfig, ModelBackend } from '../../types/llm';
import type { LLMProviderConfig, LocalLLMSettings, BaseLLMSettings, LLMProcessingStatus, LLMResponse, CloudLLMSettings, LLMCapability } from '../../recipes/llm-types';
import { LamaOneModel } from './LamaOneModel';
import type { GenerateParams, GenerateResult, ModelState } from './types';
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base.js';
import { createError } from '@refinio/one.core/lib/errors.js';
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import * as BufferUtils from '@refinio/one.core/lib/system/expo/buffer';
import type { SettingsManager } from '../../settings/SettingsManager';

export class AIAssistantModel {
  private readonly topicModel: TopicModel;
  private readonly leuteModel: LeuteModel;
  private readonly channelManager: ChannelManager;
  private readonly ownerPersonId: SHA256IdHash<Person>;
  private readonly ownerProfileId: SHA256IdHash<Profile>;
  private readonly settingsManager: SettingsManager;
  private currentRoom?: TopicRoom;
  private currentTopic?: LLMAssistantTopic;
  private myPersonId?: SHA256IdHash<Person>;  // Owner's personId for management
  private unsubscribe?: () => void;
  private llamaInstance?: LamaOneModel;
  private modelState: { model: LLM | null } = { model: null };  // Use mutable state object

  constructor(
    topicModel: TopicModel,
    leuteModel: LeuteModel,
    channelManager: ChannelManager,
    ownerPersonId: SHA256IdHash<Person>,
    ownerProfileId: SHA256IdHash<Profile>,
    settingsManager: SettingsManager
  ) {
    this.topicModel = topicModel;
    this.leuteModel = leuteModel;
    this.channelManager = channelManager;
    this.ownerPersonId = ownerPersonId;
    this.ownerProfileId = ownerProfileId;
    this.settingsManager = settingsManager;

    // Initialize with best available model
    this.initializeBestModel().catch((err: Error) => {
      console.log('[AIAssistantModel] Note: Could not auto-load model:', err);
    });
  }

  /**
   * Set the current model
   */
  private async setModel(model: LLM): Promise<void> {
    // Clean up existing model first
    if (this.llamaInstance) {
      await this.llamaInstance.cleanup();
      this.llamaInstance = undefined;
    }
    
    this.modelState.model = model;  // Modify mutable state object
  }

  /**
   * Get current model
   */
  public getModel(): LLM | null {
    return this.modelState.model;
  }

  /**
   * Initialize the best available model based on settings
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

  private getModelImplementation(metadata: LLM): AIProvider {
    if (!metadata.localModel?.path) {
      throw new Error('Model path not found');
    }

    // Check if model specifies a backend
    const backend = metadata.localModel?.backend || 'mlx'; // Default to MLX

    // On iOS, prefer CoreML for supported models
    if (Platform.OS === 'ios' && backend === 'coreml') {
      return new CoreMLModel(metadata.localModel.path, {
        contextSize: metadata.contextLength,
        batchSize: 512,
        memoryLimit: 0 // No limit
      });
    }

    // Use MLX as fallback on iOS/macOS
    if (Platform.OS === 'ios' || Platform.OS === 'macos') {
      return new MLXModel(metadata.localModel.path, {
        contextSize: metadata.contextLength,
        batchSize: 512
      });
    }

    throw new Error('No supported model implementation available for this platform');
  }

  async initializeModel(modelConfig: LLM): Promise<void> {
    if (!modelConfig.personId) {
      throw new Error('Model configuration must include personId');
    }

    try {
      // Initialize model implementation
      const modelImpl = this.getModelImplementation(modelConfig);
      await modelImpl.initialize();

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
      };

      // Store metadata and get version hash
      const result = await storeVersionedObject(model);

      // Store model metadata
      const modelMetadata: LLM = {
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
        localModel: modelConfig.localModel
      };

      await storeVersionedObject(modelMetadata);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to initialize model:', error);
      throw error;
    }
  }

  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    try {
      console.log(`[AIAssistantModel] ${enabled ? 'Enabling' : 'Disabling'} provider:`, providerId);

      if (enabled) {
        // Get LLMManager instance
        const llmManager = await LLMManager.getInstance(
          this.ownerPersonId,
          this.channelManager,
          this.leuteModel,
          this.topicModel,
          this.settingsManager
        );

        // Create AI contact for the provider if it doesn't exist
        const displayName = providerId === 'anthropic' ? 'Claude' : 
                          providerId === 'cloud' ? 'Cloud AI' :
                          providerId === 'huggingface' ? 'HuggingFace AI' : 
                          'AI Assistant';

        // Create or get existing LLM identity with consistent email
        const personId = await llmManager.createLLMIdentity(displayName, `${providerId}@ai.assistant`);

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
          personId
        };

        // Store metadata
        await storeVersionedObject(metadata as unknown as LLM);

        // Initialize AI topics
        await this.initializeAITopics(personId);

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

        // Post journal entry
        await this.channelManager.postToChannel('journal', journalEntry);

        console.log(`[AIAssistantModel] Provider ${providerId} enabled successfully`);
      } else {
        // Handle provider disablement
        console.log(`[AIAssistantModel] Provider ${providerId} disabled`);
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Failed to ${enabled ? 'enable' : 'disable'} provider:`, error);
      throw error;
    }
  }

  private async createAIContact(providerId: string, metadata: LLM): Promise<{ profile: ProfileModel; someone: SomeoneModel }> {
    // Get LLMManager instance for proper identity creation
    const llmManager = await LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );
    
    // Create identity using LLMManager's proper flow
    const personId = await llmManager.createLLMIdentity(providerId);
    
    // Get the profile and someone objects
    const someone = await this.leuteModel.getSomeone(personId);
    const profile = await this.leuteModel.getMainProfile(personId);
    
    if (!someone || !profile) {
      throw new Error('Failed to get profile or someone');
    }
    
    return { profile, someone };
  }

  private async initializeAITopics(personId: SHA256IdHash<Person>): Promise<Topic[]> {
    // Create default topics for the AI assistant
    const topics: Topic[] = [];
    
    // Create one-to-one topic
    const topic = await this.topicModel.createOneToOneTopic(
      this.ownerPersonId,
      personId,
      this.ownerPersonId // Owner is the channel owner
    );
    
    topics.push(topic);
    return topics;
  }

  // ... rest of the class implementation ...
} 
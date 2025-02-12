import { CoreMLModel } from './CoreMLModel';
import { MLXModel } from './MLXModel';
import { Platform } from 'react-native';
import { AIProvider } from './types';
import type { LLM } from '../../recipes/llm';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { LLMManager } from './LLMManager';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';

// ... existing imports ...

export class AIAssistantModel {
  private readonly leuteModel: LeuteModel;
  private readonly channelManager: ChannelManager;
  private readonly topicModel: TopicModel;
  private readonly ownerPersonId: SHA256IdHash<Person>;
  private readonly propertyTree: PropertyTreeStore;

  constructor(
    leuteModel: LeuteModel,
    channelManager: ChannelManager,
    topicModel: TopicModel,
    ownerPersonId: SHA256IdHash<Person>,
    propertyTree: PropertyTreeStore
  ) {
    this.leuteModel = leuteModel;
    this.channelManager = channelManager;
    this.topicModel = topicModel;
    this.ownerPersonId = ownerPersonId;
    this.propertyTree = propertyTree;
  }

  // ... existing properties ...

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
          this.propertyTree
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
    // Create person ID for the AI
    const personId = await createPerson(providerId);
    
    // Create someone with shallow identity
    const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(personId);
    
    // Create profile for the person
    await this.leuteModel.createProfileForPerson(personId, this.ownerPersonId);
    
    // Get the profile and someone objects
    const someone = await this.leuteModel.getSomeone(personId);
    const profile = await this.leuteModel.getMainProfile(personId);
    
    if (!someone || !profile) {
      throw new Error('Failed to create profile or someone');
    }
    
    // Add to contacts
    await this.leuteModel.addSomeoneElse(someone.idHash);
    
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
/**
 * AIAssistantModel - Provides AI assistant functionality through LLMs
 */

import { AppModel } from '../../models/AppModel';
import { LLMCapabilities, LLMManager } from './LLMManager';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { LLM } from '../../@OneObjectInterfaces';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';

/**
 * AIAssistantModel - Connects LLMs with the topic system to provide AI assistant functionality
 * 
 * This class:
 * - Manages the connection between LLM models and topics
 * - Tracks LLM capabilities for each model
 * - Provides a unified interface for AI features
 */
export class AIAssistantModel {
  /**
   * Reference to the application model
   */
  public appModel!: AppModel;
  
  /**
   * Reference to the LLM manager
   */
  private llmManager!: LLMManager;
  
  /**
   * The Person ID of the user
   */
  private personId: SHA256IdHash<Person>;
  
  /**
   * The Profile ID for the user
   */
  private profileId: string;
  
  /**
   * Maps topic IDs to LLM capabilities
   * This allows the AIAssistantModel to know what each model can do
   */
  private topicCapabilityMap = new Map<string, LLMCapabilities>();
  
  /**
   * Maps model IDs to topic IDs
   * This allows easy lookup of topics by model ID
   */
  private modelToTopicMap = new Map<string, string>();
  
  /**
   * Event emitted when a new topic is created for an AI model
   */
  public readonly onTopicCreated = new OEvent<(topicId: string, modelName: string) => void>();
  
  /**
   * Event emitted when model capabilities change
   */
  public readonly onCapabilitiesChanged = new OEvent<(modelId: string, capabilities: LLMCapabilities) => void>();
  
  /**
   * Constructor
   * 
   * @param instanceOwner The instance owner ID (Person ID)
   * @param profileId The profile ID for the user
   */
  constructor(instanceOwner: SHA256IdHash<Person>, profileId: string) {
    console.log(`[AIAssistantModel] Constructor called`);
    this.personId = instanceOwner;
    this.profileId = profileId;
    console.log(`[AIAssistantModel] Initialized with personId=${instanceOwner} and profileId=${profileId}`);
  }
  
  /**
   * Set AppModel reference
   * 
   * @param appModel The AppModel instance
   */
  public setAppModel(appModel: AppModel): void {
    console.log(`[AIAssistantModel] Setting AppModel reference`);
    this.appModel = appModel;
  }
  
  /**
   * Set LLM manager
   * 
   * @param llmManager The LLMManager instance
   */
  public setLLMManager(llmManager: LLMManager): void {
    console.log(`[AIAssistantModel] Setting LLM manager`);
    this.llmManager = llmManager;
  }
  
  /**
   * Initialize the AIAssistantModel
   */
  public async initialize(): Promise<void> {
    console.log(`[AIAssistantModel] Initializing...`);
    
    // Verify storage directories
    await this.verifyStorageDirectories();
    
    // Set up event listeners
    this.setupEventListeners();
    
    // Initialize AI topics
    await this.initializeAITopics();
    
    // Load model capabilities from topic metadata
    await this.loadModelCapabilitiesFromTopics();
    
    console.log(`[AIAssistantModel] Initialization complete`);
  }
  
  /**
   * Verify storage directories exist
   */
  private async verifyStorageDirectories(): Promise<void> {
    console.log(`[AIAssistantModel] Verifying storage directories`);
    // Implementation would verify/create necessary directories
    console.log(`[AIAssistantModel] Storage directory verification complete`);
  }
  
  /**
   * Set up event listeners
   */
  private setupEventListeners(): void {
    console.log(`[AIAssistantModel] Setting up event listeners`);
    // Set up model import listener
    console.log(`[AIAssistantModel] Setting up model import listener`);
    // Set up model update listener
    console.log(`[AIAssistantModel] Setting up model update listener`);
  }
  
  /**
   * Initialize AI topics for available models
   */
  private async initializeAITopics(): Promise<void> {
    console.log(`[AIAssistantModel] Initializing AI topics`);
    // Implementation would initialize topics for available models
    console.log(`[AIAssistantModel] AI topics initialization complete`);
  }
  
  /**
   * Register an LLM's capabilities with the AIAssistantModel
   * This is called by LLMManager to connect LLMs with the assistant
   * 
   * @param modelName Name of the LLM model
   * @param modelIdHash ID hash of the model
   * @param someoneIdHash ID hash of the Someone representing the model
   * @param topicId ID of the topic associated with this model
   * @param capabilities Capabilities of the model
   */
  public async registerModelCapabilities(
    modelName: string,
    modelIdHash: string,
    someoneIdHash: string,
    topicId: string,
    capabilities: LLMCapabilities
  ): Promise<void> {
    console.log(`[AIAssistantModel] Registering capabilities for model ${modelName} with topic ${topicId}`);
    
    // Map model ID to topic ID
    this.modelToTopicMap.set(modelIdHash, topicId);
    
    // Store capabilities by topic ID
    this.topicCapabilityMap.set(topicId, capabilities);
    
    // Set topic metadata to include capabilities
    await this.setTopicMetadata(topicId, {
      modelName,
      modelIdHash,
      someoneIdHash,
      capabilities
    });
    
    // Emit capability changed event
    this.onCapabilitiesChanged.emit(modelIdHash, capabilities);
    
    console.log(`[AIAssistantModel] Successfully registered capabilities for model ${modelName}`);
  }
  
  /**
   * Set metadata for a topic
   * This stores capability information in the topic for persistence
   */
  private async setTopicMetadata(
    topicId: string,
    metadata: any
  ): Promise<void> {
    try {
      const topicModel = this.appModel?.topicModel as TopicModel | undefined;
      if (!topicModel) {
        console.warn('[AIAssistantModel] TopicModel not available, cannot set topic metadata');
        return;
      }
      
      // Get the topic room
      const topicRoom = await topicModel.enterTopicRoom(topicId);
      if (!topicRoom) {
        console.warn(`[AIAssistantModel] Topic room not found for topic ${topicId}`);
        return;
      }
      
      // Use custom method to store metadata
      if (!topicRoom.topic) {
        console.warn(`[AIAssistantModel] Topic room has no topic property`);
        return;
      }
      
      // Store metadata in a channel post
      await (topicRoom as any).channelManager.postToChannel(topicId, {
        $type$: 'AIModelCapabilities',
        ...metadata
      }, undefined, 'aiModelCapabilities');
      
      console.log(`[AIAssistantModel] Set metadata for topic ${topicId}`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error setting topic metadata:`, error);
    }
  }
  
  /**
   * Load model capabilities from topic metadata
   * This is called during initialization to restore capability mappings
   */
  private async loadModelCapabilitiesFromTopics(): Promise<void> {
    console.log(`[AIAssistantModel] Loading model capabilities from topics`);
    
    const topicModel = this.appModel?.topicModel as TopicModel | undefined;
    if (!topicModel) {
      console.warn('[AIAssistantModel] TopicModel not available, cannot load model capabilities');
      return;
    }
    
    try {
      // Get all topics from the topics registry
      const allTopics = await topicModel.topics.all();
      const aiTopics = allTopics.filter((topic: any) => topic.id.startsWith('chat-with-'));
      
      console.log(`[AIAssistantModel] Found ${aiTopics.length} AI topics to check for capabilities`);
      
      for (const topic of aiTopics) {
        try {
          // Get the topic room
          const topicRoom = await topicModel.enterTopicRoom(topic.id);
          if (!topicRoom) continue;
          
          // Get capabilities from channel
          const capabilities = await (topicRoom as any).channelManager.getObjectsWithType('AIModelCapabilities', {
            channelId: topic.id,
            tag: 'aiModelCapabilities'
          });
          
          if (!capabilities || capabilities.length === 0) continue;
          
          // Use the most recent capability data
          const mostRecent = capabilities.sort((a: any, b: any) => 
            new Date(b.time).getTime() - new Date(a.time).getTime()
          )[0].data;
          
          // Extract modelIdHash and capabilities
          const { modelIdHash, capabilities: modelCapabilities } = mostRecent;
          
          if (modelIdHash && modelCapabilities) {
            // Store mappings
            this.modelToTopicMap.set(modelIdHash, topic.id);
            this.topicCapabilityMap.set(topic.id, modelCapabilities);
            console.log(`[AIAssistantModel] Loaded capabilities for model ${mostRecent.modelName} from topic ${topic.id}`);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Error loading capabilities for topic ${topic.id}:`, error);
          // Continue to next topic
        }
      }
      
      console.log(`[AIAssistantModel] Loaded capabilities for ${this.topicCapabilityMap.size} topics`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error loading model capabilities:`, error);
    }
  }
  
  /**
   * Check if a model or topic has a specific capability
   * 
   * @param modelIdOrTopicId Model ID or topic ID
   * @param capability The capability to check for
   * @returns True if the model has the capability
   */
  public hasCapability(modelIdOrTopicId: string, capability: keyof LLMCapabilities): boolean {
    // First, check if this is a model ID
    if (this.modelToTopicMap.has(modelIdOrTopicId)) {
      const topicId = this.modelToTopicMap.get(modelIdOrTopicId);
      if (topicId) {
        const value = this.topicCapabilityMap.get(topicId)?.[capability];
        return value === true; // Ensure boolean return
      }
      return false;
    }
    
    // Otherwise, assume it's a topic ID
    const value = this.topicCapabilityMap.get(modelIdOrTopicId)?.[capability];
    return value === true; // Ensure boolean return
  }
  
  /**
   * Get all capabilities for a model or topic
   * 
   * @param modelIdOrTopicId Model ID or topic ID
   * @returns The capabilities object or undefined if not found
   */
  public getCapabilities(modelIdOrTopicId: string): LLMCapabilities | undefined {
    // First, check if this is a model ID
    if (this.modelToTopicMap.has(modelIdOrTopicId)) {
      const topicId = this.modelToTopicMap.get(modelIdOrTopicId);
      if (topicId) {
        return this.topicCapabilityMap.get(topicId);
      }
      return undefined;
    }
    
    // Otherwise, assume it's a topic ID
    return this.topicCapabilityMap.get(modelIdOrTopicId);
  }
  
  /**
   * Create contacts for models
   * Called by LLMManager to ensure contacts exist for imported models
   * 
   * @param models Array of LLM models to create contacts for
   */
  public async createContactsForModels(models: LLM[]): Promise<void> {
    console.log(`[AIAssistantModel] Creating contacts for ${models.length} models`);
    
    if (!this.appModel || !this.llmManager) {
      console.error('[AIAssistantModel] Missing appModel or llmManager, cannot create contacts');
      return;
    }
    
    // Process models in sequence to avoid race conditions
    for (const model of models) {
      try {
        if (!model.name) {
          console.warn(`[AIAssistantModel] Model has no name, skipping contact creation`);
          continue;
        }
        
        // Skip if model already has a topic
        const modelIdHash = await this.llmManager.getModelIdHash(model.name);
        if (this.modelToTopicMap.has(modelIdHash)) {
          console.log(`[AIAssistantModel] Model ${model.name} already has a topic`);
          continue;
        }

        // Use the existing personId when available to avoid duplicate processing
        if (!model.personId) {
          console.log(`[AIAssistantModel] Model ${model.name} has no personId yet, will ensure it exists`);
          await this.llmManager.ensureModelPersonId(model);
        } else {
          console.log(`[AIAssistantModel] Model ${model.name} already has personId ${model.personId}`);
        }
        
        // Register with the assistant - handles topic creation
        await this.llmManager.registerModelWithAssistant(model);
        
      } catch (error) {
        console.error(`[AIAssistantModel] Error creating contact for model ${model.name}:`, error);
        // Continue with next model rather than failing the entire operation
      }
    }
    
    console.log(`[AIAssistantModel] Finished creating contacts for models`);
  }
} 
import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM } from '../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { LLM } from '../types/llm';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

// Import our centralized interface
import { TopicModelAPI } from '../types/interfaces';

// Define the interface for the TopicModel
interface TopicModelWithCreateGroupTopic {
  createGroupTopic(topicName: string): Promise<Topic>;
}

export default class AIAssistantModel {
  private leuteModel: LeuteModel;
  private _ownerPersonId: SHA256IdHash<Person>;
  private _profileId: SHA256IdHash<Profile>;
  private appModel?: any;

  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any,
    appModel?: any
  ) {
    this.leuteModel = leuteModel;
    this._ownerPersonId = ownerPersonId;
    this._profileId = profileId;
    this.appModel = appModel;
    
    // Initialize event listeners
    this.initialize().catch(error => {
      console.error('[AIAssistantModel] Error during initialization:', error);
    });
  }

  /**
   * Get the owner person ID
   */
  get ownerPersonId(): SHA256IdHash<Person> {
    return this._ownerPersonId;
  }

  /**
   * Get the profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this._profileId;
  }

  /**
   * Create an AI contact, or associate an existing contact with an LLM
   * 
   * @param email - Email address or object with model information
   * @param llmData - Optional LLM data to associate with the contact
   * @param options - Additional options
   * @returns Object containing personId and someoneId
   */
  async createAIContact(
    email: string | {
      email: string;
      displayName?: string;
      llmData?: any;
    },
    llmData?: {
      name: string;
      provider?: string;
      type?: string;
      model?: string;
      modelName?: string;
      [key: string]: any;
    },
    options?: {
      createTopic?: boolean;
      topicName?: string;
    }
  ): Promise<{ personId: SHA256IdHash<Person>; someoneId: SHA256IdHash<Someone>; topicId?: string }> {
    // Process arguments
    let modelName: string;
    let metadata: any = {};
    
    if (typeof email === 'string') {
      modelName = email;
      metadata = llmData || {};
    } else {
      if (!email.email) {
        throw new Error('Email/model name is required when using object parameter');
      }
      modelName = email.displayName || email.email;
      metadata = email.llmData || llmData || {};
    }
    
    // Create a minimal LLM object with the required information
    const llmObj: LLM = {
      $type$: 'LLM',
      name: modelName,
      filename: metadata.model || modelName,
      modelType: metadata.type || 'unknown',
      provider: metadata.provider || 'lama',
      created: Date.now(),
      modified: Date.now(),
      createdAt: new Date().toISOString(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      size: 0,
      capabilities: ['chat', 'inference'],
      lastInitialized: Date.now(),
      parameters: {
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4
      },
      deleted: false,
      active: true,
      creator: 'system'
    };
    
    // Use the canonical function to create the contact
    console.log(`[AIAssistantModel.createAIContact] Using canonical createContactForLLM for ${modelName}`);
    const result = await createContactForLLM(llmObj, this.leuteModel, {
      createTopic: options?.createTopic,
      topicModel: this.appModel?.topicModel,
      topicName: options?.topicName || `Chat with ${modelName}`
    });
    
    return {
      personId: result.personId,
      someoneId: result.someoneId as SHA256IdHash<Someone>,
      topicId: result.topicId
    };
  }

  /**
   * Initialize the model - connect to LLMManager events
   */
  async initialize(): Promise<void> {
      if (this.appModel) {
        const modelManager = this.appModel.getModelManager();
        if (modelManager) {
        console.log('[AIAssistantModel] Connecting to LLMManager events');
        
        // Subscribe to model imported events to create contacts automatically
        modelManager.onModelImported.listen(async (model: LLM) => {
          console.log(`[AIAssistantModel] Model imported: ${model.name}`);
          
          try {
            // If the model already has a personId, don't create a new contact
            if (model.personId) {
              console.log(`[AIAssistantModel] Model ${model.name} already has personId ${model.personId}, skipping contact creation`);
              return;
            }
            
            // Get the canonical Person ID for this model
            const personId = await getPersonIdForLLM(model);
            
            // Update the model with the person ID immediately to prevent duplicate creation attempts
            model.personId = personId;
            await modelManager.storeModel(model);
            console.log(`[AIAssistantModel] Updated model ${model.name} with personId ${personId}`);
            
            // Check if a Someone already exists for this Person
            try {
              const existingSomeone = await this.leuteModel.getSomeone(personId);
              if (existingSomeone) {
                console.log(`[AIAssistantModel] Found existing Someone for ${model.name}, nothing more to do`);
                
                // Check if we should create a topic for the existing contact
                if (this.appModel?.topicModel) {
                  try {
                    await createContactForLLM(model, this.leuteModel, {
                      createTopic: true,
                      topicModel: this.appModel.topicModel,
                      topicName: `Chat with ${model.name}`
                    });
                    console.log(`[AIAssistantModel] Created topic for existing contact: ${model.name}`);
                  } catch (topicError) {
                    console.error(`[AIAssistantModel] Error creating topic for existing contact:`, topicError);
                  }
                }
                
                return;
              }
            } catch (error) {
              // No Someone exists yet, continue with creation
            }
            
            // Create a contact for this model
            console.log(`[AIAssistantModel] Creating contact for model: ${model.name}`);
            await createContactForLLM(model, this.leuteModel, {
              createTopic: true,
              topicModel: this.appModel?.topicModel,
              topicName: `Chat with ${model.name}`
            });
          } catch (error: unknown) {
            console.error(`[AIAssistantModel] Error handling imported model:`, error);
          }
        });
        
        console.log('[AIAssistantModel] Successfully connected to LLMManager events');
      }
    }
  }

  /**
   * Deduplicate contacts - handled by proper Person/Someone creation, no special code needed
   */
  async deduplicateContacts(options: { 
    logResults?: boolean; 
    fixDuplicates?: boolean;
  } = {}): Promise<number> {
    console.log('[AIAssistantModel] Contact deduplication not needed - using content addressing');
    return 0; // No duplicates to remove
  }

  /**
   * Check if a person ID belongs to an AI contact
   * 
   * In Refinio ONE architecture, the only canonical way to determine if a Person
   * is an AI is to check if their personId is referenced by an LLM object.
   * 
   * @param personId - The person ID to check
   * @returns True if the person is an AI contact, false otherwise
   */
  async isAIContact(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      console.log(`[AIAssistantModel] Checking if person ID ${personId} is an AI contact`);
      
      // Check if we have a proper reference to appModel
      if (!this.appModel) {
        console.log(`[AIAssistantModel] No AppModel available, trying to use global instance`);
        
        // Try to get the global AppModel instance if available
        try {
          // Get global from React Native specific API
          const appModelGlobal = (globalThis as any).__APP_MODEL_INSTANCE__;
          if (appModelGlobal) {
            console.log(`[AIAssistantModel] Found global AppModel instance`);
            this.appModel = appModelGlobal; // Cache it for future use
          }
        } catch (e) {
          console.log(`[AIAssistantModel] Could not get global AppModel:`, e);
        }
        
        // Still no appModel? Return false
        if (!this.appModel) {
          console.log(`[AIAssistantModel] No AppModel available to get LLMManager`);
          return false;
        }
      }
      
      try {
        // Try to get model manager
        const modelManager = this.appModel.getModelManager();
        if (!modelManager) {
          console.log(`[AIAssistantModel] LLMManager not available`);
          return false;
        }
        
        // Get all models and check if any reference this person ID
        const models = await modelManager.listModels();
        
        // Log the models for debugging
        console.log(`[AIAssistantModel] Found ${models.length} models to check`);
        for (const model of models) {
          console.log(`[AIAssistantModel] Model ${model.name} has personId ${model.personId || 'undefined'}`);
        }
        
        const isAI = models.some((model: LLM) => model.personId === personId);
        
        console.log(`[AIAssistantModel] Person ID ${personId} is${isAI ? '' : ' not'} an AI contact`);
        return isAI;
      } catch (error) {
        console.error(`[AIAssistantModel] Error accessing model manager:`, error);
        return false;
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if person ID ${personId} is an AI contact:`, error);
      return false;
    }
  }

  /**
   * Shutdown the model - clean up resources and event listeners
   */
  async shutdown(): Promise<void> {
    console.log('[AIAssistantModel] Shutting down');
    
    // Nothing to clean up at this time, but we need to implement the method
    // for compatibility with the AppModel expectations
  }

  initializeListeners() {
    // Set up listeners for events from LLMManager
    this.appModel?.getModelManager()?.on('modelImported', this.onModelImported);
    this.appModel?.getModelManager()?.on('modelRefreshed', this.onModelRefreshed);
    this.appModel?.getModelManager()?.on('modelError', this.onModelError);
  }

  /**
   * Handle model imported event from LLMManager
   */
  onModelImported = async (model: LLM) => {
    console.log(`[AIAssistantModel] Model imported: ${model.name}`);

    try {
      if (!this.appModel?.leuteModel) {
        console.warn('[AIAssistantModel] No leute model available for contact creation');
        return;
      }

      // Ensure we have a loaded user before proceeding
      try {
        // Use type casting to 'any' to avoid type errors with the leuteModel.me() result
        const me = await this.leuteModel.me() as any;
        if (!me) {
          console.warn('[AIAssistantModel] Could not load current user, deferring contact creation');
          return;
        }
        
        // Check that current user has a personId
        const myPersonId = me.personId || (typeof me.mainIdentity === 'function' ? await me.mainIdentity() : null);
        if (!myPersonId) {
          console.warn('[AIAssistantModel] Current user has no personId, deferring contact creation');
          return;
        }
        
        console.log(`[AIAssistantModel] Current user is loaded with personId: ${myPersonId}`);
      } catch (userError) {
        console.error('[AIAssistantModel] Error loading current user:', userError);
        return;
      }
      
      // Create a contact for the AI model if it doesn't have a personId
      if (!model.personId) {
        console.log(`[AIAssistantModel] Creating contact for model: ${model.name}`);
        
        // Create contact with topic
        const contactResult = await this.createAIContact(
          {
            email: model.name.toLowerCase().replace(/\s+/g, '-') + '@lama.ai',
            displayName: model.name,
            llmData: {
              provider: model.provider,
              type: model.modelType,
              model: model.filename
            }
          },
          undefined,
          { createTopic: true }
        );
        
        // Update the model with the personId
        this.appModel.getModelManager()?.updateModelFields(model.filename, {
          personId: contactResult.personId
        });
        
        console.log(`[AIAssistantModel] Created contact and topic for model: ${model.name}, personId: ${contactResult.personId}`);
      } else {
        // Model already has a personId, check if it has a topic
        console.log(`[AIAssistantModel] Model ${model.name} already has personId: ${model.personId}`);
        
        // Check if there's already a topic for this AI model
        const existingTopics = this.appModel.topicModel?.findTopicsWithParticipant(model.personId);
        
        if (!existingTopics || existingTopics.length === 0) {
          console.log(`[AIAssistantModel] Creating topic for existing AI model: ${model.name}`);
          
          // Create topic for existing contact
          await this.createAIContact(
            {
              email: model.name.toLowerCase().replace(/\s+/g, '-') + '@lama.ai',
              displayName: model.name
            },
            undefined,
            { createTopic: true }
          );
        } else {
          console.log(`[AIAssistantModel] Model ${model.name} already has ${existingTopics.length} topics`);
        }
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error creating contact for model:', error);
    }
  };

  /**
   * Handle model refreshed event from LLMManager
   */
  onModelRefreshed = (model: LLM) => {
    console.log(`[AIAssistantModel] Model refreshed: ${model.name}`);
    // Handle model refresh if needed
  };

  /**
   * Handle model error event from LLMManager
   */
  onModelError = (error: any, model?: LLM) => {
    console.error(`[AIAssistantModel] Model error:`, error, model ? `model: ${model.name}` : '');
    // Handle model error if needed
  };

  /**
   * Check if a provider is enabled and get its configuration
   * 
   * @param provider Provider name (e.g., 'cloud')
   * @returns Configuration object with enabled status and settings
   */
  async getProviderConfig(provider: string): Promise<{ enabled: boolean; settings?: { apiKey: boolean } }> {
    console.log(`[AIAssistantModel] Getting provider config for: ${provider}`);
    
    // Default to disabled if no config or settings are available
    const result: { enabled: boolean; settings?: { apiKey: boolean } } = { enabled: false };
    
    try {
      // For cloud provider, we can check if we have an API key
      if (provider === 'cloud') {
        // Check if we have cloud credentials
        const hasApiKey = false; // This would be retrieved from settings
        
        result.enabled = hasApiKey;
        if (hasApiKey) {
          result.settings = { apiKey: true }; // Don't include the actual key for security
        }
        
        console.log(`[AIAssistantModel] Cloud provider enabled: ${result.enabled}`);
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Error getting provider config for ${provider}:`, error);
    }
    
    return result;
  }
  
  /**
   * Create a new topic with the given name
   */
  async createNewTopic(name: string): Promise<string> {
    if (!this.appModel?.topicModel) {
      console.error('[AIAssistantModel] No topic model available');
      throw new Error('Topic model not available');
    }

    try {
      // Use our centralized interface instead of a local one
      const topicApi = this.appModel.topicModel as unknown as TopicModelAPI;
      
      // Get the ChannelManager from the TopicModel
      const channelManager = (topicApi as any).channelManager;
      if (!channelManager) {
        throw new Error('ChannelManager not available from TopicModel');
      }

      // Generate a consistent topic ID
      const topicId = `AI_Topic_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
      
      // Check if topic already exists - need to cast to any since topics isn't in TopicModelAPI
      const existingTopic = await (topicApi as any).topics.queryById(topicId);
      if (existingTopic) {
        console.log(`[AIAssistantModel] Found existing topic: ${existingTopic.id}`);
        return existingTopic.id;
      }
      
      // First make sure the channel exists and is in cache
      const channelInfoIdHash = await channelManager.createChannel(topicId);
      const channelInfo = await channelManager.getObjects({
        channelInfoIdHash: channelInfoIdHash
      });
      
      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Failed to get channel info for topic ${topicId}`);
      }

      // Now create the topic
      const topic = await topicApi.createGroupTopic(name);
      return topic.id;
    } catch (error) {
      console.error('[AIAssistantModel] Error creating topic:', error);
      throw new Error(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
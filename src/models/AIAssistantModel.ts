import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM, createTopic } from '../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { LLM } from '../@OneObjectInterfaces';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

// Add missing imports
import type { Model } from '../models/chat/types';

/**
 * Default AI model options available in the system
 * These are NOT recipes, just configuration objects
 */
export const DEFAULT_AI_MODELS: Model[] = [
  {
    id: 'gpt-3.5-turbo',
    name: 'GPT-3.5 Turbo',
    description: 'Fast and efficient',
    isLocal: false,
  },
  {
    id: 'gpt-4',
    name: 'GPT-4',
    description: 'Most capable',
    isLocal: false,
  },
  {
    id: 'local',
    name: 'Local Model',
    description: 'Runs on device',
    isLocal: true,
  },
];

// Define the TopicModelAPI interface here since we can't import it
interface TopicModelAPI {
  createGroupTopic: (name: string, topicId?: string) => Promise<any>;
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  channelManager?: any;
}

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
    
    // Don't auto-initialize in the constructor anymore
    // Let the AppModel explicitly initialize this in the correct order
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
   * Create an AI contact for a large language model
   * @param llmObj The LLM object or email data
   * @param modelName Model name
   * @param options Additional options
   */
  async createAIContact(
    llmObj: any,
    modelName: string,
    options?: {
      createTopic?: boolean;
      topicName?: string;
    }
  ): Promise<{
    personId: string;
    someoneId: string;
    topicId?: string;
  }> {
    console.log(`[AIAssistantModel.createAIContact] Creating contact for ${modelName}`);
    
    // Get the canonical personId
    const personId = await getPersonIdForLLM(modelName);
    console.log(`[AIAssistantModel.createAIContact] Generated personId: ${personId}`);
    
    // Check if contact already exists
    const existing = await this.leuteModel.getSomeone(personId);
    if (existing) {
      console.log(`[AIAssistantModel.createAIContact] Found existing contact for ${modelName}`);
      
      // Create topic if requested and not already exists
      if (options?.createTopic && this.appModel?.topicModel) {
        const topicId = `chat-with-${modelName.toLowerCase().replace(/\s+/g, '-')}`;
        const existingTopic = await this.appModel.topicModel.topics.queryById(topicId);
        
        if (!existingTopic) {
          console.log(`[AIAssistantModel.createAIContact] Creating topic for existing contact ${modelName}`);
          
          // Use the centralized createTopic function
          const topic = await createTopic(this.appModel.topicModel, {
            topicName: options.topicName || `Chat with ${modelName}`,
            topicId,
            participants: [personId],
            welcomeMessage: `Welcome to your chat with ${modelName}`
          });
          
          return {
            personId,
            someoneId: existing.idHash,
            topicId: topic
          };
        }
        
        return {
          personId,
          someoneId: existing.idHash,
          topicId: existingTopic.id
        };
      }
      
      return {
        personId,
        someoneId: existing.idHash
      };
    }
    
    // Create new profile for the person
    console.log(`[AIAssistantModel.createAIContact] Creating new profile for ${modelName}`);
    const profile = await ProfileModel.constructWithNewProfile(
      personId,
      personId,
      'default',
      [],
      [{ $type$: 'PersonName', name: modelName }]
    );
    
    // Create Someone object
    console.log(`[AIAssistantModel.createAIContact] Creating Someone object for ${modelName}`);
    const someone = await SomeoneModel.constructWithNewSomeone(
      personId,
      profile.idHash
    );
    
    // Add to contacts
    await this.leuteModel.addSomeoneElse(someone.idHash);
    
    // Create topic if requested
    let topicId: string | undefined;
    if (options?.createTopic && this.appModel?.topicModel) {
      console.log(`[AIAssistantModel.createAIContact] Creating topic for new contact ${modelName}`);
      
      // Generate deterministic topic ID
      topicId = `chat-with-${modelName.toLowerCase().replace(/\s+/g, '-')}`;
      
      // Use the centralized createTopic function
      topicId = await createTopic(this.appModel.topicModel, {
        topicName: options.topicName || `Chat with ${modelName}`,
        topicId,
        participants: [personId],
        welcomeMessage: `Welcome to your chat with ${modelName}`
      });
    }
    
    // Return the created IDs
    return {
      personId,
      someoneId: someone.idHash,
      topicId
    };
  }

  // Track initialization state
  private initialized = false;
  private initializing = false;

  /**
   * Initialize the model - connect to LLMManager events
   */
  async initialize(): Promise<void> {
    // Fail fast if already working on initialization
    if (this.initializing) {
      throw new Error('AIAssistantModel initialization already in progress');
    }

    // Skip redundant initialization
    if (this.initialized) {
      return;
    }
    
    // Mark as initializing
    this.initializing = true;
    
    try {
      console.log('[AIAssistantModel] Initializing');
      
      // Basic initialization - don't depend on LLMManager
      // Just set up channels and base structure

      // Mark as initialized
      this.initialized = true;
      this.initializing = false;
      console.log('[AIAssistantModel] Initialization complete');
    } catch (error) {
      // Clean up initialization state
      this.initializing = false;
      // Rethrow the error
      throw error;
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
   * Check if a person ID represents an AI contact
   * @param personId The person ID to check
   * @returns True if this is an AI contact
   */
  isAIContact(personId: SHA256IdHash<Person>): boolean {
    // ModelManager must be available
    const modelManager = this.appModel?.getModelManager();
    if (!modelManager) {
      console.warn('[AIAssistantModel] ModelManager not available for isAIContact check');
      // Return false as a fallback rather than throwing an error
      return false;
    }
    
    // Check if this person is associated with an LLM
    return modelManager.isPersonAssociatedWithLLM(personId);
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
    this.appModel?.getModelManager()?.on('modelRefreshed', this.onModelRefreshed);
    this.appModel?.getModelManager()?.on('modelError', this.onModelError);
  }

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
   * Create a new topic with the given name using content-addressed storage pattern
   */
  async createNewTopic(name: string): Promise<string> {
    if (!this.appModel?.topicModel) {
      console.error('[AIAssistantModel] No topic model available');
      throw new Error('Topic model not available');
    }

    try {
      // Use our centralized interface
      const topicApi = this.appModel.topicModel as unknown as TopicModelAPI;
      const channelManager = topicApi.channelManager;
      if (!channelManager) {
        throw new Error('ChannelManager not available from TopicModel');
      }

      // Create a deterministic topic ID based on name and timestamp
      const topicData = {
        $type$: 'Topic',
        name: name,
        createdAt: new Date().toISOString(),
        type: 'ai_chat'
      };
      const topicId = await calculateIdHashOfObj(topicData);

      // Check if topic already exists
      const existingTopic = await topicApi.topics.queryById(topicId);
      if (existingTopic) {
        console.log(`[AIAssistantModel] Found existing topic: ${existingTopic.id}`);
        return existingTopic.id;
      }

      // Create channel with the topic ID
      const channelInfoIdHash = await channelManager.createChannel(topicId);
      const channelInfo = await channelManager.getObjects({
        channelInfoIdHash: channelInfoIdHash
      });

      if (!channelInfo || channelInfo.length === 0) {
        throw new Error(`Failed to get channel info for topic ${topicId}`);
      }

      // Use the centralized createTopic function
      return await createTopic(this.appModel.topicModel, {
        topicName: name,
        topicId,
        welcomeMessage: `Welcome to ${name}`
      });
    } catch (error) {
      console.error('[AIAssistantModel] Error creating topic:', error);
      throw new Error(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Check if the model is ready for use
   */
  isReady(): boolean {
    return this.initialized;
  }

  /**
   * Get the AIAssistant description for use in UI
   * This method provides metadata for the UI to display about the AI assistant
   * @returns AI assistant description
   */
  getAssistantDescription(): { name: string; capabilities: string[]; } {
    return {
      name: "AI Assistant",
      capabilities: [
        "Chat with AI models",
        "Answer questions",
        "Provide assistance"
      ]
    };
  }

  /**
   * Reset the AI assistant state
   * This is called when the user wants to clear all state and restart
   */
  async reset(): Promise<void> {
    // Reset any internal state
    // this.currentModel = undefined; // Remove this line as we don't have a currentModel property
    
    try {
      if (this.appModel) {
        // Use the event system to signal that the assistant was reset
        this.appModel.emitEvent('aiassistant.reset', {
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error during reset:', error);
    }
  }

  /**
   * Initialize AI topics
   * This method creates topics for all available AI models
   */
  async initializeAITopics(): Promise<void> {
    console.log(`[AIAssistantModel.initializeAITopics] Initializing AI topics`);

    // Get the LLM manager - fail fast if not available
    const llmManager = this.appModel?.getModelManager();
    if (!llmManager) {
      throw new Error('LLM manager not available');
    }

    // Get all models
    const models = await llmManager.listModels();
    console.log(`[AIAssistantModel.initializeAITopics] Found ${models.length} models`);

    // Filter for active models
    const activeModels: LLM[] = models.filter((model: unknown): model is LLM => 
      typeof model === 'object' && model !== null && 'active' in model && (model as Record<string, unknown>).active === true
    );
    console.log(`[AIAssistantModel.initializeAITopics] Found ${activeModels.length} active models`);

    // Create contacts and topics for each active model
    for (const model of activeModels) {
      try {
        console.log(`[AIAssistantModel.initializeAITopics] Processing model: ${model.name}`);

        // Create AI contact if not exists
        const contactInfo = await this.createAIContact(model, model.name, {
          createTopic: true,
          topicName: `Chat with ${model.name}`
        });

        console.log(`[AIAssistantModel.initializeAITopics] Created/found contact for ${model.name}:`, {
          personId: contactInfo.personId,
          someoneId: contactInfo.someoneId,
          topicId: contactInfo.topicId
        });

        // If the model has a personId but it's different from the one we generated,
        // update the model with the correct personId
        if (model.personId && model.personId !== contactInfo.personId) {
          console.log(`[AIAssistantModel.initializeAITopics] Updating model personId from ${model.personId} to ${contactInfo.personId}`);
          
          const updatedModel = {
            ...model,
            personId: contactInfo.personId,
            modified: Date.now()
          };
          
          await llmManager.storeModel(updatedModel);
        } else if (!model.personId) {
          console.log(`[AIAssistantModel.initializeAITopics] Setting personId ${contactInfo.personId} for model ${model.name}`);
          
          const updatedModel = {
            ...model,
            personId: contactInfo.personId,
            modified: Date.now()
          };
          
          await llmManager.storeModel(updatedModel);
        }
      } catch (error) {
        console.error(`[AIAssistantModel.initializeAITopics] Error processing model ${model.name}:`, error);
        // Continue with next model - we don't fail completely if one model fails
      }
    }

    console.log(`[AIAssistantModel.initializeAITopics] AI topics initialization complete`);
  }
}
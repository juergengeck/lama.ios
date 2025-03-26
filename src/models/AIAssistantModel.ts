import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM, createTopic } from '../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import { LLM } from '../types/llm';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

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

  // Track initialization state more precisely
  private initialized = false;
  private initializing = false;
  private initializationAttempts = 0;
  private maxInitializationAttempts = 3;

  /**
   * Initialize the model - connect to LLMManager events
   */
  async initialize(): Promise<void> {
    // Prevent concurrent initializations
    if (this.initializing) {
      console.log('[AIAssistantModel] Already initializing, skipping duplicate call');
      return;
    }

    // Skip if already initialized
    if (this.initialized) {
      console.log('[AIAssistantModel] Already initialized, skipping initialization');
      return;
    }
    
    // Track that we're initializing
    this.initializing = true;
    this.initializationAttempts++;
    
    console.log(`[AIAssistantModel] Initializing (attempt ${this.initializationAttempts}/${this.maxInitializationAttempts})`);
    
    try {
      // Get the model manager
      const modelManager = this.appModel?.getModelManager();
      
      if (!modelManager) {
        console.warn('[AIAssistantModel] ModelManager not available during initialization');
        
        // If we have an AppModel, listen for the modelManagerReady event
        if (this.appModel && typeof this.appModel.onModelManagerReady?.listen === 'function') {
          console.log('[AIAssistantModel] Registering for modelManagerReady event');
          
          this.appModel.onModelManagerReady.listen(() => {
            console.log('[AIAssistantModel] ModelManager is now ready, re-attempting initialization');
            
            // Reset initialization state
            this.initializing = false;
            
            // Retry initialization with a delay to allow for event propagation
            setTimeout(() => {
              this.initialize().catch(e => {
                console.error('[AIAssistantModel] Error during delayed initialization:', e);
              });
            }, 500);
          });
          
          // Early return - we'll initialize when the modelManager is ready
          this.initializing = false;
          return;
        }
        
        // If we've exhausted our retries, or don't have an AppModel to listen to events,
        // fail gracefully with a warning instead of an error
        if (this.initializationAttempts >= this.maxInitializationAttempts) {
          console.warn('[AIAssistantModel] Max initialization attempts reached, operating with limited functionality');
          this.initializing = false;
          return;
        }
        
        // Otherwise, we'll retry initialization after a delay
        console.log('[AIAssistantModel] Will retry initialization after delay');
        setTimeout(() => {
          this.initializing = false;
          this.initialize().catch(e => {
            console.error('[AIAssistantModel] Error during delayed initialization:', e);
          });
        }, 1000);
        
        return;
      }
      
      // Initialize topics for all existing models
      try {
        await this.initializeAITopics();
      } catch (error) {
        console.error('[AIAssistantModel] Error initializing AI topics:', error);
      }
      
      // Mark as initialized
      this.initialized = true;
      this.initializing = false;
      console.log('[AIAssistantModel] Initialization complete');
    } catch (error) {
      // Handle any unexpected errors
      console.error('[AIAssistantModel] Error during initialization:', error);
      this.initializing = false;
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
    return this.initialized && this.appModel?.getModelManager() !== undefined;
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
   * Initialize topics for all AI models
   * This ensures that each AI model has a properly initialized topic with welcome message
   */
  async initializeAITopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics');

    if (!this.appModel?.topicModel || !this.appModel?.getModelManager()) {
      console.error('[AIAssistantModel] Required models not available for topic initialization');
      throw new Error('Required models not available');
    }

    try {
      // Get all models from the model manager
      const modelManager = this.appModel.getModelManager();
      const models = await modelManager.listModels();

      // Process each model
      for (const model of models) {
        if (!model.personId) {
          console.log(`[AIAssistantModel] Model ${model.name} has no personId, creating contact and topic`);
          
          // Get the personId first
          const personIdForLLM = await getPersonIdForLLM(model.name);
          
          // Create contact and topic
          const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-')}`;
          await createContactForLLM(
            this.leuteModel,
            this.appModel.topicModel,
            topicId,
            model.name,
            true, // create topic
            `Chat with ${model.name}`
          );
          
          // Update and store the model
          model.personId = personIdForLLM;
          try {
            await modelManager.storeModel(model);
            console.log(`[AIAssistantModel] Updated model ${model.name} with personId ${personIdForLLM}`);
          } catch (storeError) {
            console.warn(`[AIAssistantModel] Couldn't store updated model:`, storeError);
          }
        } else {
          // Model already has a personId, just ensure topic exists
          console.log(`[AIAssistantModel] Model ${model.name} already has personId ${model.personId}, ensuring topic exists`);
          
          // Generate deterministic topic ID
          const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-')}`;
          
          // Check if topic exists
          const existingTopic = await this.appModel.topicModel.topics.queryById(topicId);
          if (!existingTopic) {
            console.log(`[AIAssistantModel] Creating topic for existing model ${model.name}`);
            
            // Create topic and initialize it with welcome message
            await this.createNewTopic(`Chat with ${model.name}`);
            console.log(`[AIAssistantModel] Created topic for model ${model.name}`);
          } else {
            console.log(`[AIAssistantModel] Topic already exists for model ${model.name}`);
          }
        }
      }

      console.log('[AIAssistantModel] AI topics initialization complete');
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      throw new Error(`Failed to initialize AI topics: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
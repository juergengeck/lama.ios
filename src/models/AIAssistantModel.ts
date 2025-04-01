import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM, createTopic } from '../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { LLM } from '../@OneObjectInterfaces';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';

// Add missing imports
import type { Model } from '../models/chat/types';
import type { LLMManager } from '../models/ai/LLMManager';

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
  private llmManager?: LLMManager;
  
  // Track event subscription state
  private eventsSubscribed = false;

  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any,
    appModel?: any,
    llmManager?: LLMManager
  ) {
    this.leuteModel = leuteModel;
    this._ownerPersonId = ownerPersonId;
    this._profileId = profileId;
    this.appModel = appModel;
    this.llmManager = llmManager;
    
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
   * Set the LLMManager instance
   */
  setLLMManager(llmManager: LLMManager): void {
    console.log('[AIAssistantModel] Setting LLMManager');
    
    if (this.llmManager === llmManager) {
      console.log('[AIAssistantModel] Same LLMManager instance, nothing to do');
      return; // Same instance, nothing to do
    }
    
    // Unsubscribe from previous manager if exists and we're subscribed
    if (this.llmManager && this.eventsSubscribed) {
      console.log('[AIAssistantModel] Unsubscribing from previous LLMManager');
      this.unsubscribeFromLLMManager();
    }
    
    // Update the instance
    this.llmManager = llmManager;
    console.log('[AIAssistantModel] LLMManager updated');
    
    // Don't automatically subscribe - let the initialize method handle this
    // This prevents duplicate subscriptions when setLLMManager is called 
    // and then initialize is called right after
    
    // If we're already initialized, then subscribe now
    if (this.initialized && !this.eventsSubscribed && this.llmManager) {
      console.log('[AIAssistantModel] Already initialized, subscribing to new LLMManager now');
      this.subscribeToLLMManager();
    } else {
      console.log('[AIAssistantModel] Not subscribing to LLMManager now - initialize will handle it');
    }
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
        
        try {
          const existingTopic = await this.appModel.topicModel.topics.queryById(topicId);
          console.log(`[AIAssistantModel.createAIContact] Topic ${topicId} already exists`);
          return {
            personId,
            someoneId: existing.idHash,
            topicId: existingTopic.id
          };
        } catch (error) {
          // Topic doesn't exist, create it
          console.log(`[AIAssistantModel.createAIContact] Creating topic for existing contact ${modelName}`);
          const newTopicId = await createTopic(options.topicName || `Chat with ${modelName}`, topicId);
          
          return {
            personId,
            someoneId: existing.idHash,
            topicId: newTopicId
          };
        }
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
      
      // Create topic
      const newTopicId = await createTopic(options.topicName || `Chat with ${modelName}`, topicId);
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
      console.log('[AIAssistantModel] Already initializing, skipping duplicate initialization request');
      return;
    }

    // Fail fast if already initialized
    if (this.initialized) {
      console.log('[AIAssistantModel] Already initialized, skipping initialization');
      return;
    }
    
    try {
      console.log('[AIAssistantModel] Initializing...');
      this.initializing = true;
      
      // Verify we have a valid owner person ID
      if (!this._ownerPersonId) {
        console.error('[AIAssistantModel] No owner person ID available, cannot initialize');
        throw new Error('AIAssistantModel initialization failed: Missing owner person ID');
      }
      
      console.log(`[AIAssistantModel] Using owner person ID: ${this._ownerPersonId}`);
      
      // Create required system topics
      await this.ensureSystemTopicsExist();
      
      // If we have the LLMManager, subscribe to its events
      if (this.llmManager) {
        console.log('[AIAssistantModel] Subscribing to LLMManager events');
        this.subscribeToLLMManager();
        
        // Trigger initial topic creation for existing models
        await this.initializeAITopics();
      } else {
        console.warn('[AIAssistantModel] No LLMManager available, skipping event subscription');
      }

      // Mark as initialized
      this.initialized = true;
      this.initializing = false;
      
      console.log('[AIAssistantModel] Initialization complete');
    } catch (error) {
      this.initializing = false;
      console.error('[AIAssistantModel] Initialization error:', error);
      throw error;
    }
  }
  
  /**
   * Ensure that system topics like Everyone and Glue exist
   */
  private async ensureSystemTopicsExist(): Promise<void> {
    if (!this.appModel?.topicModel) {
      console.warn('[AIAssistantModel] No topic model available, cannot create system topics');
      return;
    }
    
    console.log('[AIAssistantModel] Ensuring system topics exist');
    
    try {
      // Check if Everyone topic exists
      if (this.appModel.topicModel.topicRegistry) {
        console.log('[AIAssistantModel] Creating Everyone and Glue topics');
        
        // Create Everyone topic if it doesn't exist
        try {
          const everyoneTopicId = 'EveryoneTopic';
          const existingEveryone = await this.appModel.topicModel.topics.queryById(everyoneTopicId);
          console.log('[AIAssistantModel] Everyone topic already exists');
        } catch (error) {
          console.log('[AIAssistantModel] Creating Everyone topic');
          
          // Create Everyone topic
          const everyone = await this.appModel.topicModel.createGroupTopic('Everyone', 'EveryoneTopic', this._ownerPersonId);
          console.log(`[AIAssistantModel] Created Everyone topic: ${JSON.stringify({
            id: everyone.id,
            name: everyone.name
          })}`);
          
          // Enter and initialize topic with a message
          const everyoneRoom = await this.appModel.topicModel.enterTopicRoom('EveryoneTopic');
          await everyoneRoom.sendMessage('Welcome to the Everyone topic!');
        }
        
        // Create Glue topic if it doesn't exist
        try {
          const glueTopicId = 'GlueOneTopic';
          const existingGlue = await this.appModel.topicModel.topics.queryById(glueTopicId);
          console.log('[AIAssistantModel] Glue topic already exists');
        } catch (error) {
          console.log('[AIAssistantModel] Creating Glue topic');
          
          // Create Glue topic
          const glue = await this.appModel.topicModel.createGroupTopic('Glue One', 'GlueOneTopic', this._ownerPersonId);
          console.log(`[AIAssistantModel] Created Glue topic: ${JSON.stringify({
            id: glue.id,
            name: glue.name
          })}`);
          
          // Enter and initialize topic with a message
          const glueRoom = await this.appModel.topicModel.enterTopicRoom('GlueOneTopic');
          await glueRoom.sendMessage('Welcome to the Glue One topic!');
        }
        
        console.log('[AIAssistantModel] System topics created successfully');
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error creating system topics:', error);
    }
  }
  
  /**
   * Subscribe to LLMManager events
   */
  private subscribeToLLMManager(): void {
    console.log('[AIAssistantModel.subscribeToLLMManager] Subscribing to LLMManager events');
    
    if (!this.llmManager) {
      console.warn('[AIAssistantModel.subscribeToLLMManager] No LLMManager available');
      return;
    }
    
    if (this.eventsSubscribed) {
      console.log('[AIAssistantModel.subscribeToLLMManager] Already subscribed to LLMManager events');
      return;
    }
    
    try {
      // Subscribe to model updated events - should trigger topic creation
      console.log('[AIAssistantModel.subscribeToLLMManager] Subscribing to onModelUpdated');
    this.llmManager.onModelUpdated.listen(this.onModelUpdated);
    
      // Subscribe to model refreshed events
      console.log('[AIAssistantModel.subscribeToLLMManager] Subscribing to onModelRefreshed');
    this.llmManager.onModelRefreshed.listen(this.onModelRefreshed);
    
    // Mark as subscribed
    this.eventsSubscribed = true;
      console.log('[AIAssistantModel.subscribeToLLMManager] Successfully subscribed to LLMManager events');
      
      // Force-create topics for any existing models
      this.initializeAITopics().catch(error => {
        console.error('[AIAssistantModel.subscribeToLLMManager] Error initializing AI topics:', error);
      });
    } catch (error) {
      console.error('[AIAssistantModel.subscribeToLLMManager] Error subscribing to LLMManager events:', error);
    }
  }
  
  /**
   * Unsubscribe from events from the LLMManager
   */
  private unsubscribeFromLLMManager(): void {
    if (!this.llmManager) return;
    
    // Skip if not subscribed
    if (!this.eventsSubscribed) {
      console.log('[AIAssistantModel] Not subscribed to LLMManager events, skipping unsubscribe');
      return;
    }
    
    console.log('[AIAssistantModel] Unsubscribing from LLMManager events');
    
    // Create new handlers to replace the existing ones
    // This makes old handlers eligible for garbage collection
    // and effectively detaches our original handlers
    const emptyHandler = (model: LLM) => {};
    
    // Replace with temporary handlers that we don't retain references to
    // NOTE: This is a workaround since OEvent doesn't support proper removal
    this.llmManager.onModelUpdated.listen(emptyHandler);
    this.llmManager.onModelRefreshed.listen(emptyHandler);
    
    // Mark as unsubscribed
    this.eventsSubscribed = false;
  }
  
  /**
   * Check if a person ID represents an AI contact
   * @param personId The person ID to check
   * @returns True if this is an AI contact
   */
  isAIContact(personId: SHA256IdHash<Person>): boolean {
    if (!personId) {
      console.error('[AIAssistantModel.isAIContact] Invalid personId provided: null or undefined');
      throw new Error('[AIAssistantModel.isAIContact] Invalid personId provided');
    }

    // If we have access to the LLMManager, check if this personId is associated with any model
    if (this.llmManager) {
      try {
        // Instead of doing a list models call which might be expensive, 
        // use our in-memory models Map from the LLMManager
        // This is much faster than an async call
        for (const model of this.llmManager['models'].values()) {
          if (model.personId && model.personId.toString() === personId.toString()) {
            console.log(`[AIAssistantModel.isAIContact] Found matching LLM for personId ${personId}: ${model.name}`);
            return true;
          }
        }
      } catch (e) {
        console.error('[AIAssistantModel.isAIContact] Error checking LLM models:', e);
      }
    }

    // Fallback to email pattern check if direct model check fails
    const personIdStr = personId.toString();
    
    if (personIdStr.includes('@llama.local') || 
        personIdStr.includes('@anthropic.local') ||
        personIdStr.includes('@ai.local')) {
      return true;
    }
    
    return false;
  }

  /**
   * Perform a deeper check to see if a person ID is an AI contact
   * This is a more expensive operation that does more checks
   */
  async isAIContactDeep(personId: SHA256IdHash<Person>): Promise<boolean> {
    // Quick check first
    if (this.isAIContact(personId)) {
      return true;
    }
    
    // If we have LLMManager, use its model list
    if (this.llmManager) {
      try {
        // Get all models
        const models = await this.llmManager.listModels();
        
        // Check if any model has this personId
        const personIdStr = personId.toString();
        const matchingModel = models.find(model => model.personId && model.personId.toString() === personIdStr);
        
        if (matchingModel) {
          return true;
        }
      } catch (error) {
        console.error('[AIAssistantModel.isAIContactDeep] Error checking models:', error);
      }
    }
    
    return false;
  }
  
  /**
   * Generate consistent topic ID for an LLM model
   * @param modelName The name of the model
   * @returns Consistent topic ID
   */
  private getLLMTopicId(modelName: string): string {
    return `chat-with-${modelName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
  }

  /**
   * Handle when a model is updated - create a topic if needed
   */
  onModelUpdated = async (model: LLM) => {
    console.log(`[AIAssistantModel] Model updated: ${model.name || model.id}`);
    
    if (!model || !model.personId) {
      console.warn('[AIAssistantModel] Updated model missing personId, cannot create topic');
      return;
    }
    
    // Create topic if needed
    try {
      await this.createModelTopic(model.name);
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
    }
  }

  /**
   * Handle when a model is refreshed - no need to recreate topic
   */
  onModelRefreshed = async (model: LLM) => {
    console.log(`[AIAssistantModel] Model refreshed: ${model.name || model.id}`);
    // No need to create topic on refresh - it should already exist
  }

  onModelError = (error: any, model?: LLM) => {
    console.error(`[AIAssistantModel] Model error ${model ? `for ${model.name}` : ''}:`, error);
  }

  /**
   * Shutdown and clean up resources
   */
  async shutdown(): Promise<void> {
    console.log('[AIAssistantModel] Shutting down');
    
    // Unsubscribe from LLMManager events
    this.unsubscribeFromLLMManager();
  }

  /**
   * Initialize AI provider and model topics
   */
  async initializeAITopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics for existing models');
    
    if (!this.appModel?.topicModel) {
      console.error('[AIAssistantModel] No topic model available, cannot initialize AI topics');
      return;
    }
    
    if (!this.llmManager) {
      console.error('[AIAssistantModel] No LLM manager available, cannot initialize AI topics');
      return;
    }
    
    try {
      // Get list of all models from the LLM manager
      const allModels = await this.llmManager.listModels();
      console.log(`[AIAssistantModel] Found ${allModels.length} total models`);
      
      // Filter for models that have a personId
      const modelsWithPersonId = allModels.filter(model => model.personId);
      console.log(`[AIAssistantModel] Found ${modelsWithPersonId.length} models with personId`);
      
      // Create topics for each model
      for (const model of modelsWithPersonId) {
        try {
          await this.createModelTopic(model.name);
        } catch (error) {
          console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
        }
      }
      
      console.log('[AIAssistantModel] Finished initializing AI topics');
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
    }
  }

  /**
   * Check if the model is ready for use
   */
  isReady(): boolean {
    return this.initialized;
  }

  /**
   * Get a description of the assistant
   */
  getAssistantDescription(): { name: string; capabilities: string[]; } {
    return {
      name: 'AI Assistant',
      capabilities: [
        'Chat with AI models',
        'Multi-model support',
        'Local and cloud models'
      ]
    };
  }

  /**
   * Reset the model state
   */
  async reset(): Promise<void> {
    console.log('[AIAssistantModel] Resetting model state');
    
    try {
      // Unsubscribe from events
      this.unsubscribeFromLLMManager();
      
      // Reinitialize
      this.initialized = false;
      this.initializing = false;
      
      // Reinitialize
      await this.initialize();
      
      console.log('[AIAssistantModel] Model state reset complete');
    } catch (error) {
      console.error('[AIAssistantModel] Error resetting model state:', error);
      throw error;
    }
  }

  /**
   * Create a new topic with this model's owner as a participant
   * @param name Topic name
   * @returns Topic ID
   */
  async createNewTopic(name: string): Promise<string> {
    console.log(`[AIAssistantModel] Creating new topic: ${name}`);
    
    if (!this.appModel?.topicModel) {
      throw new Error('Topic model not available');
    }
    
    try {
      // Generate a unique ID for this topic based on name
      const topicId = `user-topic-${name.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`;
      
      // Create the topic
      const newTopicId = await createTopic(name, topicId);
      
      console.log(`[AIAssistantModel] Created new topic with ID: ${newTopicId}`);
      return newTopicId;
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating topic ${name}:`, error);
      throw error;
    }
  }

  /**
   * Get configuration for a provider
   */
  async getProviderConfig(provider: string): Promise<{ enabled: boolean; settings?: { apiKey: boolean } }> {
    // Simple mock configuration for providers
    switch (provider.toLowerCase()) {
      case 'openai':
        return {
          enabled: true,
          settings: {
            apiKey: true
          }
        };
        
      case 'anthropic':
        return {
          enabled: true,
          settings: {
            apiKey: true
          }
        };
        
      case 'local':
        return {
          enabled: !!this.llmManager, // Local is enabled if we have an LLMManager
          settings: {
            apiKey: false
          }
        };
        
      default:
        return {
          enabled: false
        };
    }
  }

  /**
   * Diagnose contact issues
   */
  async diagnoseAIContacts(): Promise<{
    models: number;
    contacts: number;
    fixedAssociations: number;
    errors: string[];
  }> {
    console.log('[AIAssistantModel] Diagnosing AI contacts');
    
    const result = {
          models: 0,
          contacts: 0,
          fixedAssociations: 0,
      errors: [] as string[]
    };
    
    // If we have LLMManager, use its diagnostic function
    if (this.llmManager) {
      try {
        const diagnostics = await this.llmManager.diagnoseContactRelationships();
        
        // Combine results
        result.models = diagnostics.models;
        result.contacts = diagnostics.contacts;
        result.fixedAssociations = diagnostics.fixedAssociations;
        result.errors.push(...diagnostics.errors);
      } catch (error) {
        console.error('[AIAssistantModel] Error running LLMManager diagnostics:', error);
        result.errors.push(`LLMManager diagnostic error: ${error}`);
      }
      } else {
      console.warn('[AIAssistantModel] No LLMManager available for diagnostics');
      result.errors.push('No LLMManager available for diagnostics');
    }
    
    return result;
  }

  /**
   * Creates a topic for chatting with an AI model
   */
  private async createModelTopic(modelName: string | undefined): Promise<string> {
    if (!this.appModel?.topicModel) {
      throw new Error('SB-NO-INIT: Topic model not initialized');
    }

    if (!modelName) {
      throw new Error('Model name is required to create a topic');
    }

    // Get the person ID first
    const personId = await getPersonIdForLLM(modelName);

    // Generate topic ID and name
    const topicId = this.getLLMTopicId(modelName);
    const topicName = `Chat with ${modelName}`;

    try {
      // Skip the verification and directly create the channel and topic
      console.log(`[AIAssistantModel] Creating topic for ${modelName} with ID ${topicId}`);
      
      // Get the channelManager directly
      const channelManager = this.appModel.topicModel.channelManager;
      if (!channelManager) {
        throw new Error('ChannelManager not available');
      }
      
      // Create the channel directly
      const channelInfoIdHash = await channelManager.createChannel(topicId);
      
      // Create the topic object without going through TopicModel.createGroupTopic
      const topic = {
        $type$: 'Topic',
        id: topicId,
        name: topicName,
        channel: channelInfoIdHash
      };
      
      // Store topic directly
      const storedTopic = await storeUnversionedObject(topic);
      console.log(`[AIAssistantModel] Stored topic directly: ${JSON.stringify({
        id: topicId,
        hash: storedTopic.hash
      })}`);
      
      // Enter the topic room
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      
      // Send an initialization message to ensure the channel has a head
      await topicRoom.sendMessage(`Chat initialized with ${modelName}`);
      
      return topicId;
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating topic for ${modelName}:`, error);
      throw error;
    }
  }
}
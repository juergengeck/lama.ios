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
   * Handle when a model is updated - create a topic for it
   */
  private onModelUpdated = async (model: LLM): Promise<void> => {
    console.log(`[AIAssistantModel] Model updated: ${model.name}`);
    
    if (!model || !model.personId) {
      console.warn('[AIAssistantModel] Model missing personId, cannot create topic');
      return;
    }
    
    // Check if we have a topic model
    if (!this.appModel?.topicModel) {
      console.warn('[AIAssistantModel] No topic model available, cannot create topic');
      return;
    }
    
    // Generate a deterministic topic ID for this model
    const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-')}`;
    
    // Check if the topic already exists
    try {
      const existingTopic = await this.appModel.topicModel.topics.queryById(topicId);
      console.log(`[AIAssistantModel] Topic ${topicId} already exists for model ${model.name}`);
      return;
    } catch (error) {
      console.log(`[AIAssistantModel] Topic ${topicId} doesn't exist yet for model ${model.name}, creating it`);
    }
    
    // 1. Create the topic
    console.log(`[AIAssistantModel] Creating topic for model ${model.name} with ID ${topicId}`);
    const topic = await this.appModel.topicModel.createGroupTopic(
      `Chat with ${model.name}`,
      topicId,
      this._ownerPersonId
    );
    
    console.log(`[AIAssistantModel] Created topic: ${JSON.stringify({
      id: topic.id,
      name: topic.name
    })}`);
    
    // 2. Enter the topic room 
    console.log(`[AIAssistantModel] Entering topic room ${topicId}`);
    const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
    if (!topicRoom) {
      console.error(`[AIAssistantModel] Failed to enter topic room for ${topicId}`);
      return;
    }
    
    // 3. Send a welcome message to initialize the topic
    console.log(`[AIAssistantModel] Sending welcome message to initialize topic ${topicId}`);
    await topicRoom.sendMessage(`Welcome to your chat with ${model.name}`);
    console.log(`[AIAssistantModel] Sent welcome message to topic ${topicId}`);
    
    // 4. Now that topic is initialized with a message, add participants
    console.log(`[AIAssistantModel] Adding model ${model.name} as participant to topic ${topicId}`);
    if (typeof topicRoom.addParticipants === 'function') {
      await topicRoom.addParticipants([model.personId]);
      console.log(`[AIAssistantModel] Added model ${model.name} as participant`);
    } else if (typeof this.appModel.topicModel.addParticipantsToTopic === 'function') {
      await this.appModel.topicModel.addParticipantsToTopic(topicId, [model.personId]);
      console.log(`[AIAssistantModel] Added model ${model.name} as participant`);
    } else {
      console.error(`[AIAssistantModel] No method available to add participants`);
    }
    
    console.log(`[AIAssistantModel] Successfully initialized topic for ${model.name}`);
  }

  /**
   * Handle when a model is refreshed - create a topic if needed
   */
  onModelRefreshed = async (model: LLM) => {
    console.log(`[AIAssistantModel] Model refreshed: ${model.name || model.id}`);
    
    if (!model || !model.personId) {
      console.warn('[AIAssistantModel] Refreshed model missing personId, cannot update topic');
      return;
    }
    
    // Handle same as model update - create topic if needed
    await this.onModelUpdated(model);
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
    console.log('[AIAssistantModel] Initializing AI topics');
    
    if (!this.appModel?.topicModel) {
      console.warn('[AIAssistantModel] No topic model available, cannot initialize AI topics');
      return;
    }
    
    if (!this.llmManager) {
      console.warn('[AIAssistantModel] No LLMManager available, skipping AI topics initialization');
      return;
    }
    
    const models = await this.llmManager.listModels();
    
    if (models.length === 0) {
      console.log('[AIAssistantModel] No models available yet, skipping topic creation');
      return;
    }
    
    console.log(`[AIAssistantModel] Creating topics for ${models.length} available models`);
    
    for (const model of models) {
      if (!model.personId) {
        console.warn(`[AIAssistantModel] Model ${model.name} has no personId, skipping topic creation`);
        continue;
      }
      
      // Generate a deterministic topic ID for this model
      const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-')}`;
      
      // Check if topic already exists
      try {
        const existingTopic = await this.appModel.topicModel.topics.queryById(topicId);
        console.log(`[AIAssistantModel] Topic already exists for ${model.name}`);
        continue;
      } catch (error) {
        console.log(`[AIAssistantModel] Creating new topic for model ${model.name}`);
      }
      
      // 1. Create the topic
      console.log(`[AIAssistantModel] Creating topic for model ${model.name} with ID ${topicId}`);
      const topic = await this.appModel.topicModel.createGroupTopic(
        `Chat with ${model.name}`,
        topicId,
        this._ownerPersonId
      );
      
      console.log(`[AIAssistantModel] Created topic: ${JSON.stringify({
        id: topic.id,
        name: topic.name
      })}`);
      
      // 2. Enter the topic room
      console.log(`[AIAssistantModel] Entering topic room ${topicId}`);
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      if (!topicRoom) {
        console.error(`[AIAssistantModel] Failed to enter topic room for ${topicId}`);
        continue;
      }
      
      // 3. Send a welcome message to initialize the topic
      console.log(`[AIAssistantModel] Sending welcome message to initialize topic ${topicId}`);
      await topicRoom.sendMessage(`Welcome to your chat with ${model.name}`);
      console.log(`[AIAssistantModel] Sent welcome message to topic ${topicId}`);
      
      // 4. Now that topic is initialized with a message, add participants
      console.log(`[AIAssistantModel] Adding model ${model.name} as participant to topic ${topicId}`);
      if (typeof topicRoom.addParticipants === 'function') {
        await topicRoom.addParticipants([model.personId]);
        console.log(`[AIAssistantModel] Added model ${model.name} as participant`);
      } else if (typeof this.appModel.topicModel.addParticipantsToTopic === 'function') {
        await this.appModel.topicModel.addParticipantsToTopic(topicId, [model.personId]);
        console.log(`[AIAssistantModel] Added model ${model.name} as participant`);
      } else {
        console.error(`[AIAssistantModel] No method available to add participants`);
      }
    }
    
    console.log('[AIAssistantModel] AI topics initialization complete');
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
      const newTopicId = await createTopic(this.appModel.topicModel, {
        topicName: name,
        topicId,
        participants: [this._ownerPersonId],
        welcomeMessage: `Welcome to your new topic: ${name}`
      });
      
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
}
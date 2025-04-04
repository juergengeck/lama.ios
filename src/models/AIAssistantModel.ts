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
// Direct import for llama.rn
import * as llama from 'llama.rn';
import * as FileSystem from 'expo-file-system';

// Add missing imports
import type { Model } from '../models/chat/types';
import type { LLMManager } from '../models/ai/LLMManager';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { AppModel } from "./AppModel";
import type { LLMSettings } from "@/types/ai";
import { ContactSearchResult } from "@/types/contacts";
import { channelUtils } from "../utils/channelUtils";
import { contactUtils } from "../utils/contactUtils";
import { OneCliqueMembership, ShareScope } from "@refinio/one.core";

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
  createGroupTopic: (name: string, topicId?: string, channelOwner?: string) => Promise<any>;
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  channelManager?: any;
}

// Define the interface for the TopicModel
interface TopicModelWithCreateGroupTopic {
  createGroupTopic(topicName: string, topicId?: string, channelOwner?: string): Promise<Topic>;
}

/**
 * AI Assistant Model handling communication with LLM models
 * and integration with the Lama chat system
 */
export default class AIAssistantModel {
  private leuteModel: LeuteModel;
  private _ownerPersonId: SHA256IdHash<Person>;
  private _profileId: SHA256IdHash<Profile>;
  private appModel?: any;
  
  // Make LLMManager public for direct access by UI components
  public llmManager?: LLMManager;
  
  // Track event subscription state
  private eventsSubscribed = false;

  // Track if we're initialized
  private initialized = false;

  constructor(
    leuteModel: LeuteModel | any,
    ownerPersonId: SHA256IdHash<Person> | any,
    profileId: SHA256IdHash<Profile> | any,
    appModel?: any,
    llmManager?: LLMManager
  ) {
    console.log('=== AIAssistantModel constructor called ===', { 
      hasLeuteModel: !!leuteModel,
      hasOwnerPersonId: !!ownerPersonId,
      hasProfileId: !!profileId,
      hasAppModel: !!appModel,
      hasLLMManager: !!llmManager
    });
    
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
   * Create an AI contact for a model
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
    
    // Check if personId was successfully generated
    if (!personId) {
      console.error(`[AIAssistantModel.createAIContact] Failed to generate personId for ${modelName}`);
      throw new Error(`Failed to generate personId for model ${modelName}`);
    }
    
    // Check if default keys exist for this person, create them if not
    try {
      const { getDefaultKeys, createDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
      
      // Try to get keys to see if they exist
      try {
        await getDefaultKeys(personId);
        console.log(`[AIAssistantModel.createAIContact] Default keys exist for ${modelName}`);
      } catch (keyError) {
        if (keyError instanceof Error && keyError.message && keyError.message.includes('KEYCH-NODEFKEYS')) {
          console.log(`[AIAssistantModel.createAIContact] No default keys found for ${modelName}, creating them...`);
          await createDefaultKeys(personId);
          console.log(`[AIAssistantModel.createAIContact] Default keys created for ${modelName}`);
        } else {
          console.error(`[AIAssistantModel.createAIContact] Error checking keys:`, keyError);
          throw keyError;
        }
      }
    } catch (error) {
      console.error(`[AIAssistantModel.createAIContact] Error handling key setup:`, error);
      throw error;
    }
    
    // Check if contact already exists
    const existing = await this.leuteModel.getSomeone(personId);
    if (existing) {
      console.log(`[AIAssistantModel.createAIContact] Found existing contact for ${modelName}`);
      
      // Create topic if requested and not already exists
      if (options?.createTopic && this.appModel?.topicModel) {
        // Generate deterministic topic ID
        const topicId = this.getLLMTopicId(modelName);
        
        try {
          // Try to find existing topic first
          const allTopics = await this.appModel.topicModel.topics.all();
          const existingTopic = allTopics.find((topic: { id: string }) => topic.id === topicId);
          
          if (existingTopic) {
          console.log(`[AIAssistantModel.createAIContact] Topic ${topicId} already exists`);
          return {
            personId: personId.toString(),
            someoneId: existing.idHash,
            topicId: existingTopic.id
          };
          }

          // Topic doesn't exist, create it
          console.log(`[AIAssistantModel.createAIContact] Creating topic for existing contact ${modelName}`);
          const topicName = options.topicName || `Chat with ${modelName}`;
          
          // Create the topic using the utility function that handles the full sequence
          const newTopicId = await createTopic(topicName, topicId);
          console.log(`[AIAssistantModel.createAIContact] Created topic with ID: ${newTopicId}`);
          
          return {
            personId: personId.toString(),
            someoneId: existing.idHash,
            topicId: newTopicId
          };
        } catch (error) {
          console.error(`[AIAssistantModel.createAIContact] Error creating topic:`, error);
          // Return without topic ID on error
          return {
            personId: personId.toString(),
            someoneId: existing.idHash
          };
        }
      }
      
      return {
        personId: personId.toString(),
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
      personId.toString(),
      profile.idHash
    );
    
    // Add to contacts
    await this.leuteModel.addSomeoneElse(someone.idHash);
    
    // Create topic if requested
    let topicId: string | undefined;
    if (options?.createTopic && this.appModel?.topicModel) {
      console.log(`[AIAssistantModel.createAIContact] Creating topic for new contact ${modelName}`);
      
      // Generate deterministic topic ID
      topicId = this.getLLMTopicId(modelName);
      
      try {
        // Create topic with standardized name and ID
        const topicName = options.topicName || `Chat with ${modelName}`;
        
        // Use the createTopic utility function that handles the full creation sequence
        console.log(`[AIAssistantModel.createAIContact] Creating topic with name "${topicName}" and ID "${topicId}"`);
        topicId = await createTopic(topicName, topicId);
        console.log(`[AIAssistantModel.createAIContact] Topic created with ID: ${topicId}`);
      } catch (error) {
        console.error(`[AIAssistantModel.createAIContact] Error creating topic:`, error);
        // Don't rethrow - continue without a topic
        topicId = undefined;
      }
    }
    
    // Return the created IDs
    return {
      personId: personId.toString(),
      someoneId: someone.idHash,
      topicId
    };
  }

  // Track initialization state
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
      
      // Check for native module availability during initialization
      console.log('[AIAssistantModel] Checking for native module availability');
      try {
        // For Expo Turbo Modules, we need to check the module through import, not NativeModules
        const llamaRnModule = require('llama.rn');
        const availableFunctions = Object.keys(llamaRnModule);
        
        console.log('[AIAssistantModel] Available llama.rn functions:', availableFunctions.join(', '));
        
        const hasInitFunction = typeof llamaRnModule.initLlama === 'function';
        console.log(`[AIAssistantModel] initLlama function available: ${hasInitFunction}`);
        
        if (!hasInitFunction) {
          console.error('[AIAssistantModel] CRITICAL ERROR: llama.rn Turbo Module functions not found');
          console.error('[AIAssistantModel] This suggests the Expo module is not properly installed or configured');
          console.error('[AIAssistantModel] Attempting to continue, but AI functionality will likely fail');
        }
      } catch (e) {
        console.error('[AIAssistantModel] Error checking llama.rn module:', e);
      }
      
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
   * Direct check to determine if a personId belongs to an LLM model
   * 
   * @param personId The person ID to check
   * @returns True if this is an AI contact
   */
  isAIContact(personId: SHA256IdHash<Person>): boolean {
    if (!personId) {
      console.error('[AIAssistantModel.isAIContact] Invalid personId provided: null or undefined');
      throw new Error('[AIAssistantModel.isAIContact] Invalid personId provided');
    }

    console.log(`[AIAssistantModel.isAIContact] Checking if ${personId.toString()} is an AI contact`);

    // If we have access to the LLMManager, check if this personId is associated with any model
    if (this.llmManager) {
      try {
        // NOTE: This is a direct check that must be synchronous for UI components
        const models = Array.from(this.llmManager['models'].values());
        console.log(`[AIAssistantModel.isAIContact] Checking against ${models.length} LLM models`);
        
        // Check if any model has this personId
        const personIdStr = personId.toString();
        const matchingModel = models.find(model => model.personId && model.personId.toString() === personIdStr);
        
        if (matchingModel) {
          console.log(`[AIAssistantModel.isAIContact] Found matching LLM for personId ${personId}: ${matchingModel.name}`);
            return true;
          }
        
        console.log(`[AIAssistantModel.isAIContact] No matching LLM found for personId ${personId}`);
      } catch (e) {
        console.error('[AIAssistantModel.isAIContact] Error checking LLM models:', e);
      }
    } else {
      console.warn('[AIAssistantModel.isAIContact] No LLMManager available to check personId');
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
        // Call built-in diagnostic capabilities
        const models = await this.llmManager.listModels();
        
        // Add results to the diagnostics
        result.models = models.length;
        
        // Check which models have proper contact associations
        for (const model of models) {
          if (model.personId) {
            const someone = await this.leuteModel.getSomeone(model.personId);
            if (someone) {
              result.contacts++;
            } else {
              result.errors.push(`Model ${model.name} has personId ${model.personId} but no Someone found`);
            }
          } else {
            result.errors.push(`Model ${model.name} has no personId`);
          }
        }
      } catch (error) {
        console.error('[AIAssistantModel] Error running LLM diagnostics:', error);
        result.errors.push(`LLM diagnostic error: ${error}`);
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
      throw new Error('Topic model not available');
    }

    if (!modelName) {
      modelName = 'unknown-model';
    }
    
    // Create a standardized topic ID from the model name
    const topicId = this.getLLMTopicId(modelName);
    
    // Create a user-friendly topic name
    const topicName = `Chat with ${modelName}`;

    console.log(`[AIAssistantModel] Creating topic for ${modelName} with ID ${topicId}`);
      
    try {
      // Get the owner's identity
      const myId = await this.leuteModel.myMainIdentity();
      console.log(`[AIAssistantModel] Using owner identity: ${myId}`);
      
      // Check if the topic exists in topics.all()
      const allTopics = await this.appModel.topicModel.topics.all();
      const topicExists = allTopics.some((topic: { id: string }) => topic.id === topicId);
      
      if (topicExists) {
        console.log(`[AIAssistantModel] Topic ${topicId} found in topics.all(), using existing topic`);
        return topicId;
      }
      
      console.log(`[AIAssistantModel] Topic ${topicId} not found in topics.all(), creating new topic`);
      
      // Get LLM settings if available
      let llmSettings = null;
      try {
        // Get the LLM manager
        const llmManager = this.getLLMManager();
        if (llmManager) {
          // Try to find the model settings - make sure to await the result
          llmSettings = await llmManager.findKnownModel(topicName) || 
                        await llmManager.findKnownModel(modelName);
          
          if (llmSettings) {
            console.log(`[AIAssistantModel] Found LLM settings for topic ${topicName}`);
          }
        }
      } catch (error) {
        console.warn(`[AIAssistantModel] Error getting LLM settings for topic ${topicName}:`, error);
        // Continue without settings if there's an error
      }
      
      // Step 1: Create the topic
      console.log(`[AIAssistantModel] Creating group topic with createGroupTopic(${topicName}, ${topicId}, ${myId})`);
      const topic = await this.appModel.topicModel.createGroupTopic(
        topicName,      // The topic name
        topicId,        // The specific topic ID
        myId            // The owner's person ID
      );
      
      if (!topic) {
        throw new Error(`Failed to create topic ${topicId}`);
      }
      
      console.log(`[AIAssistantModel] Topic created: ${JSON.stringify({
        id: topic.id || topicId,
        name: topic.name || topicName
      })}`);
      
      // Step 2: Enter the topic room
      console.log(`[AIAssistantModel] Entering topic room ${topicId}`);
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      
      if (!topicRoom) {
        throw new Error(`Failed to enter topic room ${topicId}`);
      }
      
      // Step 3: Send the welcome message with LLM settings if available
      if (llmSettings) {
        console.log(`[AIAssistantModel] Sending welcome message with LLM settings`);
        try {
          const formattedMessage = await this.formatLLMSettingsMessage(llmSettings);
          // Make sure we're using a plain string
          if (typeof formattedMessage === 'string') {
            await topicRoom.sendMessage(formattedMessage);
          } else {
            // Handle case where we somehow got a non-string
            console.warn(`[AIAssistantModel] Unexpected non-string message format, converting to string`);
            await topicRoom.sendMessage(`Topic created for AI chat with ${modelName} (Settings ID: ${llmSettings.name})`);
          }
        } catch (messageError) {
          console.error(`[AIAssistantModel] Error sending formatted settings message:`, messageError);
          // Fallback to basic message
          await topicRoom.sendMessage(`Topic created for AI chat with ${modelName}`);
        }
      } else {
        console.log(`[AIAssistantModel] Sending default welcome message`);
        await topicRoom.sendMessage(`Topic created for AI chat with ${modelName}`);
      }
      
      return topicId;
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating model topic ${topicId}:`, error);
      throw error;
    }
  }
  
  /**
   * Format an LLMSettings message for display
   * @param settings The LLMSettings object
   * @returns Formatted message string
   */
  async formatLLMSettingsMessage(settings: LLMSettings): Promise<string> {
    console.log(`[AIAssistantModel.formatLLMSettingsMessage] Formatting settings for ${settings.name}`);
    
    if (!settings) {
      throw new Error('Cannot format settings: No LLMSettings provided');
    }
    
    // Start building our message
    let message = "Model settings:\n";
    
    // Get the LLM object using the settings.llm hash
    let llmObj: LLM | null = null;
    
    if (settings.llm && typeof settings.llm === 'string') {
      try {
        // Convert to SHA256IdHash using ensureIdHash helper
        const idHash = ensureIdHash(settings.llm);
        // Try to get the LLM object using getObjectByIdHash
        const result = await getObjectByIdHash(idHash);
        
        if (result && result.obj && result.obj.$type$ === 'LLM') {
          llmObj = result.obj as LLM;
          console.log(`[AIAssistantModel.formatLLMSettingsMessage] Retrieved LLM object for ${settings.name}`);
        }
      } catch (error) {
        console.error(`[AIAssistantModel.formatLLMSettingsMessage] Error retrieving LLM object: ${error}`);
        throw new Error(`Could not retrieve LLM information for ${settings.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      throw new Error(`LLM reference missing or invalid for settings ${settings.name}`);
    }
    
    // Add model information
    message += `Model: ${llmObj.name}\n`;
    if (llmObj.architecture) message += `Architecture: ${llmObj.architecture}\n`;
    if (llmObj.contextLength) message += `Context length: ${llmObj.contextLength} tokens\n`;
    
    // Add configuration settings
    message += "\nConfiguration:\n";
    message += `Temperature: ${settings.temperature || 0.7}\n`;
    message += `Max tokens: ${settings.maxTokens || 4096}\n`;
    
    return message;
  }

  /**
   * Check if a model file exists and is accessible
   * @param modelPath Path to the model file
   * @param modelName Name of the model for error reporting
   * @returns True if the model file exists and can be accessed
   * @throws Error if the model file does not exist or cannot be accessed
   */
  private async ensureModelExists(modelPath: string, modelName: string): Promise<boolean> {
    console.log(`[AIAssistantModel.ensureModelExists] Checking if model file exists: ${modelPath}`);
    
    try {
      // Verify the file exists
      const fileInfo = await FileSystem.getInfoAsync(modelPath);
      
      if (!fileInfo.exists) {
        console.error(`[AIAssistantModel.ensureModelExists] Model file does not exist: ${modelPath}`);
        throw new Error(
          `Model file for '${modelName}' does not exist at path: ${modelPath}\n` +
          `This may happen if you haven't downloaded the model yet or if the model was moved/deleted.\n` +
          `Please go to Settings > AI Models to download or import the model.`
        );
      }
      
      console.log(`[AIAssistantModel.ensureModelExists] Model file exists: ${modelPath}, size: ${(fileInfo as any).size || 'unknown'}`);
      
      // Try to read a small portion of the file to verify it's accessible
      await FileSystem.readAsStringAsync(modelPath, {
        encoding: FileSystem.EncodingType.Base64,
        length: 16, // Just read first 16 bytes to verify access
        position: 0
      });
      
      console.log(`[AIAssistantModel.ensureModelExists] Model file is accessible`);
      return true;
    } catch (error) {
      console.error(`[AIAssistantModel.ensureModelExists] Error checking model file: ${error}`);
      
      // If this is already our custom error, just rethrow it
      if (error instanceof Error && error.message.includes('Model file for')) {
        throw error;
      }
      
      // Otherwise wrap with a more informative error
      throw new Error(
        `Cannot access model file for '${modelName}': ${error instanceof Error ? error.message : String(error)}\n` +
        `Please check if the file exists and has proper permissions.`
      );
    }
  }

  /**
   * Handle a message in a topic
   *
   * @param topicId topic to handle the message in
   * @param messageText message text
   * @returns Promise<void>
   */
  public async handleTopicMessage(topicId: string, messageText: string): Promise<void> {
    console.log(`[AIAssistantModel] Handling message in topic: ${topicId}`);
    
    const appModel = await this.getAppModel();
    if (!appModel) {
      throw new Error('AIAssistantModel.handleTopicMessage: appModel not available');
    }
    
    try {
      // Enter the topic room (ensures that all members are loaded)
      await appModel.topicModel.enterTopicRoom(topicId);
      
      // Get the active model for this topic
      const activeModel = await this.getActiveModelForTopic(topicId);
      
      console.log(`[AIAssistantModel.handleTopicMessage] Active model for topic: ${activeModel.name}`);
      
      // Calculate ID hash from the model object using ONE core
      const modelIdHash = await calculateIdHashOfObj(activeModel);
      // Ensure we have a string representation of the hash
      const modelIdHashString = typeof modelIdHash === 'string' 
        ? modelIdHash 
        : typeof modelIdHash === 'object' 
          ? JSON.stringify(modelIdHash) 
          : String(modelIdHash);
          
      console.log(`[AIAssistantModel.handleTopicMessage] Model ID hash: ${modelIdHashString}`);
      
      // Get the llm manager
      const llmManager = await this.getLLMManager();
      
      // Get the model path
      console.log(`[AIAssistantModel.handleTopicMessage] Getting model path for: ${modelIdHashString}`);
      const modelPath = await llmManager.getModelPath(modelIdHashString);
      
      // Get the topic room to access channel messages
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      if (!topicRoom) {
        throw new Error('Failed to enter topic room');
      }
      
      // Log model info
      console.log(`[AIAssistantModel.handleTopicMessage] Model loaded successfully: ${activeModel.name}`);
      console.log(`[AIAssistantModel.handleTopicMessage] Model path: ${modelPath}`);
      
      // Verify the model file exists before proceeding
      await this.ensureModelExists(modelPath, activeModel.name);
      
      // Retrieve previous messages for context (up to last 10 messages)
      const channelMessages = await this.appModel.channelManager.getObjects(
        { channelId: topicRoom.topic.channel, orderBy: Order.Descending, limit: 10 }
      );
      
      // Build conversation history
      let conversationHistory = '';
      // Reverse to get chronological order (oldest first)
      const orderedMessages = [...channelMessages].reverse();
      
      for (const msg of orderedMessages) {
        // Skip system messages
        if (msg.data?.text?.startsWith('Chat initialized') || 
            msg.data?.text?.startsWith('Topic created') || 
            msg.data?.text?.startsWith('System:')) {
          continue;
        }
        
        const myId = await this.leuteModel.myMainIdentity();
        const isUserMessage = myId && msg.data?.sender?.toString() === myId.toString();
        
        if (isUserMessage) {
          // Don't include the current message as it's handled separately
          if (msg.data?.text !== messageText) {
            conversationHistory += `USER: ${msg.data?.text || ''}\n`;
          }
        } else {
          // This is an AI message
          conversationHistory += `ASSISTANT: ${msg.data?.text || ''}\n`;
        }
      }

      // Create the formatted prompt
      const systemPrompt = "You are a helpful AI assistant. Respond to the user's questions and requests clearly and concisely.";
      const formattedPrompt = `${systemPrompt}\n\n${conversationHistory}USER: ${messageText}\nASSISTANT:`;
      
      console.log(`[AIAssistantModel.handleTopicMessage] Formatted prompt (truncated): ${formattedPrompt.substring(0, 100)}...`);

      // Initialize llama context
      try {
        console.log(`[AIAssistantModel.handleTopicMessage] About to initialize llama with model path: ${modelPath}`);
        // Check if the llama module has all required functions
        console.log(`[AIAssistantModel.handleTopicMessage] Available llama functions: ${Object.keys(llama).join(', ')}`);
        
        if (typeof llama.initLlama !== 'function') {
          throw new Error('llama.initLlama is not a function. Available functions: ' + Object.keys(llama).join(', '));
        }
        
        const initParams = {
          model: modelPath,
          n_threads: activeModel.threads || 4,
          n_ctx: activeModel.contextLength || 2048,
          n_batch: activeModel.batchSize || 512
        };
        
        console.log(`[AIAssistantModel.handleTopicMessage] Init params: ${JSON.stringify(initParams)}`);
        
        const context = await llama.initLlama(initParams);
        console.log(`[AIAssistantModel.handleTopicMessage] Llama initialized successfully`);
        
        // Generate response with formatted prompt
        const completionResult = await context.completion({
          prompt: formattedPrompt,
          temperature: activeModel.temperature || 0.7,
          top_p: activeModel.topP || 1.0,
          n_predict: activeModel.maxTokens || 2048,
          stop: ["USER:", "\nUSER:", "USER ", "\nUSER "] // Stop generating when a new user message would start
        });
        
        // Extract just the assistant's response (trim any trailing whitespace)
        let assistantResponse = completionResult.content.trim();
        
        // Remove any "ASSISTANT:" prefix if the model included it
        if (assistantResponse.startsWith("ASSISTANT:")) {
          assistantResponse = assistantResponse.substring("ASSISTANT:".length).trim();
        }

        // Clean up
        await context.release();
        
        // Forward the response to the AI message
        if (assistantResponse) {
          await this.handleAIMessage(topicId, assistantResponse);
        }
      } catch (innerError) {
        console.error(`[AIAssistantModel.handleTopicMessage] Error initializing llama:`, innerError);
        
        if (innerError instanceof Error) {
          console.error(`[AIAssistantModel.handleTopicMessage] Error stack:`, innerError.stack);
          
          // Send an error message to the chat if it's a model access error
          if (innerError.message.includes('Model file') || innerError.message.includes('Cannot access model')) {
            // Send a user-friendly error message to the chat
            await this.sendErrorMessageToChat(topicId, 
              `Error: ${innerError.message}\n\n` +
              `Please go to Settings > AI Models to download or import the model.`
            );
          } else {
            // For other errors, send a generic message
            await this.sendErrorMessageToChat(topicId,
              `I encountered an error while processing your message. Please try again later or contact support if the issue persists.`
            );
          }
        } else {
          await this.sendErrorMessageToChat(topicId, 
            `I encountered an unknown error while processing your message. Please try again later.`
          );
        }
        
        throw innerError;
      }
    } catch (error) {
      console.error(`[AIAssistantModel.handleTopicMessage] Error handling message in topic ${topicId}:`, error);
      throw error;
    }
  }
  
  /**
   * Send an error message to the chat
   * @param topicId Topic ID to send the message to
   * @param errorMessage The error message to send
   */
  private async sendErrorMessageToChat(topicId: string, errorMessage: string): Promise<void> {
    try {
      console.log(`[AIAssistantModel.sendErrorMessageToChat] Sending error message to topic ${topicId}`);
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      if (!topicRoom) {
        console.error(`[AIAssistantModel.sendErrorMessageToChat] Failed to enter topic room ${topicId}`);
        return;
      }
      
      // Create a system message
      const systemMessage = {
        $type$: 'ChatMessage',
        text: errorMessage,
        sender: this.ownerPersonId, // Use the owner's ID for system messages
        attachments: [],
        metadata: {
          isSystem: true,
          isError: true
        }
      };
      
      // Post to the channel
      await this.appModel.channelManager.postToChannel(
        topicRoom.topic.id,
        systemMessage,
        undefined,
        undefined,
        this.ownerPersonId
      );
      
      console.log(`[AIAssistantModel.sendErrorMessageToChat] Error message sent successfully`);
    } catch (error) {
      console.error(`[AIAssistantModel.sendErrorMessageToChat] Error sending error message:`, error);
      // Don't throw here to avoid double errors
    }
  }

  /**
   * Get participants for a topic
   * @param topicId The topic ID to get participants for
   * @returns Array of participant person IDs
   */
  private async getTopicParticipants(topicId: string): Promise<string[]> {
    console.log(`[AIAssistantModel.getTopicParticipants] Getting participants for topic ${topicId}`);
    
    if (!this.appModel) {
      console.warn('[AIAssistantModel.getTopicParticipants] No app model available');
      return [];
    }
    
    try {
      // Enter the topic room to get access to participants
      if (!this.appModel.topicModel) {
        console.warn('[AIAssistantModel.getTopicParticipants] No topic model available');
        return [];
      }
      
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      
      // Get participants from the channel directly
      const channelId = topicRoom.topic.channel;
      if (!channelId) {
        console.warn('[AIAssistantModel.getTopicParticipants] No channel ID for topic');
        return [];
      }
      
      // Access channelManager through the public getter
      try {
        const channelManager = this.appModel.channelManager;
        
        // Get channel objects to extract participants
        const channelInfoObjects = await channelManager.getObjectsWithType(
          'ChannelInfo', 
          { channelId: channelId }
        );
        
        if (!channelInfoObjects || channelInfoObjects.length === 0) {
          console.warn('[AIAssistantModel.getTopicParticipants] No channel info objects found');
          return [];
        }
        
        const channelInfo = channelInfoObjects[0];
        if (!channelInfo) {
          console.warn('[AIAssistantModel.getTopicParticipants] No channel info found');
          return [];
        }
        
        // Extract participant IDs with proper type assertion
        const participants = channelInfo.sharedWith?.map((p: unknown) => String(p)) || [];
        console.log(`[AIAssistantModel.getTopicParticipants] Found ${participants.length} participants`);
        
        return participants;
      } catch (error) {
        console.error('[AIAssistantModel.getTopicParticipants] Error accessing channel manager:', error);
        return [];
      }
    } catch (error) {
      console.error('[AIAssistantModel.getTopicParticipants] Error getting participants:', error);
      return [];
    }
  }

  /**
   * Get the active LLM model for a topic
   * @param topicId The topic ID to get the model for
   * @returns The active model for the topic
   * @throws Error if no model can be determined for the topic
   */
  private async getActiveModelForTopic(topicId: string): Promise<LLM> {
    console.log(`[AIAssistantModel.getActiveModelForTopic] Finding model for topic: ${topicId}`);
    
    // Get the LLM manager
    const llmManager = this.getLLMManager();

    // Get available models
    const models = await llmManager.listModels();
    if (!models || models.length === 0) {
      throw new Error(`No LLM models available for topic ${topicId}`);
    }

    // Get the topic room
    const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
    if (!topicRoom) {
      throw new Error(`Failed to enter topic room for ${topicId}`);
    }

    // First try: Find model by direct topic ID lookup
    // Topic IDs for models follow the pattern: chat-with-{model-name-slug}
    if (topicId.startsWith('chat-with-')) {
      const sluggedModelName = topicId.substring('chat-with-'.length);
      // Try exact match on slugged name
      for (const model of models) {
        const modelSlug = model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        if (modelSlug === sluggedModelName) {
          console.log(`[AIAssistantModel.getActiveModelForTopic] Found model by topic ID slug: ${model.name}`);
          return model;
        }
      }
    }

    // Second try: Find model by topic name
    // Topic names follow the pattern: "Chat with {Model Name}"
    const topicName = topicRoom.topic.name;
    if (topicName && topicName.includes('with')) {
      const modelNameFromTopic = topicName.split('with ')[1]?.trim();
      if (modelNameFromTopic) {
        const model = models.find(m => m.name === modelNameFromTopic);
        if (model) {
          console.log(`[AIAssistantModel.getActiveModelForTopic] Found model by topic name: ${model.name}`);
          return model;
        }
      }
    }

    // If we can't determine the model from the topic ID or name, this is an error
    throw new Error(`Could not determine which model to use for topic ${topicId} (${topicName || 'unnamed'})`);
  }

  /**
   * Get the LLM manager instance
   * @returns The LLM manager instance
   * @throws Error if LLM manager is not available
   */
  private getLLMManager(): LLMManager {
    if (!this.llmManager) {
      throw new Error('LLM manager not available');
    }
    return this.llmManager;
  }

  /**
   * Gets the AppModel instance
   * @returns The AppModel instance
   */
  private async getAppModel(): Promise<any> {
    if (!this.appModel) {
      throw new Error('AppModel not available');
    }
    return this.appModel;
  }

  /**
   * Handle sending an AI message to a topic
   * @param topicId The topic ID to send the message to
   * @param message The message text to send
   */
  private async handleAIMessage(topicId: string, message: string): Promise<void> {
    console.log(`[AIAssistantModel.handleAIMessage] Sending AI message to topic ${topicId}`);
    
    try {
      // Get the topic room
      const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
      if (!topicRoom) {
        throw new Error('Failed to enter topic room');
      }
      
      // Get the active model for this topic to use its personId
      const activeModel = await this.getActiveModelForTopic(topicId);
      if (!activeModel.personId) {
        throw new Error(`Active model ${activeModel.name} has no personId`);
      }
      
      console.log(`[AIAssistantModel.handleAIMessage] Using model ${activeModel.name} with personId ${activeModel.personId.toString()}`);
      
      // Ensure default keys exist for this person ID
      try {
        const { getDefaultKeys, createDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
        
        try {
          // Check if default keys exist
          await getDefaultKeys(activeModel.personId);
          console.log(`[AIAssistantModel.handleAIMessage] Default keys exist for model ${activeModel.name}`);
        } catch (keyError) {
          // If error is about missing default keys, create them
          if (keyError instanceof Error && keyError.message && keyError.message.includes('KEYCH-NODEFKEYS')) {
            console.log(`[AIAssistantModel.handleAIMessage] Creating default keys for model ${activeModel.name}`);
            await createDefaultKeys(activeModel.personId);
            console.log(`[AIAssistantModel.handleAIMessage] Successfully created default keys for model ${activeModel.name}`);
          } else {
            throw keyError;
          }
        }
      } catch (keyError) {
        console.error(`[AIAssistantModel.handleAIMessage] Error handling keys for model ${activeModel.name}:`, keyError);
        throw new Error(`Cannot send message as AI model ${activeModel.name}: ${keyError instanceof Error ? keyError.message : String(keyError)}`);
      }
      
      // Create message object with the model's personId as the sender
      const chatMessage = {
        $type$: 'ChatMessage',
        text: message,
        sender: activeModel.personId,
        attachments: []
      };
      
      // Post directly to the channel using the model's personId
      await this.appModel.channelManager.postToChannel(
        topicRoom.topic.id,
        chatMessage,
        undefined, // channelOwner
        undefined, // metadata
        activeModel.personId // author - use the AI model's ID
      );
      
      console.log(`[AIAssistantModel.handleAIMessage] Message sent successfully with model's personId`);
    } catch (error) {
      console.error('[AIAssistantModel.handleAIMessage] Error sending AI message:', error);
      throw error;
    }
  }
}
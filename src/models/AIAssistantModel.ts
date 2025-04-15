/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import { SHA256IdHash, ensureIdHash, ensureHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';

// ONE.models imports
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';

// Local imports
import type { LLM } from '../@OneObjectInterfaces';
import type { Model } from '../models/chat/types';
import type { LLMManager } from './ai/LLMManager';
import { AppModel } from "./AppModel";
import type { LLMSettings } from '../types/ai';
import { TypedEvent } from './events';
import { createTopic, getOrCreateSomeoneForLLM, getPersonIdForLLM, slugifyModelName } from '../utils/contactUtils';

// Direct import for external libraries
import * as FileSystem from 'expo-file-system';
import { debug } from '../utils/DebugService';
import { ModelService } from '../services/ModelService';
// Import llama from one.core instead of directly from llama.rn
import * as llama from '@refinio/one.core/lib/system/react-native-llama.js';

/**
 * AI Assistant Model
 * 
 * This class serves as the interface between LLM capabilities and the chat system.
 * It delegates model lifecycle to LLMManager while maintaining the chat interaction flow.
 * 
 * Key responsibilities:
 * - Creating and maintaining AI chat topics
 * - Processing user messages and routing them to appropriate models
 * - Generating AI responses through the LLM interface
 * - Managing topic-to-model mappings
 */

/**
 * Default AI model options available in the system
 * These are NOT recipes, just configuration objects used as fallbacks
 * when no actual models are loaded from the system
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
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  enterTopicRoom(topicId: string): Promise<any>;
  findTopicById?(id: string): Promise<any>;
}

/**
 * A local implementation of OEvent since imports are failing
 */
class SimpleOEvent<T> {
  private listeners: T[] = [];

  public listen(callback: T): { remove: () => void } {
    this.listeners.push(callback);
    return {
      remove: () => {
        const index = this.listeners.indexOf(callback);
        if (index >= 0) {
          this.listeners.splice(index, 1);
        }
      }
    };
  }

  public emit(...args: any[]): void {
    for (const listener of this.listeners) {
      try {
        (listener as any)(...args);
      } catch (error) {
        console.error('Error in event listener:', error);
      }
    }
  }
}

// Extend AppModel interface to include llmManager property
interface ExtendedAppModel extends AppModel {
  llmManager: LLMManager;
}
  
// Define type aliases that accept either the hash objects or their string representation
type SomeoneIdType = SHA256IdHash<Someone> | string;
type PersonIdType = SHA256IdHash<Person> | string;
  
/**
 * AIAssistantModel class
 * 
 * Central controller for AI functionality within the app.
 * Integrates with ONE core components for persistence and communication.
 */
export default class AIAssistantModel {
  private leuteModel!: LeuteModel;
  // Store TopicModel and ChannelManager directly
  private topicModel!: TopicModelWithCreateGroupTopic;
  private channelManager!: ChannelManager;
  private appModel!: ExtendedAppModel; // Keep AppModel ref if needed for other things
  private llmManager: any;
  private personId!: SHA256IdHash<Person>;
  private profileId!: SHA256IdHash<Profile>;
  private isInitialized = false;
  
  // Add missing property declarations
  private topicDisplayNames: Record<string, string> = {};
  private onAITopicsChanged?: SimpleOEvent<() => void>;
  private onModelAdded = new SimpleOEvent<(model: any) => void>();
  private onModelRemoved = new SimpleOEvent<(modelIdHash: string) => void>();
  private topicLoadingState = new Map<string, boolean>();
  private onTopicLoadingStateChanged = new SimpleOEvent<(topicId: string, isLoading: boolean) => void>();
  private _loggedMissingTopics = new Set<string>();
  private _loggedReadinessState = new Set<string>();
  private activeTopicProcessing = new Set<string>();
  private processingMap = new Map<string, boolean>();
  private messageQueues = new Map<string, { isProcessing: boolean, queue: any[] }>();
  private MAX_QUEUE_SIZE_PER_TOPIC = 10;
  private modelContexts = new Map<string, any>();
  private modelPaths = new Map<string, string>();
  private contextInUse = new Map<string, boolean>();
  private persistentStoreModel?: any;
  private settings: any = {};
  private subscriptions: Array<{ remove: () => void }> = [];
  
  // Cache for LLM contexts
  private llmContexts: Map<string, {
    context: any[];
    pendingMessages: any[];
  }> = new Map();
  
  // Direct mapping between topic IDs and model IDs
  private topicModelMap = new Map<string, string>();
  
  // Track processing state of messages to prevent duplicate processing
  private processingMessageIds: Set<string> = new Set();
  
  // Add availableLLMModels property to store model info for quick lookup
  private availableLLMModels: Array<{
    id: string;
    name: string;
    displayName?: string;
    personId: SHA256IdHash<Person> | string
  }> = [];
  
  // Cache of known AI contact IDs
  private _aiContacts: Set<string> = new Set();
  
  /**
   * Constructor for AIAssistantModel
   */
  constructor(
    leuteModel: LeuteModel,
    personId: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Profile>
  ) {
    console.log('[AIAssistantModel] Constructor called');
    this.leuteModel = leuteModel;
    this.personId = personId;
    this.profileId = profileId;
    console.log(`[AIAssistantModel] Initialized with personId=${personId} and profileId=${profileId}`);
  }

  /**
   * Sets the LLM Manager instance.
   * Called by AppModel before init.
   */
  setLLMManager(manager: LLMManager) {
    console.log('[AIAssistantModel] Setting LLM manager');
    this.llmManager = manager;
  }

  /**
   * Sets the AppModel instance.
   * Called by AppModel before init to provide the current reference.
   */
  setAppModel(appModel: ExtendedAppModel) {
      console.log('[AIAssistantModel] Setting AppModel reference');
      this.appModel = appModel;
      // Optionally set leuteModel here if it should always come from AppModel
      // this.leuteModel = appModel.leuteModel;
  }

  /**
   * Initialize the AI Assistant model
   * Now relies on setAppModel and setLLMManager having been called.
   * 
   * @returns {Promise<void>} A promise that resolves when initialization is complete.
   * @throws {Error} If initialization fails.
   */
  public async init(): Promise<void> {
    console.log('[AIAssistantModel] Initializing...');
    
    if (this.isInitialized) {
        console.warn('[AIAssistantModel] Already initialized.');
        return;
    }

    try {
      // Ensure dependencies are set - fail fast with clear errors
    if (!this.appModel) {
        throw new Error('[AIAssistantModel] Initialization failed: appModel not set via setAppModel()');
    }

    if (!this.llmManager) {
        throw new Error('[AIAssistantModel] Initialization failed: llmManager not set via setLLMManager()');
      }
      
      // Critical: Set topicModel reference from appModel
      this.topicModel = this.appModel.topicModel;
      if (!this.topicModel) {
        throw new Error('[AIAssistantModel] Initialization failed: topicModel is undefined in appModel');
      }
      
      // Set channel manager if available
      this.channelManager = (this.appModel as any)._channelManager;
      if (!this.channelManager) {
        console.warn('[AIAssistantModel] channelManager is undefined in appModel, some features may not work');
      }
      
      // Mark as initialized BEFORE setting up event listeners to prevent race conditions
      this.isInitialized = true;
      
      // Setup event listeners - now they can safely call refreshModels() if triggered
        this.setupEventListeners();
        
      // Initialize AI topics
        await this.initializeAiTopics();
      
      // Refresh models - now this will succeed because isInitialized is true
      await this.refreshModels();
      
        console.log('[AIAssistantModel] Initialization complete');
    } catch (error) {
        console.error('[AIAssistantModel] Initialization failed:', error);
      this.isInitialized = false;
      throw error;
    }
  }
  
  /**
   * Sets up event listeners for model imports and channel updates
   */
  private setupEventListeners(): void {
      console.log('[AIAssistantModel] Setting up event listeners...');
      
      try {
        // Listen for model imports to ensure contacts are created
        if (this.llmManager.onModelImported) {
          console.log('[AIAssistantModel] Setting up model import listener');
          const importSubscription = this.llmManager.onModelImported.listen(async (model: any) => {
            console.log(`[AIAssistantModel] Model import detected: ${model?.name || 'unknown'}`);
            
            // Refresh models to ensure contacts and topics are created
            await this.refreshModels();
          });
          
          // Store subscription for cleanup
          this.subscriptions.push(importSubscription);
        } else {
          console.warn('[AIAssistantModel] LLMManager does not have onModelImported event');
        }
        
        // Listen for channel updates that might contain new models
        if (this.llmManager.onChannelUpdated) {
          console.log('[AIAssistantModel] Setting up channel update listener');
          const channelSubscription = this.llmManager.onChannelUpdated.listen(async (channelId: string) => {
            if (channelId === 'llm') {
              console.log('[AIAssistantModel] LLM channel update detected');
              
              // Refresh models to ensure contacts and topics are created
              await this.refreshModels();
            }
          });
          
          // Store subscription for cleanup
          this.subscriptions.push(channelSubscription);
        }
      } catch (error) {
        console.error('[AIAssistantModel] Error setting up event listeners:', error);
      }
  }
  
  /**
   * Initialize AI topics by creating contacts and topics for available LLMs.
   * Uses this.appModel internally.
   */
  private async initializeAiTopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics');
    
    try {
      // Get all models using the correct method name
      const models = await this.llmManager.listModels();
      console.log(`[AIAssistantModel] Found ${models.length} models to initialize AI topics for`);
      
      // Process each model to ensure a topic exists
      for (const model of models) {
        try {
          // Skip models that don't have a name
          if (!model.name) {
            console.warn('[AIAssistantModel] Skipping model with no name:', model);
            continue;
          }
        
        console.log(`[AIAssistantModel] Processing model: ${model.name}`);
        
          // First try to get idHash directly from the model
          let modelId = model.idHash;
          
          // If not available, calculate it using calculateHashes
          if (!modelId) {
            try {
              const { idHash } = await this.llmManager.calculateHashes(model);
              modelId = idHash;
              // At this point, model.idHash should be set by calculateHashes
            } catch (hashError) {
              console.error(`[AIAssistantModel] Error calculating hash for model ${model.name}:`, hashError);
              // Try getting the hash by name as a fallback
              modelId = await this.llmManager.getModelIdHash(model.name);
            }
          }
          
          if (!modelId) {
            console.error(`[AIAssistantModel] Could not determine ID hash for model ${model.name}, skipping`);
          continue;
        }
        
        // Generate a standard topic ID based on model name
          const cleanName = slugifyModelName(model.name);
        const topicId = `chat-with-${cleanName}`;
        
          // Set loading state
          this.setTopicLoadingState(topicId, true);
          
          // Update the topic-model mapping
          this.topicModelMap.set(topicId, modelId);
          
          // Use the single source of truth for Someone creation
          const someone = await this.getOrCreateSomeoneForModel(model.name);
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            continue;
          }

          // Ensure Someone is in contacts list
          try {
          const others = await this.leuteModel.others();
            // Convert to string and use more robust comparison
            const someoneIdHash = (someone as any).idHash?.toString();
            const isInContacts = others.some(contact => {
              const contactIdHash = (contact as any).idHash?.toString();
              return contactIdHash === someoneIdHash;
            });
            
          if (!isInContacts) {
              console.log(`[AIAssistantModel] Adding Someone for model ${model.name} to contacts`);
              await this.leuteModel.addSomeoneElse((someone as any).idHash);
            } else {
              console.log(`[AIAssistantModel] Someone for model ${model.name} already in contacts`);
            }
          } catch (error) {
            console.error(`[AIAssistantModel] Error adding Someone to contacts for model ${model.name}:`, error);
          }
          
          // Create or verify topic exists
          try {
            const displayName = `Chat with ${model.name}`;
            
            // Don't use dynamic imports
            const llmObject = {
              $type$: 'LLM',
              name: model.name,
              displayName: model.name,
              creator: this.leuteModel.myMainIdentity?.() || '',
              created: new Date(),
              modified: new Date(),
              createdAt: new Date().toISOString(),
              lastUsed: new Date().toISOString(),
              idHash: modelId // Include the idHash in the object
            };
            
            // Call createTopic with all required arguments
            const modelContainer = {
              // Pass the actual models from AppModel, casting to 'any' to bypass strict checks if needed
              topicModel: this.appModel.topicModel as any,
              channelManager: (this.appModel as any)._channelManager as any
            };
            // Call createTopic with the correct someoneIdHash obtained earlier
            await createTopic(
              llmObject,
              modelId,
              modelContainer as any,
              this.llmManager,
              (someone as any).idHash
            );
            
            // Trust that createTopic succeeded - remove verification
            console.log(`[AIAssistantModel] Successfully created topic ${topicId}`);
          } catch (error) {
            console.error(`[AIAssistantModel] Failed to create/verify topic ${topicId}:`, error);
            // Clear loading state on failure
            this.setTopicLoadingState(topicId, false);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Failed to process model ${model.name}:`, error);
          continue;
        }
      }
      
      console.log(`[AIAssistantModel] AI topics initialization complete`);
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      throw error;
    }
  }
  
  /**
   * Preloads models in the background to speed up initial usage
   * This is a non-blocking operation that initializes models
   */
  private async preloadModelsInBackground(): Promise<void> {
    console.log('[AIAssistantModel] Starting background model preloading');
    try {
      const llmManager = this.getLLMManager();
      const models = await llmManager.listModels();
      
      if (!models || models.length === 0) {
        console.log('[AIAssistantModel] No models to preload');
        return;
      }
      
      console.log(`[AIAssistantModel] Preloading ${models.length} models in background`);
      
      // Start loading models in sequence
      for (const model of models) {
        try {
          if (!model.name) continue;
          
          console.log(`[AIAssistantModel] Preloading model: ${model.name}`);
          const modelId = (model as any).idHash || await llmManager.getModelIdHash(model.name);
          
          if (!modelId) {
            console.warn(`[AIAssistantModel] Could not determine ID hash for model ${model.name}, skipping preload`);
            continue;
          }
          
          // Check if model is already loaded
          const isLoaded = await llmManager.isModelLoaded(modelId);
          if (isLoaded) {
            console.log(`[AIAssistantModel] Model ${model.name} already loaded, skipping preload`);
            continue;
          }
          
          // Start loading the model - cast to any to avoid TS errors
          await (llmManager as any).prepareModel(modelId);
          console.log(`[AIAssistantModel] Successfully preloaded model: ${model.name}`);
        } catch (modelError) {
          console.error(`[AIAssistantModel] Error preloading model ${model?.name || 'unknown'}:`, modelError);
          // Continue with next model
        }
      }
      
      console.log('[AIAssistantModel] Background model preloading complete');
    } catch (error) {
      console.error('[AIAssistantModel] Error during background model preloading:', error);
    }
  }
  
  /**
   * Updates the list of available LLM models from the LLMManager
   * This maintains a cache of models for quick reference
   */
  private async updateAvailableLLMModels(): Promise<void> {
    console.log('[AIAssistantModel] Updating available LLM models');
    try {
      const llmManager = this.getLLMManager();
      const models = await llmManager.listModels();
      
      // Clear existing models
      this.availableLLMModels = [];
      
      // Process each model
      for (const model of models) {
        if (!model.name) continue;
        
        try {
          const modelId = (model as any).idHash || await llmManager.getModelIdHash(model.name);
          // Pass only the model name to match the expected signature
          const personId = await getPersonIdForLLM(model.name);
          
          this.availableLLMModels.push({
            id: modelId,
            name: model.name,
            displayName: (model as any).displayName || model.name,
            personId: personId || modelId // Fallback to modelId if personId is undefined
          });
          
        } catch (modelError) {
          console.error(`[AIAssistantModel] Error processing model ${model.name}:`, modelError);
        }
      }
      
      console.log(`[AIAssistantModel] Updated available LLM models: ${this.availableLLMModels.length} models`);
      
      // Emit an event if we have listeners
      if (this.onAITopicsChanged) {
        this.onAITopicsChanged.emit();
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error updating available LLM models:', error);
    }
  }
  
  /**
   * Refreshes all models
   * This method is called during initialization and when models are imported
   */
  public async refreshModels(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Refreshing models');
      
      // Required models check - no need to check isInitialized anymore since 
      // we only call this after setting isInitialized = true
      if (!this.llmManager || !this.topicModel) {
        console.error('[AIAssistantModel] Cannot refresh models - required models missing');
        return;
      }
      
      // Update available LLM models
      await this.updateAvailableLLMModels();
      
      // Get all models using the proper method
      const models = await this.llmManager.listModels();
      
      console.log(`[AIAssistantModel] Found ${models.length} models to refresh`);
      
      // Process each model to ensure a Someone exists and is in contacts
      for (const model of models) {
        try {
          // Skip models without name
          if (!model.name) {
            console.warn('[AIAssistantModel] Skipping model with no name:', model);
            continue;
          }
          
          console.log(`[AIAssistantModel] Processing model: ${model.name}`);
          
          // Get Someone for this model
          const someone = await this.getOrCreateSomeoneForModel(model.name);
          if (!someone) {
            // This is not necessarily an error - the model might still be importing
            console.log(`[AIAssistantModel] No Someone available for model ${model.name} yet - will retry on next refresh`);
            continue;
          }
          
          // Ensure Someone is in contacts
          try {
            const others = await this.leuteModel.others();
            const someoneIdHash = (someone as any).idHash?.toString();
            const isInContacts = others.some((contact: any) => {
              const contactIdHash = contact.idHash?.toString();
              return contactIdHash === someoneIdHash;
            });
            
            if (!isInContacts) {
              console.log(`[AIAssistantModel] Adding Someone for model ${model.name} to contacts`);
              await this.leuteModel.addSomeoneElse((someone as any).idHash);
            } else {
              console.log(`[AIAssistantModel] Someone for model ${model.name} already in contacts`);
            }
          } catch (error) {
            console.error(`[AIAssistantModel] Error adding Someone to contacts for model ${model.name}:`, error);
          }
          
          // Ensure topic exists for this model - only attempt if we have a valid Someone
          await this.ensureTopicForModel(model);
        } catch (modelError) {
          console.error(`[AIAssistantModel] Error refreshing model ${model?.name || 'unknown'}:`, modelError);
        }
      }
      
      console.log('[AIAssistantModel] Model refresh complete');
      
      // Notify listeners that topics may have changed
      if (this.onAITopicsChanged) {
        this.onAITopicsChanged.emit();
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error during model refresh:', error);
    }
  }
  
  /**
   * Gets or creates a Someone object for a model
   * @param modelName Name of the model to create a Someone for
   * @returns Promise resolving to a Someone object or undefined if creation failed
   */
  private async getOrCreateSomeoneForModel(modelName: string): Promise<Someone | undefined> {
    try {
      console.log(`[AIAssistantModel] Getting or creating Someone for model ${modelName}`);
      
      // Check if the model actually exists in the LLMManager before proceeding
      try {
        const model = await this.llmManager.getModelByName(modelName);
        if (!model) {
          console.log(`[AIAssistantModel] Model ${modelName} not found in LLMManager yet, will try again later`);
          // Don't treat this as an error - the model may still be importing
          return undefined;
        }
      } catch (err) {
        // Model not fully imported yet, we'll catch it on a later refresh
        console.log(`[AIAssistantModel] Model ${modelName} not fully imported yet: ${err}`);
        return undefined;
      }
      
      // Use the utility function from contactUtils
      const someone = await getOrCreateSomeoneForLLM(modelName, {
        leuteModel: this.leuteModel,
        llmManager: this.llmManager
      });
      
      if (someone) {
        console.log(`[AIAssistantModel] Successfully got/created Someone for model ${modelName}: ${someone.idHash}`);
      } else {
        console.error(`[AIAssistantModel] Failed to get/create Someone for model ${modelName}`);
      }
      
      return someone;
    } catch (error) {
      console.error(`[AIAssistantModel] Error getting/creating Someone for model ${modelName}:`, error);
      return undefined;
    }
  }
  
  /**
   * Checks if a topic exists
   * @param topicId ID of the topic to check
   * @returns Promise resolving to boolean indicating whether the topic exists
   */
  private async checkTopicExists(topicId: string): Promise<boolean> {
    try {
      // Check if the topic model has either findTopicById or topics.queryById method
      if (this.topicModel.findTopicById) {
        const topic = await this.topicModel.findTopicById(topicId);
        return !!topic;
      } else if (this.topicModel.topics && this.topicModel.topics.queryById) {
        const topic = await this.topicModel.topics.queryById(topicId);
        return !!topic;
      }
      
      console.warn(`[AIAssistantModel] Could not check if topic ${topicId} exists - no suitable method found`);
      return false;
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if topic ${topicId} exists:`, error);
      return false;
    }
  }

  /**
   * Gets the display name for a model
   * @param modelId ID of the model
   * @returns Promise resolving to the model name or undefined if not found
   */
  private async getModelName(modelId: string): Promise<string | undefined> {
    try {
      const llmManager = this.getLLMManager();
      const models = await llmManager.listModels();
      
      // Find model by ID with proper type
      const model = models.find((m: any) => m.idHash === modelId || calculateIdHashOfObj(m).toString() === modelId);
      
      if (model) {
        return model.name;
      }
      
      console.warn(`[AIAssistantModel] Model with ID ${modelId} not found`);
      return undefined;
    } catch (error) {
      console.error(`[AIAssistantModel] Error getting model name for ${modelId}:`, error);
      return undefined;
    }
  }

  /**
   * Generates a display name for a topic based on model name or ID
   * @param modelNameOrId Name or ID of the model
   * @returns Generated display name
   */
  private generateTopicDisplayName(modelNameOrId: string): string {
    // Add "Chat with" prefix if not already present
    if (modelNameOrId.toLowerCase().startsWith('chat with')) {
      return modelNameOrId;
    }
    
    return `Chat with ${modelNameOrId}`;
  }

  /**
   * Sends an initial system message to a topic
   * @param topicId ID of the topic to send the message to
   */
  private async sendInitialSystemMessage(topicId: string): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Sending initial system message to topic ${topicId}`);
      
      // Get the model for this topic
      const modelId = this.topicModelMap.get(topicId);
      if (!modelId) {
        console.warn(`[AIAssistantModel] No model mapped for topic ${topicId}, skipping initial message`);
        return;
      }
      
      // Get model name
      const modelName = await this.getModelName(modelId) || 'AI Assistant';
      
      // Create system message
      const systemMessage = {
        $type$: 'ChatMessage',
        id: `system-welcome-${topicId}`,
        text: `Welcome to your conversation with ${modelName}. How can I assist you today?`,
        sender: this.personId,
        timestamp: Date.now(),
        isSystem: true
      };
      
      // Send message to topic
      await this.sendResponseToTopic(topicId, systemMessage.text);
      
      console.log(`[AIAssistantModel] Sent initial system message to topic ${topicId}`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error sending initial system message to topic ${topicId}:`, error);
    }
  }

  /**
   * Sends a response to a topic
   * @param topicId ID of the topic to send the response to
   * @param text Text of the response
   */
  private async sendResponseToTopic(topicId: string, text: string): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Sending response to topic ${topicId}`);
      
      // Get the topic
      const topic = await this.topicModel.topics.queryById(topicId);
      if (!topic) {
        console.error(`[AIAssistantModel] Topic ${topicId} not found, cannot send response`);
        return;
      }
      
      // Create message object
      const message = {
        $type$: 'ChatMessage',
        id: `ai-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        text,
        sender: this.personId,
        timestamp: Date.now()
      };
      
      // Enter the topic room if supported
      if (this.topicModel.enterTopicRoom) {
        await this.topicModel.enterTopicRoom(topicId);
      }
      
      // Try different approaches to send the message
      
      // Try approach 1: Direct sendMessage on topicModel if it exists
      if (typeof (this.topicModel as any).sendMessage === 'function') {
        console.log(`[AIAssistantModel] Sending message via topicModel.sendMessage`);
        await (this.topicModel as any).sendMessage(topicId, message);
        console.log(`[AIAssistantModel] Successfully sent response to topic ${topicId}`);
        return;
      }
      
      // Try approach 2: Use postMessage on topic if it exists
      if (typeof (topic as any).postMessage === 'function') {
        console.log(`[AIAssistantModel] Sending message via topic.postMessage`);
        await (topic as any).postMessage(message);
        console.log(`[AIAssistantModel] Successfully sent response to topic ${topicId}`);
        return;
      }
      
      // Try approach 3: Use sendMessageToTopic on appModel if it exists
      if (this.appModel && typeof (this.appModel as any).sendMessageToTopic === 'function') {
        console.log(`[AIAssistantModel] Sending message via appModel.sendMessageToTopic`);
        await (this.appModel as any).sendMessageToTopic(topicId, message);
        console.log(`[AIAssistantModel] Successfully sent response to topic ${topicId}`);
        return;
      }
      
      // Try approach 4: Use topicModel.topics.sendMessage if it exists
      if (this.topicModel.topics && typeof (this.topicModel.topics as any).sendMessage === 'function') {
        console.log(`[AIAssistantModel] Sending message via topicModel.topics.sendMessage`);
        await (this.topicModel.topics as any).sendMessage(topicId, message);
        console.log(`[AIAssistantModel] Successfully sent response to topic ${topicId}`);
        return;
      }
      
      // If we reach here, no known method worked
      console.error(`[AIAssistantModel] Could not find a way to send message to topic ${topicId}`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error sending response to topic ${topicId}:`, error);
    }
  }
  
  /**
   * Creates topics for all models that have been mapped
   * @returns Promise resolving to array of created topic IDs
   */
  private async createTopicsForMappedModels(): Promise<string[]> {
    const createdTopicIds: string[] = [];
    
    try {
      console.log(`[AIAssistantModel] Creating topics for ${this.topicModelMap.size} mapped models`);
      
      // Convert map entries to array before iterating to avoid TS2802 error
      for (const [topicId, mappedModelId] of Array.from(this.topicModelMap.entries())) {
        // Skip if topic already exists
        const topicExists = await this.checkTopicExists(topicId);
        if (topicExists) {
          console.log(`[AIAssistantModel] Topic ${topicId} already exists, skipping creation`);
          continue;
        }
        
        const modelId = this.topicModelMap.get(topicId);
        if (!modelId) {
          console.warn(`[AIAssistantModel] No model ID found for topic ${topicId}, skipping`);
          continue;
        }
        
        // Get model name - properly await the async result
        const modelName = await this.getModelName(modelId);
        
        console.log(`[AIAssistantModel] Processing topic ${topicId} for model ${modelId} (${modelName || 'unnamed'})`);
        
        // Create a new topic
        try {
          // Generate a display name for the model - handle either string case
          const displayName = this.generateTopicDisplayName(modelName || modelId);
          
          // Create the topic
          console.log(`[AIAssistantModel] Creating topic ${topicId} with name ${displayName}`);
          
          // Access the topic model via any to avoid TypeScript errors
          // The LeuteModel definition might be missing this property in the type definitions
          const topicModel = (this.leuteModel as any).topicModel as TopicModelWithCreateGroupTopic;
          
          if (!topicModel) {
            console.error(`[AIAssistantModel] Cannot create topic - topicModel not available`);
            continue;
          }
          
          await topicModel.createGroupTopic(displayName, topicId);
          
          // Store display name for future reference
          this.topicDisplayNames[topicId] = displayName;
          
          // Send initial system message
          await this.sendInitialSystemMessage(topicId);
          
          // Mark this topic as created
          createdTopicIds.push(topicId);
        } catch (topicErr) {
          console.error(`[AIAssistantModel] Error creating topic ${topicId}:`, topicErr);
        } finally {
          // Clear loading state
          this.setTopicLoadingState(topicId, false);
        }
      }
      
      console.log(`[AIAssistantModel] Created/verified ${createdTopicIds.length} topics`);
      return createdTopicIds;
    } catch (err) {
      console.error(`[AIAssistantModel] Error processing topics:`, err);
      return createdTopicIds; // Return any topics that were created before the error
    }
  }
  
  /**
   * Gets display name for a topic
   * @param topicId ID of the topic
   * @returns Display name or undefined if not found
   */
  public getTopicDisplayName(topicId: string): string | undefined {
    return this.topicDisplayNames[topicId];
  }
  
  /**
   * Sets display name for a topic
   * @param topicId ID of the topic
   * @param name Display name to set
   */
  public setTopicDisplayName(topicId: string, name: string): void {
    this.topicDisplayNames[topicId] = name;
  }
  
  /**
   * Gets all AI topic IDs
   * @returns Array of AI topic IDs
   */
  public getAllAITopicIds(): string[] {
    return Array.from(this.topicModelMap.keys());
  }
  
  /**
   * Emits an event to notify that AI topics list has changed
   */
  private emitAITopicsChanged(): void {
    if (!this.onAITopicsChanged) {
      // Use SimpleOEvent instead of imported OEvent since there are import issues
      this.onAITopicsChanged = new SimpleOEvent<() => void>();
    }
    this.onAITopicsChanged.emit();
  }

  /**
   * Ensure a topic exists for the given model
   * @param model The model to create a topic for
   * @returns The topic ID
   */
  private async ensureTopicForModel(model: any): Promise<string> {
    try {
      if (!model) {
        throw new Error('[AIAssistantModel] Cannot create topic for undefined model');
      }
      
      // Generate topic ID using the slugified model name
      const cleanModelName = slugifyModelName(model.name);
    const expectedTopicId = `chat-with-${cleanModelName}`;
      console.log(`[AIAssistantModel] Using topic ID ${expectedTopicId} for model ${model.name}`);
      
      let topic;
      
      try {
        // Check if topic exists first - safely handle optional method
        topic = this.topicModel.findTopicById 
          ? await this.topicModel.findTopicById(expectedTopicId)
          : await this.topicModel.topics.queryById(expectedTopicId);
        
        if (!topic) {
          console.log(`[AIAssistantModel] Topic ${expectedTopicId} not found, creating new topic`);
          // Get the person ID to chat with
          const personId = model.personId || await this.llmManager.getModelPersonId(model.name);
          
          if (!personId) {
            console.error(`[AIAssistantModel] Cannot create topic without personId for model ${model.name}`);
            return expectedTopicId;
          }
          
          // Get or create a Someone for the LLM - fix parameter types
          const someone = await getOrCreateSomeoneForLLM(model.name, {
            leuteModel: this.leuteModel,
            llmManager: this.llmManager
          });
          
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            return expectedTopicId;
          }
          
          // Create a topic for the model - fix parameter types
          topic = await createTopic(
            model,
            await this.llmManager.getModelIdHash(model.name),
            { 
              topicModel: this.topicModel as any, 
              channelManager: this.channelManager 
            },
            this.llmManager,
            (someone as any).idHash
          );
          
          if (topic) {
            console.log(`[AIAssistantModel] Successfully created topic ${expectedTopicId} for model ${model.name}`);
            } else {
            console.error(`[AIAssistantModel] Failed to create topic for model ${model.name}`);
          }
          } else {
          console.log(`[AIAssistantModel] Topic ${expectedTopicId} already exists for model ${model.name}`);
        }
      } catch (error) {
        console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
      }
      
      // Map the topic to the model (use managed ID hash retrieval, never direct property access)
      const modelIdHash = await this.llmManager.getModelIdHash(model.name);
      if (modelIdHash) {
        this.topicModelMap.set(expectedTopicId, modelIdHash);
      } else {
        console.error(`[AIAssistantModel] No model ID hash available for mapping topic ${expectedTopicId}`);
      }
      
      // Return the topic ID
      return expectedTopicId;
        } catch (error) {
      console.error(`[AIAssistantModel] Error in ensureTopicForModel:`, error);
      return `chat-with-${slugifyModelName(model.name)}`;
    }
  }

  /**
   * Set loading state for a topic and notify listeners
   * @param topicId The ID of the topic
   * @param isLoading Whether the topic is loading
   */
  private setTopicLoadingState(topicId: string, isLoading: boolean): void {
    const currentState = this.topicLoadingState.get(topicId);
    if (currentState === isLoading) return; // No change
    
    console.log(`[AIAssistantModel] Setting topic loading state for ${topicId}: ${isLoading}`);
    this.topicLoadingState.set(topicId, isLoading);
    this.onTopicLoadingStateChanged.emit(topicId, isLoading);
  }

  /**
   * Checks if a profile ID or person ID belongs to an AI assistant
   * @param profileIdOrPersonId The profile ID or person ID to check
   * @returns True if the profile belongs to an AI assistant, false otherwise
   */
  public isAIContact(profileIdOrPersonId: string | SHA256IdHash<Profile> | SHA256IdHash<Person>): boolean {
    try {
      if (!profileIdOrPersonId) return false;
      
      const idString = profileIdOrPersonId.toString();
      
      // Check if this ID is in our known AI contacts cache
      if (this._aiContacts.has(idString)) {
        return true;
      }
      
      // Check if this ID matches any known AI model person IDs
      for (const model of this.availableLLMModels) {
        if (model.personId && model.personId.toString() === idString) {
          // Add to cache for future lookups
          this._aiContacts.add(idString);
          return true;
        }
      }
      
      return false;
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if profile ${profileIdOrPersonId} is AI:`, error);
      return false;
    }
  }

  /**
   * Asynchronously checks if a profile ID or person ID belongs to an AI assistant
   * This method performs a more thorough check than isAIContact by querying LLM models
   * @param profileIdOrPersonId The profile ID or person ID to check
   * @returns Promise resolving to true if the profile belongs to an AI assistant, false otherwise
   */
  public async isAIContactAsync(profileIdOrPersonId: string | SHA256IdHash<Profile> | SHA256IdHash<Person>): Promise<boolean> {
    try {
      // First check the synchronous method for speed
      const isAI = this.isAIContact(profileIdOrPersonId);
      if (isAI) return true;

      // If not identified synchronously, perform more thorough checks
      if (!profileIdOrPersonId) return false;
      
      const idString = profileIdOrPersonId.toString();
      console.log(`[AIAssistantModel] Performing async AI contact check for ${idString}`);
      
      // Check against all models asynchronously
      try {
        // Force a refresh of available models if necessary
        if (!this.availableLLMModels || this.availableLLMModels.length === 0) {
          await this.updateAvailableLLMModels();
        }
        
        // Check again against possibly refreshed models
        for (const model of this.availableLLMModels) {
          if (model.personId && model.personId.toString() === idString) {
            // Add to cache for future lookups
            this._aiContacts.add(idString);
            return true;
          }
        }
        
        // Check if we have a LLMManager that can tell us more
        const llmManager = this.getLLMManager();
        if (llmManager && typeof (llmManager as any).isPersonIdAI === 'function') {
          const isPersonAI = await (llmManager as any).isPersonIdAI(idString);
          if (isPersonAI) {
            // Add to cache for future lookups
            this._aiContacts.add(idString);
            return true;
          }
        }
      } catch (error) {
        console.error(`[AIAssistantModel] Error in async AI contact check:`, error);
      }
      
      return false;
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if profile ${profileIdOrPersonId} is AI:`, error);
      return false;
    }
  }

  /**
   * Check if a topic is ready for use
   * @param topicId The ID of the topic to check
   * @returns true if the topic is ready for use, false if it's still loading
   */
  public isTopicReady(topicId: string): boolean {
    // First check if we're explicitly tracking this topic as loading
    if (this.topicLoadingState.get(topicId) === true) {
      return false;
    }
    
    // Next check if the model for this topic is loaded
    const modelIdHash = this.topicModelMap.get(topicId);
    if (!modelIdHash) {
      // Check if this is an expected model ID that just hasn't been mapped yet
      // But only log this message once per topic to avoid spamming the console
      if (!this._loggedMissingTopics?.has(topicId)) {
        if (!this._loggedMissingTopics) this._loggedMissingTopics = new Set<string>();
        this._loggedMissingTopics.add(topicId);
        console.log(`[AIAssistantModel] Cannot determine readiness for topic ${topicId} - no model mapping found`);
      }
      return false;
    }
    
    try {
    // Check if the LLM is loaded - this is all we need now
    const llmManager = this.getLLMManager();
    const isModelLoaded = llmManager.isModelLoaded(modelIdHash);
    
    // Only log this message once per topic state change to avoid spamming
    const cacheKey = `${topicId}:${isModelLoaded}`;
    if (!this._loggedReadinessState?.has(cacheKey)) {
      if (!this._loggedReadinessState) this._loggedReadinessState = new Set<string>();
      this._loggedReadinessState.add(cacheKey);
      console.log(`[AIAssistantModel] Topic ${topicId} readiness check: model loaded: ${isModelLoaded}, overall: ${isModelLoaded}`);
    }
    
    return isModelLoaded;
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if topic ${topicId} is ready:`, error);
      return false;
    }
  }
  
  /**
   * Check if a topic is currently loading
   * @param topicId The topic ID to check
   * @returns True if the topic is loading, false otherwise
   */
  private isTopicLoading(topicId: string): boolean {
    return this.topicLoadingState.get(topicId) || false;
  }

  /**
   * Check if the AI assistant model is ready
   * @returns true if the model is initialized and ready for use
   */
  public isReady(): boolean {
    return this.isInitialized && !!this.llmManager;
  }

  /**
   * Get the model's initialization status with detailed information
   * @returns An object with status information about the model
   */
  public getStatus(): {
    initialized: boolean;
    llmManagerAvailable: boolean;
    topicsReady: boolean;
    topicCount: number;
    loadingTopicCount: number;
    modelsLoaded: boolean
  } {
    // Get basic status
    const initialized = this.isInitialized;
    let llmManagerAvailable = false;
    const topicCount = this.topicModelMap.size;
    let modelsLoaded = false;
    
    let loadingTopicCount = 0;
    
    // Convert map entries to array before iterating to avoid TS2802 error
    for (const [topicId, isLoading] of Array.from(this.topicLoadingState.entries())) {
      if (isLoading) loadingTopicCount++;
    }
    
    // Check if LLM manager has any models loaded
    try {
      const llmManager = this.getLLMManager();
      llmManagerAvailable = true;
      
      // Use the public hasLoadedModels method to safely check model loading status
      // This avoids calling async methods in a sync function
      modelsLoaded = llmManager.hasLoadedModels();
    } catch (e) {
      console.warn('[AIAssistantModel] Error checking models status:', e);
      llmManagerAvailable = false;
      modelsLoaded = false;
    }
    
    // Overall topics readiness
    const topicsReady = topicCount > 0 && loadingTopicCount === 0;
    
    return {
      initialized,
      llmManagerAvailable,
      topicsReady,
      topicCount,
      loadingTopicCount,
      modelsLoaded
    };
  }

  /**
   * Handle incoming message from a topic
   * Processes the message and generates an AI response if appropriate
   * @param topicId The ID of the topic where the message was received
   * @param message The message content (can be a string or an object)
   */
  public async handleTopicMessage(topicId: string, message: any): Promise<void> {
    // Simple logging of the incoming message
    console.log(`[AIAssistantModel] Received message in topic ${topicId}`);
    
    // Extract message text and sender info
    let messageText = '';
    let messageSender = 'unknown';
    let messageId = '';
    
    if (typeof message === 'string') {
      messageText = message;
      // Generate a deterministic ID for string messages
      messageId = calculateHashOfObj({ text: message, timestamp: Date.now() }).toString();
    } else if (typeof message === 'object') {
      // Extract message text
      if (message.messageRef && message.messageRef.text) {
        messageText = message.messageRef.text;
        if (message.messageRef.sender) {
          messageSender = message.messageRef.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      } else if (message.text) {
        messageText = message.text;
        if (message.sender) {
          messageSender = message.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      }
      
      // If we still don't have a messageId, generate one
      if (!messageId) {
        messageId = calculateHashOfObj(message).toString();
      }
    }
    
    // Skip processing messages from the AI itself - this is the only check we need
    if (messageSender === 'ai' || messageSender === 'assistant' || 
        (this.personId && messageSender === this.personId.toString())) {
      console.log('[AIAssistantModel] Skipping message from AI to prevent loops');
        return;
      }
      
      // Initialize the queue for this topic if it doesn't exist
      if (!this.messageQueues.has(topicId)) {
        this.messageQueues.set(topicId, {
          isProcessing: false,
          queue: []
        });
      }
      
      const queueInfo = this.messageQueues.get(topicId)!;
      
    // Check if queue is full - maintain reasonable queue size
      if (queueInfo.queue.length >= this.MAX_QUEUE_SIZE_PER_TOPIC) {
        console.log(`[AIAssistantModel] Queue for topic ${topicId} is full (${queueInfo.queue.length}), dropping oldest message`);
        queueInfo.queue.shift(); // Remove oldest message
      }
      
      // Add this message to the queue
    queueInfo.queue.push({ messageId, message, text: messageText });
      console.log(`[AIAssistantModel] Added message to queue for topic ${topicId}, queue size: ${queueInfo.queue.length}`);
      
    // Process the queue if not already processing
      if (!queueInfo.isProcessing) {
        await this.processMessageQueue(topicId);
    }
  }
  
  /**
   * Process messages in the queue for a specific topic
   * @param topicId The topic ID to process messages for
   */
  private async processMessageQueue(topicId: string): Promise<void> {
    const queueInfo = this.messageQueues.get(topicId);
    if (!queueInfo || queueInfo.queue.length === 0) {
      // No messages to process
      if (queueInfo) {
        queueInfo.isProcessing = false;
      }
      return;
    }
    
    // Mark as processing
    queueInfo.isProcessing = true;
    
    try {
      // Process each message in order
      while (queueInfo.queue.length > 0) {
        const { messageId, message, text } = queueInfo.queue[0];
        
        // Skip empty messages
        if (!text || text.trim() === '') {
          console.log(`[AIAssistantModel] Skipping empty message`);
          queueInfo.queue.shift(); // Remove from queue
          continue;
        }
        
        try {
          // Set topic loading state
          this.setTopicLoadingState(topicId, true);
          
          // Get model for this topic
          const modelId = this.topicModelMap.get(topicId);
          if (!modelId) {
            console.log(`[AIAssistantModel] No model mapped for topic ${topicId}, skipping message`);
            queueInfo.queue.shift(); // Remove from queue
            continue;
          }
          
          // Generate response using the model
          const response = await this.generateResponse(modelId, text, topicId);
          
          // Send the response back to the topic
          if (response) {
            await this.sendResponseToTopic(topicId, response);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Error processing message for topic ${topicId}:`, error);
        } finally {
          // Always clear loading state when done
          this.setTopicLoadingState(topicId, false);
        
        // Remove the processed message from the queue
        queueInfo.queue.shift();
        }
      }
    } finally {
      // Mark as not processing when queue is empty
      queueInfo.isProcessing = false;
    }
  }
  
  /**
   * Process a single message - this method is replaced by the queue-based approach above
   * and is kept only for backward compatibility
   */
  private async processMessage(topicId: string, message: any, messageHash: string): Promise<void> {
    // Delegate to the queue-based processing
    await this.handleTopicMessage(topicId, message);
  }

  /**
   * Gets the LLM manager, with safety checks
   * @returns The LLM manager
   * @throws Error if LLM manager is not available
   */
  private getLLMManager(): LLMManager {
    if (!this.llmManager) {
      throw new Error('[AIAssistantModel] LLMManager not available - initialization sequence error');
    }
    return this.llmManager;
  }

  /**
   * Get or create a context for a model
   * @param modelIdHash The model ID hash
   * @param modelPath The path to the model file
   * @param settings Optional LLM settings to use for initialization
   * @returns A promise that resolves to a LLaMA context
   */
  private async getContext(modelIdHash: string, modelPath: string, settings?: LLMSettings): Promise<any> {
    // Check if we already have a context for this model
    if (this.modelContexts.has(modelIdHash)) {
      console.log(`[AIAssistantModel] Using existing context for model ${modelIdHash}`);
      return this.modelContexts.get(modelIdHash);
    }

    // Create a new context
    console.log(`[AIAssistantModel] Creating new context for model ${modelIdHash}`);
    // Use the static import from the top of the file
    
    // Initialize with parameters from model settings if available
    const initParams = {
      model: modelPath,
      n_ctx: settings?.maxTokens || 4096,
      n_threads: settings?.threads || 6, 
      n_batch: settings?.batchSize || 1024,
      n_gpu_layers: settings?.nGpuLayers || 0
    };
    
    console.log(`[AIAssistantModel] Using model parameters: threads=${initParams.n_threads}, ctx=${initParams.n_ctx}, batch=${initParams.n_batch}`);
    
    const context = await llama.initLlama(initParams);
    
    // Validate context immediately
    if (!context) {
      throw new Error('Failed to create LLaMA context - null context returned');
    }
    
    if (typeof context.completion !== 'function') {
      throw new Error('Invalid LLaMA context - missing completion method');
    }
    
    // Store the context for this model
    this.modelContexts.set(modelIdHash, context);
    
    return context;
  }
  
  /**
   * Free all resources associated with a model context
   * @param modelIdHash The model ID hash
   */
  private async freeContext(modelIdHash: string): Promise<void> {
    const context = this.modelContexts.get(modelIdHash);
    if (!context) return;
    
    console.log(`[AIAssistantModel] Freeing context for model ${modelIdHash}`);
    
    try {
      if (typeof context.release === 'function') {
        await context.release();
        console.log(`[AIAssistantModel] Successfully released context for model ${modelIdHash}`);
      }
    } catch (e) {
      console.warn(`[AIAssistantModel] Error releasing context for model ${modelIdHash}: ${e}`);
    }
    
    // Remove from our maps regardless of whether release succeeded
    this.modelContexts.delete(modelIdHash);
  }
  
  /**
   * Clean up all contexts
   */
  private async cleanupAllContexts(): Promise<void> {
    console.log(`[AIAssistantModel] Cleaning up all model contexts`);
    
    const modelIds = Array.from(this.modelContexts.keys());
    for (const modelId of modelIds) {
      await this.freeContext(modelId);
    }
    
    this.modelContexts.clear();
    
    console.log(`[AIAssistantModel] All contexts cleaned up`);
  }

  /**
   * Generate a response from an AI model
   * @param modelIdHash The ID hash of the model to use
   * @param prompt The user prompt to respond to
   * @returns The generated response text
   */
  private async generateResponse(modelIdHash: string, prompt: string, topicId: string): Promise<string> {
    console.log(`[AIAssistantModel] Generating response using model ${modelIdHash}`);
    
    try {
      // Get model path if not already cached
      let modelPath = this.modelPaths.get(modelIdHash);
      if (!modelPath) {
        try {
          const llmManager = this.getLLMManager();
          modelPath = await llmManager.getModelPath(modelIdHash);
          
          // Cache the model path to avoid repeated lookups
          if (modelPath) {
            this.modelPaths.set(modelIdHash, modelPath);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Error retrieving model path:`, error);
          throw new Error(`Failed to retrieve model path: ${error instanceof Error ? error.message : String(error)}`);
        }
        
        if (!modelPath) {
          console.error(`[AIAssistantModel] Model path not found for model ${modelIdHash}`);
          throw new Error(`Model path not found for model ${modelIdHash}`);
        }
      } else {
        console.log(`[AIAssistantModel] Using cached model path for ${modelIdHash}`);
      }
      
      // Get LLMSettings for this model to use proper parameters
      let modelSettings;
      try {
        const llmManager = this.getLLMManager();
        const knownModel = llmManager.findKnownModel(modelIdHash);
        if (knownModel) {
          modelSettings = knownModel;
          console.log(`[AIAssistantModel] Found settings for model ${modelIdHash}`);
        } else {
          console.log(`[AIAssistantModel] No specific settings found for model ${modelIdHash}, using defaults`);
        }
      } catch (error) {
        console.warn(`[AIAssistantModel] Error retrieving model settings:`, error);
      }
      
      // If the context is in use, we need to free it first to avoid resource contention
      if (this.contextInUse.get(modelIdHash)) {
        console.log(`[AIAssistantModel] Context for model ${modelIdHash} is already in use, freeing it first`);
        await this.freeContext(modelIdHash);
      }
      
      // Mark context as in use
      this.contextInUse.set(modelIdHash, true);
      
      try {
        // Get or create a context for this model
        const context = await this.getContext(modelIdHash, modelPath, modelSettings);
        
        // Format the prompt
        const formattedPrompt = `User: ${prompt}\n\nAssistant:`;
        
        // Set generation parameters from settings if available
        const completionParams = {
          prompt: formattedPrompt,
          temperature: modelSettings?.temperature || 0.7,
          top_p: 0.9,
          n_predict: modelSettings?.maxTokens || 2048, 
          stop: ['\n\nUser:', '\n\nuser:'],
          verbose: true
        };
        
        console.log(`[AIAssistantModel] Starting generation with temp=${completionParams.temperature}, max_tokens=${completionParams.n_predict}`);
        
        // Track generation progress
        let lastProgressTime = Date.now();
        let responseInProgress = '';
        
        // Define a progress callback that logs every 2 seconds
        const progressCallback = (partialResponse: string) => {
          const now = Date.now();
          if (now - lastProgressTime > 2000) {
            lastProgressTime = now;
            responseInProgress = partialResponse;
            const responseLength = partialResponse?.length || 0;
            console.log(`[AIAssistantModel] Generation progress: ${responseLength} chars`);
          }
        };
        
        // Determine which API to use for generation - efficiently
        let result;
        
        // Only check for completionStream once to avoid property access overhead
        const hasStreamingAPI = context && 
                               'completionStream' in context && 
                               typeof (context as any).completionStream === 'function';
        
        // Use streaming API if available
        if (hasStreamingAPI) {
          console.log(`[AIAssistantModel] Using streaming completion API`);
          result = await (context as any).completionStream(completionParams, progressCallback);
        } else if (context && typeof context.completion === 'function') {
          console.log(`[AIAssistantModel] Using standard completion API (streaming not available)`);
          result = await context.completion(completionParams);
        } else {
          throw new Error('Invalid LLaMA context - missing completion methods');
        }
        
        // Ensure we have valid results
        if (!result) {
          console.error('[AIAssistantModel] No result returned from model');
          throw new Error('No result returned from model');
        }
        
        // Extract content based on result type - do this once efficiently
        const content = typeof result === 'string' ? result : result.content;
        
        if (!content || content.trim() === '') {
          console.warn('[AIAssistantModel] Model returned empty content');
          throw new Error('Model returned empty content');
        }
        
        console.log(`[AIAssistantModel] Successfully generated ${content.length} char response`);
        return content.trim();
      } catch (e) {
        // On any error, free the context to ensure clean state
        console.error(`[AIAssistantModel] Error during generation:`, e);
        await this.freeContext(modelIdHash);
        throw e; // Re-throw to be handled by outer catch
      } finally {
        // Mark context as no longer in use
        this.contextInUse.set(modelIdHash, false);
      }
    } catch (error) {
      // Handle any errors that occurred during generation
      console.error(`Error during AI generation: ${error}`);
      this.contextInUse.set(modelIdHash, false);
      throw error;
    }
  }

  /**
   * Ensures that the LeuteModel is available for operations
   * This helps diagnose and prevent "No leuteModel available" errors
   */
  private ensureLeuteModelAvailable(): boolean {
      if (!this.leuteModel) {
      console.error('[AIAssistantModel] LeuteModel not available');
      
      // Try to get it from AppModel if available
      if (this.appModel && this.appModel.leuteModel) {
        console.log('[AIAssistantModel] Retrieved LeuteModel from AppModel');
        this.leuteModel = this.appModel.leuteModel;
        return true;
      }
      
      // Try to get it from ModelService as a last resort
      try {
        const leuteModel = ModelService.getLeuteModel();
        if (leuteModel) {
          console.log('[AIAssistantModel] Retrieved LeuteModel from ModelService');
          this.leuteModel = leuteModel;
          return true;
        }
      } catch (error) {
        console.error('[AIAssistantModel] Failed to get LeuteModel from ModelService:', error);
      }
      
      console.error('[AIAssistantModel] Failed to retrieve LeuteModel from any source');
      return false;
    }
    
    return true;
  }
  
  /**
   * Creates contacts for imported models
   * @param models Array of LLM models
   */
  public async createContactsForModels(models: LLM[]): Promise<void> {
    console.log(`[AIAssistantModel] Creating contacts for ${models.length} models`);
    
    // Ensure LeuteModel is available before continuing
    if (!this.ensureLeuteModelAvailable()) {
      console.error('[AIAssistantModel] Cannot create contacts - LeuteModel not available');
      return;
    }
    
    // Process each model
    for (const model of models) {
      try {
        console.log(`[AIAssistantModel] Processing contact for model: ${model.name}`);
        
        // Get or create the Someone object
        const someone = await getOrCreateSomeoneForLLM(model.name, {
          leuteModel: this.leuteModel,
          llmManager: this.llmManager,
          appModel: this.appModel
        });
        
        if (!someone) {
          console.error(`[AIAssistantModel] Failed to get/create Someone for model ${model.name}`);
          continue;
        }
        
        console.log(`[AIAssistantModel] Successfully created/found Someone for ${model.name}: ${someone.idHash}`);
        
        // Verify the Someone is in contacts
        const someoneIdStr = (someone as any).idHash?.toString();
        const others = await this.leuteModel.others();
        console.log(`[AIAssistantModel] Found ${others.length} contacts in total`);
        
        const alreadyInContacts = others.some((contact: any) => {
          const contactIdStr = contact.idHash?.toString();
          return contactIdStr === someoneIdStr;
        });
        
        if (!alreadyInContacts) {
          console.log(`[AIAssistantModel] Adding Someone ${(someone as any).idHash} to contacts for ${model.name}`);
          await this.leuteModel.addSomeoneElse((someone as any).idHash);
          console.log(`[AIAssistantModel] Successfully added ${model.name} to contacts`);
        } else {
          console.log(`[AIAssistantModel] Someone ${(someone as any).idHash} for ${model.name} already in contacts`);
        }
      } catch (error) {
        console.error(`[AIAssistantModel] Error creating contact for model ${model.name}:`, error);
      }
    }
  }

  /**
   * Diagnoses and repairs missing contacts and topics for AI models
   * @returns Number of repairs made
   */
  public async diagnoseAndRepairContacts(): Promise<number> {
    try {
      console.log(`[AIAssistantModel] Diagnosing and repairing contacts and topics`);
      
      // Ensure LeuteModel is available
      if (!this.ensureLeuteModelAvailable()) {
        console.error(`[AIAssistantModel] Cannot diagnose contacts - LeuteModel not available`);
        return 0;
      }
      
      // Get LLM models
      const llmManager = this.getLLMManager();
      if (!llmManager) {
        console.error(`[AIAssistantModel] Cannot diagnose contacts - LLMManager not available`);
        return 0;
      }
      
      // Get models from LLMManager
      const models = await llmManager.listModels();
      if (!models || models.length === 0) {
        console.log(`[AIAssistantModel] No models found to diagnose`);
        return 0;
      }
      
      console.log(`[AIAssistantModel] Found ${models.length} models to diagnose`);
      
      // Create diagnostics report
      const report = {
        modelsFound: models.length,
        modelsWithPersonId: 0,
        modelsInContacts: 0,
        modelsWithTopics: 0,
        missingContacts: [] as string[],
        missingTopics: [] as string[],
        repairedContacts: 0,
        repairedTopics: 0
      };
      
      // Get all contacts
      const contacts = await this.leuteModel.others();
      console.log(`[AIAssistantModel] Found ${contacts.length} contacts`);
      
      // Check for models without contacts or topics
      for (const model of models) {
        // Skip models without name
        if (!model.name) continue;
        
        // Count models with personId
        if (model.personId) {
          report.modelsWithPersonId++;
        }
        
        // Get the topic ID for this model
        const topicId = `chat-with-${slugifyModelName(model.name)}`;
        
        // Check if topic exists
        const topicExists = await this.checkTopicExists(topicId);
        if (topicExists) {
          report.modelsWithTopics++;
        } else {
          report.missingTopics.push(model.name);
        }
        
        // Get Someone for this model
        const someone = await this.getOrCreateSomeoneForModel(model.name);
        if (!someone) {
          console.error(`[AIAssistantModel] Failed to get/create Someone for model ${model.name}`);
          continue;
        }
        
        // Check if Someone is in contacts
        const someoneIdStr = (someone as any).idHash?.toString();
        const isInContacts = contacts.some((contact: any) => {
          const contactIdStr = contact.idHash?.toString();
          return contactIdStr === someoneIdStr;
        });
        
        if (isInContacts) {
          report.modelsInContacts++;
        } else {
          report.missingContacts.push(model.name);
        }
        
        // Repair missing contact
        if (!isInContacts) {
          try {
            console.log(`[AIAssistantModel] Adding Someone ${(someone as any).idHash} to contacts for ${model.name}`);
            await this.leuteModel.addSomeoneElse((someone as any).idHash);
            report.repairedContacts++;
    } catch (error) {
            console.error(`[AIAssistantModel] Error adding Someone to contacts for ${model.name}:`, error);
          }
        }
        
        // Repair missing topic
        if (!topicExists) {
          try {
            console.log(`[AIAssistantModel] Creating topic for model ${model.name}`);
            await this.ensureTopicForModel(model);
            report.repairedTopics++;
    } catch (error) {
            console.error(`[AIAssistantModel] Error creating topic for ${model.name}:`, error);
          }
        }
      }
      
      // Log the report
      console.log(`[AIAssistantModel] Contact and topic diagnosis report:`, report);
      
      // Notify of changes
      if (report.repairedContacts > 0 || report.repairedTopics > 0) {
        this.emitAITopicsChanged();
      }
      
      return report.repairedContacts + report.repairedTopics;
    } catch (error) {
      console.error(`[AIAssistantModel] Error in diagnoseAndRepairContacts:`, error);
      return 0;
    }
  }

  /**
   * Force topic creation for all models that have contacts but no topics
   * This fixes scenarios where a model was imported and created a contact but no topic
   * @returns Promise resolving to the number of topics created
   */
  public async forceTopicCreationForAllModels(): Promise<number> {
    try {
      console.log(`[AIAssistantModel] Forcing topic creation for all models`);
      
      // Ensure LeuteModel is available
      if (!this.ensureLeuteModelAvailable()) {
        console.error(`[AIAssistantModel] Cannot force topic creation - LeuteModel not available`);
        return 0;
      }
      
      // Get LLM models
      const llmManager = this.getLLMManager();
      if (!llmManager) {
        console.error(`[AIAssistantModel] Cannot force topic creation - LLMManager not available`);
        return 0;
      }
      
      // Refresh available models first to ensure we have the latest
      await this.updateAvailableLLMModels();
      
      // Get models from LLMManager
      const models = await llmManager.listModels();
      if (!models || models.length === 0) {
        console.log(`[AIAssistantModel] No models found to create topics for`);
        return 0;
      }
      
      console.log(`[AIAssistantModel] Found ${models.length} models to check for topic creation`);
      
      // Track how many topics we create
      let topicsCreated = 0;
      
      // Check for models without topics
                    for (const model of models) {
        // Skip models without name
        if (!model.name) continue;
        
        // Get the expected topic ID for this model
        const cleanModelName = slugifyModelName(model.name);
        const topicId = `chat-with-${cleanModelName}`;
        
        // Check if topic exists
        const topicExists = await this.checkTopicExists(topicId);
        
        if (!topicExists) {
          console.log(`[AIAssistantModel] Topic ${topicId} for model ${model.name} doesn't exist, creating`);
          try {
            await this.ensureTopicForModel(model);
            console.log(`[AIAssistantModel] Successfully created topic for model ${model.name}`);
            topicsCreated++;
        } catch (error) {
            console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
          }
        } else {
          console.log(`[AIAssistantModel] Topic ${topicId} for model ${model.name} already exists`);
        }
      }
      
      // Notify of changes
      if (topicsCreated > 0) {
        this.emitAITopicsChanged();
      }
      
      console.log(`[AIAssistantModel] Created ${topicsCreated} topics for models`);
      return topicsCreated;
    } catch (error) {
      console.error(`[AIAssistantModel] Error in forceTopicCreationForAllModels:`, error);
      return 0;
    }
  }
}
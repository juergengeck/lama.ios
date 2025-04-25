/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import { SHA256IdHash, ensureIdHash, ensureHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain';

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

// Import StorageStreams type - the implementation will be dynamically imported
import type { StorageStreams } from '@refinio/one.core/lib/system/expo/storage-streams-impl';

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
// Remove direct Llama module import - rely only on LLMManager
import * as RNFS from 'react-native-fs';

// Log that we're using LLMManager instead of direct LlamaModule imports
console.log('[AIAssistantModel] Using LLMManager for all LLM operations');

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
  openTopicRoom?(topicId: string): Promise<any>;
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
  
  // Add missing modelMappings property
  private modelMappings = new Map<string, { idHash: string, model: LLM, personId: string }>();
  
  /**
   * Constructor for AIAssistantModel
   */
  constructor(
    instanceOwner: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Profile>
  ) {
    console.log('[AIAssistantModel] Constructor called');
    this.personId = instanceOwner;
    this.profileId = profileId;
    console.log(`[AIAssistantModel] Initialized with personId=${instanceOwner} and profileId=${profileId}`);
    
    // LeuteModel will be set later via this.appModel in setAppModel()
  }

  /**
   * Creates and initializes the LLMManager instance
   * This gives AIAssistantModel full ownership of the LLMManager lifecycle
   * @private
   */
  private async createLLMManager(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Creating LLMManager instance');
      
      // First ensure we have the required dependencies
      if (!this.channelManager) {
        throw new Error('[AIAssistantModel] Cannot create LLMManager: channelManager not available');
      }
      
      // Note: We don't need to verify LeuteModel here as it's already verified in init()
      // LeuteModel will be null only if init() didn't run or failed
      if (!this.leuteModel) {
        throw new Error('[AIAssistantModel] Cannot create LLMManager: leuteModel not available');
      }
      
      // Import the LLMManager class dynamically to avoid circular dependencies
      const { LLMManager } = await import('./ai/LLMManager');
      
      // Try to get a StorageStreams implementation
      let fs: any = null;
      
      // Import directly just to check available exports
      try {
        const storageModule = await import('@refinio/one.core/lib/system/expo/storage-streams-impl');
        console.log('[AIAssistantModel] Storage module exports:', Object.keys(storageModule));
        
        // Try to use the default export first
        if (storageModule.default) {
          fs = storageModule.default;
        }
      } catch (err) {
        console.error('[AIAssistantModel] Error importing storage module:', err);
      }
      
      // Create a minimal implementation if nothing else works
      if (!fs) {
        console.log('[AIAssistantModel] Creating minimal fs implementation');
        // Minimal implementation to satisfy interface requirements
        fs = {
          createReadStream: () => { throw new Error('Not implemented'); },
          createWriteStream: () => { throw new Error('Not implemented'); },
          readFile: async () => { throw new Error('Not implemented'); },
          writeFile: async () => { throw new Error('Not implemented'); },
          exists: async () => false,
          unlink: async () => {},
          mkdir: async () => {},
          readdir: async () => [],
          stat: async () => ({ size: 0, mtime: new Date() })
        };
      }
      
      console.log('[AIAssistantModel] Using fs implementation:', fs ? 'Valid instance' : 'Null');
      
      // Create the LLMManager instance with required dependencies
      this.llmManager = await LLMManager.getInstance({
        channelManager: this.channelManager,
        fs, // Pass the fs instance
        leuteModel: this.leuteModel
      });
      
      // Register ourselves with the LLMManager
      this.llmManager.setAIAssistantModel(this);
      
      console.log('[AIAssistantModel] LLMManager created and initialized successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error creating LLMManager:', error);
      throw error;
    }
  }

  /**
   * Sets the AppModel instance.
   * Called by AppModel before init to provide the current reference.
   */
  setAppModel(appModel: ExtendedAppModel) {
      console.log('[AIAssistantModel] Setting AppModel reference');
      this.appModel = appModel;
      
      // Now we need to set leuteModel from appModel since we don't get it in constructor
      if (appModel.leuteModel) {
        console.log('[AIAssistantModel] Setting leuteModel from appModel');
        this.leuteModel = appModel.leuteModel;
      } else {
        console.warn('[AIAssistantModel] AppModel does not have leuteModel property');
      }
  }

  /**
   * Initialize the AIAssistantModel
   * This method properly sets up the model and its dependencies
   * @private
   */
  private async _init(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Initializing...');
      
      // Initialize LLM manager first - it's critical for model access
      if (this.llmManager) {
        console.log('[AIAssistantModel] Initializing LLM manager');
        
        // Preload the Llama module but don't wait for it
        this.llmManager.preloadModule().catch((error: Error) => {
          console.error('[AIAssistantModel] Error preloading Llama module:', error);
        });
        
        console.log('[AIAssistantModel] LLM manager initialized');
      } else {
        console.warn('[AIAssistantModel] No LLM manager available');
      }
      
      // Set up event listeners for model changes and other events
      this.setupEventListeners();
      
      // Initialize AI topics - do this after setting up event listeners
      await this.initializeAITopics();
      
      // Refresh models - this will populate the initial model list
      await this.refreshModels();
      
      // Start preloading models in the background
      console.log('[AIAssistantModel] Starting model preloading after initialization');
      // Use fire-and-forget pattern to avoid blocking initialization
      this.preloadModels().catch((error: Error) => {
        console.error('[AIAssistantModel] Error in background model preloading:', error);
      });
      
      console.log('[AIAssistantModel] Initialization complete');
    } catch (error) {
      console.error('[AIAssistantModel] Error during initialization:', error);
      throw error;
    }
  }

  /**
   * Set up event listeners for model changes and other events
   */
  private setupEventListeners(): void {
    try {
      console.log('[AIAssistantModel] Setting up event listeners...');
      
      if (this.llmManager) {
        // Set up model import listener
        console.log('[AIAssistantModel] Setting up model import listener');
        
        // Listen for model imported event
        this.llmManager.onModelImported.listen((model: LLM, idHash: string) => {
          console.log(`[AIAssistantModel] Model imported: ${model.name}`);
          // Update model mappings
          this.modelMappings.set(model.name, { 
            idHash, 
            model,
            personId: model.personId || '' 
          });
          // Create a topic for the new model
          this.createTopicForModel(model).catch((error: Error) => {
            console.error(`[AIAssistantModel] Error creating AI topic for imported model ${model.name}:`, error);
          });
        });
        
        // Listen for model updated event
        this.llmManager.onModelUpdated.listen((model: LLM) => {
          console.log(`[AIAssistantModel] Model updated: ${model.name}`);
          this.refreshModels().catch((error: Error) => {
            console.error('[AIAssistantModel] Error refreshing models after update:', error);
          });
        });
        
        // Listen for model removed event 
        this.llmManager.onModelRemoved.listen((modelId: string) => {
          console.log(`[AIAssistantModel] Model removed: ${modelId}`);
          this.refreshModels().catch((error: Error) => {
            console.error('[AIAssistantModel] Error refreshing models after removal:', error);
          });
        });
      } else {
        console.warn('[AIAssistantModel] Cannot set up LLM event listeners - LLMManager not available');
      }
      
      console.log('[AIAssistantModel] Event listeners set up successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error setting up event listeners:', error);
    }
  }

  /**
   * Initialize AI topics by creating contacts and topics for available LLMs.
   * Uses this.appModel internally.
   */
  private async initializeAITopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics');
    
    try {
      // Get models from updateAvailableLLMModels instead of calling listModels directly
      const models = await this.updateAvailableLLMModels();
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
          let modelId = (model as any).idHash;
          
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
              $type$: 'LLM' as 'LLM',
              name: model.name,
              displayName: model.name,
              filename: model.name,
              creator: '', // Provide a string instead of Promise
              created: Date.now(),
              modified: Date.now(),
              createdAt: new Date().toISOString(),
              lastUsed: new Date().toISOString(),
              active: true,
              deleted: false,
              idHash: modelId // Include the idHash in the object
            } as LLM;
            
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
            
            // After creating topic, ensure we send an initial message and wait for storage event
            const topicExists = await this.checkTopicExists(topicId);
            if (topicExists) {
              console.log(`[AIAssistantModel] Topic ${topicId} created, sending initial message to complete initialization`);
              
              // Send initial system message and wait for storage event
              await this.sendInitialSystemMessage(topicId);
            }
            
            console.log(`[AIAssistantModel] Successfully created and initialized topic ${topicId}`);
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
   * Delegate model preloading to LLMManager
   * AIAssistantModel is not concerned with model loading details
   */
  public async preloadModels(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Delegating model preloading to LLMManager');
      
      if (!this.llmManager) {
        console.error('[AIAssistantModel] Cannot preload models - LLMManager not available');
        return;
      }
      
      // Simply delegate to LLMManager to prepare all models
      await this.llmManager.prepareAllModels();
      
      console.log('[AIAssistantModel] Model preloading delegation complete');
    } catch (error) {
      console.error('[AIAssistantModel] Error delegating model preloading:', error);
    }
  }

  /**
   * Updates available LLM models list for use throughout the component
   * @returns Promise<LLM[]> The list of models for reuse
   */
  private async updateAvailableLLMModels(): Promise<LLM[]> {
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
      
      // Return the models for reuse
      return models;
    } catch (error) {
      console.error('[AIAssistantModel] Error updating available LLM models:', error);
      return [];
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
      
      // Update available LLM models and reuse the result instead of calling listModels again
      const models = await this.updateAvailableLLMModels();
      
      console.log(`[AIAssistantModel] Processing ${models.length} models to refresh`);
      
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
      
      // Start preloading models in the background
      console.log('[AIAssistantModel] Starting model preloading after refresh');
      this.preloadModels().catch(err => {
        console.error('[AIAssistantModel] Error in background model preloading:', err);
      });
      
      // Notify listeners that topics may have changed
      if (this.onAITopicsChanged) {
        this.onAITopicsChanged.emit();
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error during model refresh:', error);
    }
  }
  
  /**
   * Get or create a Someone object for a model
   * @param modelNameOrObject The name of the model or model object
   * @returns Promise resolving to Someone object or undefined
   */
  private async getOrCreateSomeoneForModel(modelNameOrObject: string | LLM): Promise<Someone | undefined> {
    try {
      // Extract model name from either string or object
      const modelName = typeof modelNameOrObject === 'string' ? 
        modelNameOrObject : modelNameOrObject.name;
      
      console.log(`[AIAssistantModel] Getting or creating Someone for model ${modelName}`);
      
      // Check if model exists in LLMManager
      const model = await this.llmManager.getModelByName(modelName);
      if (!model) {
        console.log(`[AIAssistantModel] Model ${modelName} not found in LLMManager yet`);
        return undefined;
      }
      
      // Use utility function from contactUtils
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
      console.error(`[AIAssistantModel] Error getting/creating Someone for model:`, error);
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
      // First check our cached availableLLMModels - much faster than querying all models again
      const cachedModel = this.availableLLMModels.find(m => m.id === modelId);
      if (cachedModel) {
        return cachedModel.name;
      }
      
      // As a fallback, query the models directly
      const llmManager = this.getLLMManager();
      const model = await llmManager.getModelById(modelId);
      
      if (model) {
        return model.name;
      }
      
      console.warn(`[AIAssistantModel] Model with ID ${modelId} not found in cache or direct lookup`);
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
      
      // Wait for storage event to complete before returning
      if (this.channelManager && this.channelManager.onUpdated) {
        console.log(`[AIAssistantModel] Waiting for storage event completion for topic ${topicId}`);
        await new Promise<void>((resolve) => {
          const unsubscribe = this.channelManager.onUpdated.listen(() => {
            unsubscribe(); // Direct function call as shown in topic.md
            console.log(`[AIAssistantModel] Storage event received for topic ${topicId}`);
            resolve();
          });
        });
      }
      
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
      
      // Create message object - fixed to match the expected ChatMessage structure
      // Removing invalid properties "id" and "timestamp" that aren't in the recipe
      const message = {
        $type$: 'ChatMessage',
        text,
        sender: this.personId
        // No id or timestamp - these aren't part of the ChatMessage recipe
      };
      
      // IMPORTANT: In the ONE system, the channel ID for a topic is the same as the topic ID itself
      // This is the key insight from the contactUtils.ts createTopic function
      // The channel hash (topic.channel) is different from the channel ID we need to post to
      console.log(`[AIAssistantModel] Posting message directly to channel with ID ${topicId} (not using hash value)`);
      await this.channelManager.postToChannel(topicId, message);
      console.log(`[AIAssistantModel] Successfully posted message to channel for topic ${topicId}`);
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
          // Set loading state
          this.setTopicLoadingState(topicId, true);
          
          // Get the model object
          const model = await this.llmManager.getModelById(modelId);
          if (!model) {
            console.error(`[AIAssistantModel] Cannot find model with ID ${modelId}`);
            continue;
          }
          
          // Get or create someone for the model
          const someone = await this.getOrCreateSomeoneForModel(model.name);
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            continue;
          }
          
          // Use our improved createTopic method
          const result = await this.createTopic(topicId, model.name, someone);
          
          if (result) {
            console.log(`[AIAssistantModel] Successfully created topic ${topicId} for model ${model.name}`);
            // Store display name for future reference
            this.topicDisplayNames[topicId] = this.generateTopicDisplayName(model.name);
            
            // Send initial system message
            await this.sendInitialSystemMessage(topicId);
            
            // Mark this topic as created
            createdTopicIds.push(topicId);
          } else {
            console.error(`[AIAssistantModel] Failed to create topic ${topicId} for model ${model.name}`);
          }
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
          topic = await this.createTopic(
            expectedTopicId,
            model.name,
            someone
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
   * @throws Error if message processing fails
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

    // Enhanced logging of message details
    console.log(`[AIAssistantModel] Message details - topicId: ${topicId}, text: "${messageText.substring(0, 50)}${messageText.length > 50 ? '...' : ''}", sender: ${messageSender}, messageId: ${messageId}`);
    
    // Skip processing messages from the AI itself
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
      
    // Process the queue if not already processing - let errors propagate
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
        
        // Set topic loading state
        this.setTopicLoadingState(topicId, true);
        
        try {
          // Get model for this topic
          const modelId = this.topicModelMap.get(topicId);
          if (!modelId) {
            throw new Error(`No model mapped for topic ${topicId}`);
          }
          
          // Generate response using the model - let errors propagate
          const response = await this.generateResponse(modelId, text, topicId);
          
          // Send the response back to the topic
          await this.sendResponseToTopic(topicId, response);
          
          // Remove the processed message from the queue
          queueInfo.queue.shift();
        } finally {
          // Always clear loading state when done
          this.setTopicLoadingState(topicId, false);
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
   * Get the LLMManager instance managed by this AIAssistantModel
   * @returns The LLMManager instance
   */
  public getLLMManager(): LLMManager {
    if (!this.llmManager) {
      throw new Error('[AIAssistantModel] LLMManager not available - call init() first');
    }
    return this.llmManager;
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
   * Diagnose and repair contacts for AI models
   * This method is called by AppModel during initialization
   * @returns The number of contacts repaired
   */
  public async diagnoseAndRepairContacts(): Promise<number> {
    console.log('[AIAssistantModel] Running diagnose and repair for AI contacts');
      
    if (!this.isInitialized) {
      console.warn('[AIAssistantModel] Cannot repair contacts - not initialized');
        return 0;
      }
      
    try {
      // Get all models
      const models = await this.llmManager.listModels();
      console.log(`[AIAssistantModel] Found ${models.length} models to check contacts for`);
      
      let repairedCount = 0;
      
      // Process each model to ensure a contact exists
      for (const model of models) {
        try {
          // First ensure the model has a personId
          await this.llmManager.ensureModelPersonId(model);
        
          // Then ensure a someone exists for the model
        const someone = await this.getOrCreateSomeoneForModel(model.name);
          if (someone) {
            repairedCount++;
          }
    } catch (error) {
          console.error(`[AIAssistantModel] Error repairing contact for model ${model.name}:`, error);
          }
        }
        
      console.log(`[AIAssistantModel] Contact repair complete: ${repairedCount} contacts repaired`);
      return repairedCount;
    } catch (error) {
      console.error('[AIAssistantModel] Error in diagnoseAndRepairContacts:', error);
      return 0;
    }
  }

  /**
   * Force creation of topics for all AI models
   * This method is called by AppModel during initialization
   * @returns The number of topics created
   */
  public async forceTopicCreationForAllModels(): Promise<number> {
    console.log('[AIAssistantModel] Forcing topic creation for all models');
      
    if (!this.isInitialized) {
      console.warn('[AIAssistantModel] Cannot create topics - not initialized');
        return 0;
      }
      
    try {
      // Ensure all models are loaded
      await this.refreshModels();
      
      // Create topics for all mapped models
      const createdTopicIds = await this.createTopicsForMappedModels();
      console.log(`[AIAssistantModel] Created ${createdTopicIds.length} topics for models`);
      
      return createdTopicIds.length;
    } catch (error) {
      console.error('[AIAssistantModel] Error in forceTopicCreationForAllModels:', error);
      return 0;
    }
  }

  /**
   * Generate a response using the specified model
   * 
   * @param modelId The ID of the model to use
   * @param text The text to generate a response for
   * @param topicId The ID of the topic
   * @returns The generated response
   * @throws Error if model unavailable, loading fails, or generation fails
   */
  private async generateResponse(modelId: string, text: string, topicId: string): Promise<string> {
    console.log(`[AIAssistantModel] Generating response with model: ${modelId} for topic: ${topicId}`);
    
    // Check if LLMManager is available
    if (!this.llmManager) {
      console.error("[AIAssistantModel] LLMManager not available for response generation");
      throw new Error("LLMManager not available");
    }
    
    // Remove validation and always use text as is
    console.log(`[AIAssistantModel] Using prompt without validation: length=${text ? text.length : 0}`);
    
    // Set loading state immediately
    this.setTopicLoadingState(topicId, true);
    
    try {
      // Load model - this will throw if loading fails
      console.log(`[AIAssistantModel] Loading model ${modelId}`);
      const modelContext = await this.llmManager.loadModel(modelId);
      
      if (!modelContext) {
        throw new Error(`Failed to get context for model: ${modelId}`);
      }
      
      // Mark model as in use
      this.llmManager.setContextInUse(modelId, true);
      
      try {
        // Generate response with the model, using validated prompt
        console.log(`[AIAssistantModel] Generating response with model ${modelId}`);
        
        // Pass explicit options for better control
        const completionOptions = {
          maxTokens: 500,
          temperature: 0.7,
          topP: 0.9,
          stopTokens: ["\n\n"]
        };
        
        const response = await this.llmManager.completeWithModel(modelId, text, completionOptions);
        
        // Validate response - throw instead of fallback
        if (!response || response.trim() === "") {
          throw new Error(`Empty response from model: ${modelId}`);
        }
        
        console.log(`[AIAssistantModel] Response generated successfully: ${response.substring(0, 50)}...`);
        return response;
      } finally {
        // Always mark context as no longer in use
        this.llmManager.setContextInUse(modelId, false);
      }
    } catch (error) {
      // Log error and propagate it
      console.error(`[AIAssistantModel] Error generating response:`, error);
      
      // Propagate the exact error without transforming it
      throw error;
    } finally {
      // Always clear loading state
      this.setTopicLoadingState(topicId, false);
    }
  }

  /**
   * Initialize the AI Assistant model
   * This is a public method called by AppModel
   * 
   * @returns {Promise<void>} A promise that resolves when initialization is complete
   * @throws {Error} If initialization fails
   */
  public async init(): Promise<void> {
    console.log('[AIAssistantModel] Initializing');
    
    if (this.isInitialized) {
      console.warn('[AIAssistantModel] Already initialized.');
      return;
    }
    
    // Ensure dependencies are set - fail fast with clear errors
    if (!this.appModel) {
      throw new Error('[AIAssistantModel] Initialization failed: appModel not set via setAppModel()');
    }
    
    // Explicitly verify that LeuteModel is ready and available first
    if (!this.leuteModel) {
      throw new Error('[AIAssistantModel] Initialization failed: leuteModel is unavailable');
    }
    
    // Verify LeuteModel is fully initialized by checking for critical functionality
    try {
      const me = await this.leuteModel.me();
      if (!me) {
        throw new Error('[AIAssistantModel] LeuteModel.me() returned null or undefined');
      }
      
      const mainIdentity = await this.leuteModel.myMainIdentity();
      if (!mainIdentity) {
        throw new Error('[AIAssistantModel] LeuteModel.myMainIdentity() returned null or undefined');
      }
      
      console.log(`[AIAssistantModel] LeuteModel verified with identity: ${mainIdentity}`);
    } catch (error) {
      console.error('[AIAssistantModel] LeuteModel verification failed:', error);
      throw new Error(`[AIAssistantModel] LeuteModel not fully initialized: ${error instanceof Error ? error.message : String(error)}`);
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
    
    // Create our own LLMManager instead of expecting it to be passed in
    await this.createLLMManager();
    if (!this.llmManager) {
      throw new Error('[AIAssistantModel] Initialization failed: could not create LLMManager');
    }
    
    // Call the private initialization method
    await this._init();
    
    // Mark as initialized
    this.isInitialized = true;
    
    console.log('[AIAssistantModel] Initialization complete');
  }

  /**
   * Create a topic for a specific AI model
   * @param model The LLM model to create a topic for
   */
  private async createTopicForModel(model: LLM): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Creating AI topic for model: ${model.name}`);
      
      // Get model person ID
      const personId = model.personId;
      if (!personId) {
        console.error(`[AIAssistantModel] Cannot create topic for model ${model.name} - no personId`);
        return;
      }
      
      // Create deterministic topic ID based on model name
      const topicId = this.getTopicIdForModel(model.name);
      
      // Create or get Someone for the model
      const someone = await this.getOrCreateSomeoneForModel(model.name);
      if (!someone) {
        console.error(`[AIAssistantModel] Could not get or create Someone for model ${model.name}`);
        return;
      }
      
      // Create topic with model as participant
      await this.createTopic(topicId, model.name, someone);
      
      console.log(`[AIAssistantModel] Successfully created topic for model ${model.name}`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
      throw error;
    }
  }

  /**
   * Get a deterministic topic ID for a model name
   * @param modelName The name of the model
   * @returns A topic ID based on the model name
   */
  private getTopicIdForModel(modelName: string): string {
    // Generate a clean slug from the model name
    const cleanName = slugifyModelName(modelName);
    return `chat-with-${cleanName}`;
  }

  /**
   * Create a topic for an AI model
   * @param topicId The ID for the topic
   * @param modelName The name of the model for display
   * @param someone The Someone object representing the AI
   * @returns Promise resolving to the created topic
   */
  private async createTopic(topicId: string, modelName: string, someone: Someone): Promise<any> {
    try {
      console.log(`[AIAssistantModel] Creating topic ${topicId} for ${modelName}`);
      
      // Check if topic already exists
      const existingTopic = await this.topicModel.topics.queryById(topicId);
      if (existingTopic) {
        console.log(`[AIAssistantModel] Topic ${topicId} already exists`);
        
        // Check if we can access the channel
        try {
          const channelId = existingTopic.id;
          console.log(`[AIAssistantModel] Checking channel accessibility for ${channelId}`);
          
          // Try to get objects from the channel to verify accessibility
          const existingObjects = await this.channelManager.getObjects({ channelId });
          console.log(`[AIAssistantModel] Channel ${channelId} has ${existingObjects.length} objects`);
          
          // If the channel is empty, add an initial system message and wait for storage event
          if (existingObjects.length === 0) {
            console.log(`[AIAssistantModel] Channel ${channelId} is empty, adding initial system message`);
            const initialMessage = {
              $type$: 'ChatMessage',
              text: `[SYSTEM] Welcome to your conversation with ${modelName}.`,
              sender: (someone as any).idHash,
              attachments: []
            };
            
            await this.channelManager.postToChannel(
              channelId,
              initialMessage,
              undefined, // channelOwner
              undefined, // metadata
              (someone as any).idHash // author
            );
            
            // Wait for storage event to complete
            await this.waitForStorageEvent();
            console.log(`[AIAssistantModel] Added initial system message to channel ${channelId} and storage event completed`);
          }
          
          return existingTopic;
        } catch (error) {
          // If we can't access the channel, try to recreate it
          console.log(`[AIAssistantModel] Channel ${topicId} not accessible, recreating`);
          try {
            const channelInfoHash = await this.channelManager.createChannel(topicId);
            console.log(`[AIAssistantModel] Recreated channel ${topicId}, info hash: ${channelInfoHash}`);
            
            // Add an initial system message to the recreated channel
            const initialMessage = {
              $type$: 'ChatMessage',
              text: `[SYSTEM] Welcome to your conversation with ${modelName}.`,
              sender: (someone as any).idHash,
              attachments: []
            };
            
            await this.channelManager.postToChannel(
              topicId,
              initialMessage,
              undefined, // channelOwner
              undefined, // metadata
              (someone as any).idHash // author
            );
            
            // Wait for storage event to complete
            await this.waitForStorageEvent();
            console.log(`[AIAssistantModel] Added initial system message to recreated channel ${topicId} and storage event completed`);
            
            return existingTopic;
          } catch (recreateError) {
            console.error(`[AIAssistantModel] Failed to recreate channel ${topicId}:`, recreateError);
            throw recreateError;
          }
        }
      }
      
      // Generate display name
      const displayName = this.generateTopicDisplayName(modelName);
      
      // Ensure we have required models
      if (!this.topicModel) {
        throw new Error('TopicModel not available');
      }
      
      if (!this.channelManager) {
        throw new Error('ChannelManager not available');
      }
      
      // Create channel explicitly before topic creation
      console.log(`[AIAssistantModel] Creating channel with ID ${topicId}`);
      let channelInfoHash;
      try {
        // Step 1: Create the channel first
        channelInfoHash = await this.channelManager.createChannel(
          topicId,
          (someone as any).idHash // Use someone's ID as the channel owner
        );
        console.log(`[AIAssistantModel] Created channel for topic ${topicId}, info hash: ${channelInfoHash}`);
        
        // Wait for channel creation storage event
        await this.waitForStorageEvent();
        
        // Step 2: Create the topic object after channel creation is confirmed
        console.log(`[AIAssistantModel] Creating group topic with name ${displayName} and ID ${topicId}`);
        await this.topicModel.createGroupTopic(displayName, topicId, (someone as any).idHash);
        
        // Wait for topic creation storage event
        await this.waitForStorageEvent();
        
        // Step 3: Add an initial system message to ensure the channel is fully initialized
        const initialMessage = {
          $type$: 'ChatMessage',
          text: `[SYSTEM] Welcome to your conversation with ${modelName}.`,
          sender: (someone as any).idHash,
          attachments: []
        };
        
        await this.channelManager.postToChannel(
          topicId, 
          initialMessage,
          (someone as any).idHash, // channelOwner - explicitly provide the owner ID
          undefined, // metadata
          (someone as any).idHash // author
        );
        
        // Wait for message storage event
        await this.waitForStorageEvent();
        console.log(`[AIAssistantModel] Added initial system message to new channel ${topicId} and storage event completed`);
        
        // Step 4: Verify the channel has objects
        const objects = await this.channelManager.getObjects({ channelId: topicId });
        console.log(`[AIAssistantModel] Verified channel ${topicId} has ${objects.length} objects after initialization`);
        
        if (objects.length === 0) {
          console.warn(`[AIAssistantModel] Channel ${topicId} still has no objects after initialization, attempting one more message`);
          // Try one more time with a different message
          const secondMessage = {
            $type$: 'ChatMessage',
            text: `You can start chatting with ${modelName} now.`,
            sender: (someone as any).idHash,
            attachments: []
          };
          
          await this.channelManager.postToChannel(
            topicId, 
            secondMessage,
            (someone as any).idHash, // channelOwner
            undefined, // metadata
            (someone as any).idHash // author
          );
          
          // Wait for message storage event
          await this.waitForStorageEvent();
        }
        
      } catch (error) {
        console.error(`[AIAssistantModel] Error creating topic ${topicId}:`, error);
        throw error;
      }
      
      // Return the topic
      return await this.topicModel.topics.queryById(topicId);
    } catch (error) {
      console.error(`[AIAssistantModel] Error in createTopic for ${topicId}:`, error);
      throw error;
    }
  }

  /**
   * Waits for a storage event from the channel manager to complete
   * This ensures that channel initialization is complete before proceeding
   */
  private async waitForStorageEvent(): Promise<void> {
    return new Promise<void>((resolve) => {
      // Create a one-time event listener for storage events
      const unsubscribe = this.channelManager.onUpdated.listen(() => {
        // Cleanup listener after first storage event
        unsubscribe();
        resolve();
      });
      
      // Set a safety timeout to resolve in case no event arrives
      // This should never happen in normal operation, but prevents hanging
      setTimeout(() => {
        console.warn('[AIAssistantModel] Storage event wait timed out');
        unsubscribe();
        resolve();
      }, 5000);
    });
  }
}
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
import { getDefaultKeys, hasDefaultKeys } from '@refinio/one.core/lib/keychain/keychain';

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
import type { LLM } from '../../@OneObjectInterfaces';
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
import { hasSystemCertificate, hasUserCertificate, MessageCertificateTypes, createSystemMessage, createAIMessage } from '../utils/messageUtils';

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
  
  // Private property to store system topic messages for access by all LLMs
  private systemTopicMessages: Map<string, Array<{text: string, sender: string, timestamp: number}>> = new Map();
  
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
            this.setTopicLoadingState(topicId, false);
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
            
            // First check if topic already exists - avoid recreating unnecessarily
            const topicExists = await this.checkTopicExists(topicId);
            
            if (topicExists) {
              console.log(`[AIAssistantModel] Topic ${topicId} already exists for model ${model.name}, skipping creation`);
            } else {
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
            
              console.log(`[AIAssistantModel] Successfully created topic ${topicId} for model ${model.name}`);
              
              // Only send initial message for newly created topics
              console.log(`[AIAssistantModel] Sending initial message for new topic ${topicId}`);
              await this.sendInitialSystemMessage(topicId, true);
            }
            
            console.log(`[AIAssistantModel] Successfully initialized topic ${topicId}`);
          } catch (error) {
            console.error(`[AIAssistantModel] Failed to create/verify topic ${topicId}:`, error);
          } finally {
            // Clear loading state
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
      
      // Use the utility function from contactUtils which properly handles all creation
      const someone = await getOrCreateSomeoneForLLM(modelName, {
        leuteModel: this.leuteModel,
        llmManager: this.llmManager
      });
      
      // Log successful creation - don't try to access or validate properties
      // Let the caller handle the actual structure according to the Someone recipe
      console.log(`[AIAssistantModel] Successfully got/created Someone for model ${modelName}`);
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
        throw new Error(`[AIAssistantModel] Topic ${topicId} not found, cannot send response`);
      }
      
      // Get the model ID for this topic
      const modelId = this.topicModelMap.get(topicId);
      if (!modelId) {
        throw new Error(`[AIAssistantModel] No model mapped for topic ${topicId}`);
      }
      
      // Find the model's personId in availableLLMModels
      const modelInfo = this.availableLLMModels.find(m => m.id === modelId);
      if (!modelInfo || !modelInfo.personId) {
        throw new Error(`[AIAssistantModel] Could not find personId for model ${modelId}`);
      }
      
      // Log the difference for debugging
      console.log(`[AIAssistantModel] Using model's personId=${modelInfo.personId} instead of user's personId=${this.personId}`);
      
      // Trim any excessive whitespace and fix common formatting issues
      let cleanedText = text.trim();
      
      // Limit response length if needed (prevent massive responses)
      const MAX_RESPONSE_LENGTH = 10000;
      if (cleanedText.length > MAX_RESPONSE_LENGTH) {
        console.log(`[AIAssistantModel] Truncating long response from ${cleanedText.length} to ${MAX_RESPONSE_LENGTH} chars`);
        cleanedText = cleanedText.substring(0, MAX_RESPONSE_LENGTH) + 
          "\n\n[Response truncated due to length]";
      }
      
      // Use the new certificate-based method instead
      const { createAIMessageWithCertificate } = await import('../utils/messageUtils');
      const message = await createAIMessageWithCertificate(cleanedText, modelInfo.personId);
      
      // Ensure the model's personId is a valid SHA256IdHash<Person>
      const modelPersonId = ensureIdHash<Person>(modelInfo.personId as any);
      
      // Convert this.personId to a valid SHA256IdHash<Person> if it exists
      const channelOwner = this.personId ? ensureIdHash<Person>(this.personId as any) : undefined;
      
      // Post it to the topic's channel
      const result = await this.channelManager.postToChannel(
        topicId,
        message,
        channelOwner, // Use the user's personId as channel owner
        undefined,  // No metadata
        modelPersonId // Use the model's person ID as the author
      );
      
      console.log(`[AIAssistantModel] Response posted successfully to topic ${topicId}`);
      return result;
    } catch (error) {
      console.error(`[AIAssistantModel] Error sending response to topic ${topicId}:`, error);
      throw error;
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
          
          // Get or create someone for the model - trust the utility to create valid objects
          const someone = await getOrCreateSomeoneForLLM(model.name, {
            leuteModel: this.leuteModel,
            llmManager: this.llmManager
          });
          
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            continue;
          }
          
          // Use our improved createTopic method with the returned Someone object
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
          
          // Use the proper utility function to get Someone for the LLM
          const someone = await getOrCreateSomeoneForLLM(model.name, {
            leuteModel: this.leuteModel,
            llmManager: this.llmManager
          });
          
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            return expectedTopicId;
          }
          
          // Create a topic for the model with the someone object as returned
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
   * Checks if a message is from an AI by examining both sender and certificate
   * @param message The message to check
   * @returns True if the message is from an AI assistant, false otherwise
   */
  public isAIMessage(message: any): boolean {
    // First check if there's an AI certificate in the attachments
    if (message && message.attachments) {
      try {
        const { hasAICertificate } = require('../utils/messageUtils');
        if (hasAICertificate(message.attachments)) {
          return true;
        }
      } catch (error) {
        console.error('[AIAssistantModel] Error checking for AI certificate:', error);
      }
    }
    
    // Then check if the sender is an AI contact
    if (message && message.sender) {
      return this.isAIContact(message.sender);
    }
    
    return false;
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
    // Enhanced logging for debugging
    console.log(`[AIAssistantModel] Received message in topic ${topicId}`);
    console.log(`[AIAssistantModel] Message type: ${typeof message}`);
    console.log(`[AIAssistantModel] Message structure:`, JSON.stringify(message, (key, value) => {
      // Truncate long strings and hide circular references
      if (typeof value === 'string' && value.length > 100) {
        return value.substring(0, 100) + '...';
      }
      return value;
    }, 2).substring(0, 500));
    
    // Extract message text and sender info
    let messageText = '';
    let messageSender = 'unknown';
    let messageId = '';
    
    if (typeof message === 'string') {
      messageText = message;
      // Generate a deterministic ID for string messages
      messageId = calculateHashOfObj({ text: message, timestamp: Date.now() }).toString();
    } else if (typeof message === 'object') {
      // Log the full object structure to help debug format issues
      console.log(`[AIAssistantModel] Message object keys:`, message ? Object.keys(message) : 'null');
      
      if (message?.messageRef) {
        console.log(`[AIAssistantModel] MessageRef keys:`, message.messageRef ? Object.keys(message.messageRef) : 'null');
      }
      
      // Extract message text
      if (message?.messageRef?.text) {
        messageText = message.messageRef.text;
        if (message.messageRef.sender) {
          messageSender = message.messageRef.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      } else if (message?.text) {
        messageText = message.text;
        if (message.sender) {
          messageSender = message.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      } else {
        // If we can't find text in the expected places, try to extract it from anywhere in the object
        const extractText = (obj: any, depth = 0): string | null => {
          if (depth > 3) return null; // Prevent infinite recursion
          if (!obj || typeof obj !== 'object') return null;
          
          if (obj.text && typeof obj.text === 'string') {
            return obj.text;
          }
          
          for (const key in obj) {
            if (key === 'text' && typeof obj[key] === 'string') {
              return obj[key];
            } else if (typeof obj[key] === 'object') {
              const foundText = extractText(obj[key], depth + 1);
              if (foundText) return foundText;
            }
          }
          
          return null;
        };
        
        const extractedText = extractText(message);
        if (extractedText) {
          console.log(`[AIAssistantModel] Found text in unexpected location:`, extractedText.substring(0, 50) + (extractedText.length > 50 ? '...' : ''));
          messageText = extractedText;
        } else {
          console.error(`[AIAssistantModel] Could not extract text from message:`, message);
        }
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
          // Special handling for system topics (EveryoneTopic, GlueTopic)
          if (topicId === 'EveryoneTopic' || topicId === 'GlueTopic' || topicId === 'GlueOneTopic') {
            console.log(`[AIAssistantModel] Processing message in system topic ${topicId} (monitoring only)`);
            // Just store the message - no need to generate a response
            // Remove it from queue now that we've processed it
            queueInfo.queue.shift();
            continue;
          }

          // Special handling for system topics (EveryoneTopic, GlueTopic)
          if (this.isSystemTopic(topicId)) {
            console.log(`[AIAssistantModel] Processing message in system topic ${topicId} (monitoring only)`);
            // Store the message for access by other LLMs
            this.storeSystemTopicMessage(topicId, text, message.sender || 'unknown');
            // Remove it from queue now that we've processed it
            queueInfo.queue.shift();
            continue;
          }
          
          // Regular AI topic processing for non-system topics
          const modelId = this.topicModelMap.get(topicId);
          if (!modelId) {
            console.warn(`[AIAssistantModel] No model mapped for topic ${topicId}, skipping response generation`);
            // Remove from queue and continue
            queueInfo.queue.shift();
            continue;
          }
          
          // Generate response using the model
          const response = await this.generateResponse(modelId, text, topicId);
          
          // Send the response back to the topic
          await this.sendResponseToTopic(topicId, response);
          
          // Remove the processed message from the queue
          queueInfo.queue.shift();
        } catch (error) {
          console.error(`[AIAssistantModel] Error processing message for topic ${topicId}:`, error);
          // Remove the failing message from the queue to prevent getting stuck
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
        
        // Use the createAIContact method which follows proper ONE framework patterns
        const someone = await this.createAIContact(model.name);
        
        if (!someone) {
          console.error(`[AIAssistantModel] Failed to create/find Someone for model ${model.name}`);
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
          console.log(`[AIAssistantModel] Adding Someone ${someoneIdStr} to contacts`);
          await this.leuteModel.addSomeoneElse(someone.idHash);
          console.log(`[AIAssistantModel] Successfully added Someone ${someoneIdStr} to contacts`);
        } else {
          console.log(`[AIAssistantModel] Someone ${someoneIdStr} for model ${model.name} already in contacts`);
        }
        
        // Use the existing topic creation method
        try {
          // Get the model object first
          await this.createTopicForModel(model);
          console.log(`[AIAssistantModel] Topic created/found for model ${model.name}`);
        } catch (topicError) {
          console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, topicError);
        }
        
      } catch (e) {
        console.error(`[AIAssistantModel] Error creating contact for model ${model.name}:`, e);
      }
    }
    
    console.log(`[AIAssistantModel] Finished processing contacts for ${models.length} models`);
  }

  /**
   * Diagnoses and repairs contacts and topics for AI models
   * This scans for duplicate contacts, missing topics, and other issues and repairs them
   * @returns Promise resolving to the number of repaired items
   */
  public async diagnoseAndRepairContacts(): Promise<number> {
    console.log('[AIAssistantModel] Running contact and topic diagnostics');
    
    try {
      // Ensure dependencies are available
      if (!this.leuteModel || !this.llmManager) {
        console.error('[AIAssistantModel] Cannot repair contacts - required models not available');
        return 0;
      }
      
      let totalRepaired = 0;
      
      // 1. Fix duplicate contacts first using the new utility
      try {
        console.log('[AIAssistantModel] Running duplicate contact detection and repair');
        const { detectAndFixDuplicateContacts } = await import('../utils/contactUtils');
        
        // Run the contact diagnostics
        const contactResults = await detectAndFixDuplicateContacts(this.leuteModel);
        console.log('[AIAssistantModel] Contact diagnostics results:', contactResults);
        
        // Count the fixed items
        totalRepaired += contactResults.duplicatesFixed + contactResults.namesFixed;
      } catch (contactError) {
        console.error('[AIAssistantModel] Error fixing contacts:', contactError);
      }
      
      // 2. Verify AI contacts exist for all models
      console.log('[AIAssistantModel] Verifying AI contacts exist for all models');
      const models = await this.llmManager.listModels();
      
      // For each model, ensure a contact exists
      for (const model of models) {
        try {
          // Skip models that don't have names
          if (!model.name) {
            console.warn('[AIAssistantModel] Model without name, skipping');
            continue;
          }
          
          console.log(`[AIAssistantModel] Checking contact for model ${model.name}`);
          
          // Use the updated createAIContact method that prevents duplicates
          await this.createAIContact(model.name);
          
          // Always count this as a repair for reporting purposes
          totalRepaired++;
        } catch (modelError) {
          console.error(`[AIAssistantModel] Error ensuring contact for model ${model.name}:`, modelError);
        }
      }
      
      // 3. Ensure topics exist for all models
      console.log('[AIAssistantModel] Ensuring topics exist for all models');
      const topicsEnsured = await this.ensureTopicsForModels();
      totalRepaired += topicsEnsured;
      
      console.log(`[AIAssistantModel] Diagnostics and repair complete. Total items repaired: ${totalRepaired}`);
      return totalRepaired;
    } catch (error) {
      console.error('[AIAssistantModel] Error in diagnoseAndRepairContacts:', error);
      return 0;
    }
  }

  /**
   * Ensure topics exist for all AI models
   * This method handles both contact and topic creation in one integrated process
   * @returns The number of topics ensured
   */
  public async ensureTopicsForModels(): Promise<number> {
    console.log('[AIAssistantModel] Ensuring topics exist for all models');
      
    if (!this.isInitialized) {
      console.warn('[AIAssistantModel] Cannot ensure topics - not initialized');
        return 0;
      }
      
    try {
      // Get all models
      const models = await this.llmManager.listModels();
      console.log(`[AIAssistantModel] Found ${models.length} models to ensure topics for`);
      
      let ensuredCount = 0;
      
      // Process each model to ensure a topic exists
      for (const model of models) {
        try {
          // Skip models without names
          if (!model.name) {
            console.warn('[AIAssistantModel] Skipping model with no name');
            continue;
          }
          
          // Generate deterministic topic ID
          const topicId = this.getTopicIdForModel(model.name);
          console.log(`[AIAssistantModel] Processing topic ${topicId} for model ${model.name}`);
          
          // First check if topic already exists
          const topicExists = await this.checkTopicExists(topicId);
          if (topicExists) {
            console.log(`[AIAssistantModel] Topic ${topicId} already exists for model ${model.name}`);
            ensuredCount++;
            continue;
          }
          
          // First ensure Someone exists - this covers contact creation
          const someone = await getOrCreateSomeoneForLLM(model.name, {
            leuteModel: this.leuteModel,
            llmManager: this.llmManager
          });
          
          if (!someone) {
            console.error(`[AIAssistantModel] Failed to get or create Someone for model ${model.name}`);
            continue;
          }
          
          // Create topic - trust the Someone object as returned from the utility
          console.log(`[AIAssistantModel] Creating topic ${topicId} for model ${model.name}`);
          const topic = await this.createTopic(topicId, model.name, someone);
          
          if (topic) {
            console.log(`[AIAssistantModel] Successfully created topic ${topicId} for model ${model.name}`);
            
            // Store display name and update mapping
            this.topicDisplayNames[topicId] = this.generateTopicDisplayName(model.name);
            
            // Make sure topic is mapped to model
            const modelIdHash = await this.llmManager.getModelIdHash(model.name);
            if (modelIdHash) {
              this.topicModelMap.set(topicId, modelIdHash);
            }
            
            ensuredCount++;
          } else {
            console.error(`[AIAssistantModel] Failed to create topic for model ${model.name}`);
          }
    } catch (error) {
          console.error(`[AIAssistantModel] Error ensuring topic for model ${model.name}:`, error);
        }
      }
      
      console.log(`[AIAssistantModel] Topic creation complete: ${ensuredCount} topics ensured`);
      
      if (this.onAITopicsChanged) {
        this.onAITopicsChanged.emit();
      }
      
      return ensuredCount;
    } catch (error) {
      console.error('[AIAssistantModel] Error in ensureTopicsForModels:', error);
      return 0;
    }
  }
  
  /**
   * Force creation of topics for all AI models
   * This method is called by AppModel during initialization
   * @deprecated Use ensureTopicsForModels instead
   * @returns The number of topics created
   */
  public async forceTopicCreationForAllModels(): Promise<number> {
    console.log('[AIAssistantModel] forceTopicCreationForAllModels is deprecated. Using ensureTopicsForModels instead.');
    return this.ensureTopicsForModels();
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
    
    // Get the system prompt from global settings
    let systemPrompt = "";
    try {
      // Get creator ID for settings
      const creatorId = await this.leuteModel.myMainIdentity();
      if (creatorId) {
        // Import the settings manager
        const { llmSettingsManager } = await import('./ai/LLMSettingsManager');
        
        // Get global settings
        const globalSettings = await llmSettingsManager.getGlobalSettings(creatorId);
        
        // Use the default prompt if available
        systemPrompt = globalSettings.defaultPrompt || "";
        console.log(`[AIAssistantModel] Using system prompt from settings: ${systemPrompt.substring(0, 50)}...`);
      }
    } catch (error) {
      console.warn("[AIAssistantModel] Could not load system prompt from settings:", error);
      // Use a fallback prompt if settings can't be loaded
      systemPrompt = "You are a helpful and friendly AI assistant. Provide thoughtful, concise responses.";
    }
    
    // Start with a simple prompt - we'll build a better one if we can get history
    let enhancedPrompt = "";
    let promptPrefix = systemPrompt ? `${systemPrompt}\n\n` : "";
    
    // Try to get message history but don't fail if it's not available
    try {
      if (this.channelManager) {
        const objects = await this.channelManager.getObjects({ channelId: topicId });
        // Just use last few messages for context
        const recentMessages = objects.slice(-4);
        
        // Build a clean conversation history without redundant formatting
        // We'll use a cleaner format to avoid the model repeating patterns
        if (recentMessages.length > 0) {
          // Create messages array
          const messages = [];
          
          // Add previous messages first
          for (const msg of recentMessages) {
            // Use type-safe property access
            const sender = (msg as any)?.sender || "unknown";
            const messageText = (msg as any)?.text || "";
            if (!messageText) continue; // Skip empty messages
            
            // Skip system messages or known redundancy patterns
            if (messageText.startsWith('[SYSTEM]')) continue;
            
            const isAI = this.isAIContact(sender);
            const role = isAI ? "Assistant" : "User";
            
            // Add to messages
            messages.push(`${role}: ${messageText}`);
          }
          
          // Now add the current message
          messages.push(`User: ${text}`);
          
          // Add the Assistant: prompt at the end
          messages.push("Assistant:");
          
          // Build the prompt
          enhancedPrompt = messages.join("\n\n");
        } else {
          // No message history but we have a channel - use a direct prompt
          enhancedPrompt = `User: ${text}\n\nAssistant:`;
        }
      } else {
        throw new Error("[AIAssistantModel] Channel manager not available");
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Error getting message history: ${error}`);
      throw new Error("Could not load message history for response generation");
    }
    
    // If we still don't have a prompt, something went wrong
    if (!enhancedPrompt) {
      throw new Error("[AIAssistantModel] Failed to create a valid prompt");
    }
    
    // Add the system prompt as a prefix
    if (promptPrefix) {
      enhancedPrompt = promptPrefix + enhancedPrompt;
    }
    
    console.log(`[AIAssistantModel] Using enhanced prompt: length=${enhancedPrompt.length}`);
    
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
        
        // More robust completion options for better quality responses
        const completionOptions = {
          maxTokens: 512,           // Short, focused responses
          temperature: 0.7,         // Standard temperature for balance
          topP: 0.95,               // Slightly increased from 0.9 for more diverse responses
          presencePenalty: 0.1,     // Discourage repetition
          frequencyPenalty: 0.1,    // Increase diversity
          stopTokens: ["User:", "Human:"], // Stop at turn-taking markers
          systemPrompt: systemPrompt // Pass system prompt separately for models that support it
        };
        
        // Create timeout promise
        const timeoutPromise = new Promise<string>((_, reject) => {
          setTimeout(() => reject(new Error("Response generation timed out")), 30000);
        });
        
        // Race the completion against a timeout
        const response = await Promise.race([
          this.llmManager.completeWithModel(modelId, enhancedPrompt, completionOptions),
          timeoutPromise
        ]);
        
        // Clean up the response more thoroughly
        let cleanedResponse = this.cleanAIResponse(response);
        
        console.log(`[AIAssistantModel] Response generated successfully: ${cleanedResponse.substring(0, 50)}...`);
        return cleanedResponse;
      } catch (error) {
        // Log the error from completion
        console.error(`[AIAssistantModel] Error during model completion:`, error);
        if (error instanceof Error && error.message.includes("timed out")) {
          return "I'm sorry, but I couldn't generate a response in time. This might be due to the complexity of the request or the model's current load. Could you try a simpler question or try again later?";
        }
        return "I apologize, but I encountered an error generating a response. Please try again.";
      } finally {
        // Always mark context as no longer in use
        this.llmManager.setContextInUse(modelId, false);
      }
    } catch (error) {
      // Log error and return friendly message
      console.error(`[AIAssistantModel] Error generating response:`, error);
      return "I apologize, but I encountered an error. Please try again later.";
    } finally {
      // Always clear loading state
      this.setTopicLoadingState(topicId, false);
    }
  }
  
  /**
   * Clean an AI response to remove artifacts and duplicate content
   * @param text The raw AI response text
   * @returns The cleaned response text
   */
  private cleanAIResponse(text: string): string {
    try {
      let cleanedText = text.trim();
      
      // Remove any "Assistant:" prefix
      if (cleanedText.startsWith("Assistant:")) {
        cleanedText = cleanedText.substring("Assistant:".length).trim();
      }
      
      // Remove any special tokens that shouldn't be shown to users
      cleanedText = cleanedText
        .replace(/\|\s*end_of_sentence\s*\|/g, '')
        .replace(/<\/?think>/g, '')
        .replace(/<\/?response>/g, '');
      
      // Remove redundant greetings/responses
      const patterns = [
        /Hello!?\s+How can I (help|assist) you today\?\s+/gi,
        /Of course,?\s+I'm here to help!?\s+/gi,
        /Let me know how I can assist you\.?\s+/gi
      ];
      
      // Keep only the first occurrence of each pattern
      for (const pattern of patterns) {
        const matches = cleanedText.match(pattern);
        if (matches && matches.length > 1) {
          for (let i = 1; i < matches.length; i++) {
            cleanedText = cleanedText.replace(matches[i], '');
          }
        }
      }
      
      // Fix paragraph formatting - ensure double newlines between paragraphs
      cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n');
      
      // Truncate if needed
      if (cleanedText.length > 5000) {
        cleanedText = cleanedText.substring(0, 5000) + "...";
      }
      
      return cleanedText;
    } catch (error) {
      console.error('[AIAssistantModel] Error cleaning AI response:', error);
      return text.trim(); // Return original text if cleaning fails
    }
  }

  /**
   * Prepares a storage event listener before an operation is performed.
   * This helps avoid race conditions by having the listener ready before the event might be fired.
   * @returns A tuple with [promise, cleanup function]
   */
  private prepareStorageEventListener(): [Promise<void>, () => void] {
    if (!this.channelManager || !this.channelManager.onUpdated) {
      console.warn('[AIAssistantModel] Cannot prepare storage event listener - ChannelManager.onUpdated not available');
      // Return a resolved promise and no-op cleanup
      return [Promise.resolve(), () => {}];
    }

    // Create a helper to detect if an event has already occurred right before we registered
    // This helps with potential race conditions where events fire between operations
    let eventReceived = false;
    let resolvePromise: () => void;
    let unsubscribe: () => void;
    
    // Create a promise that will be resolved when the event fires
    const promise = new Promise<void>((resolve) => {
      resolvePromise = resolve;
      
      console.log('[AIAssistantModel] Registering ChannelManager storage event listener...');
      
      // Check the last event timestamp to detect pre-registration events
      const lastEventTime = Date.now();
      
      unsubscribe = this.channelManager.onUpdated.listen((
        channelInfoIdHash,
        channelId,
        channelOwner,
        timeOfEarliestChange
      ) => {
        if (!eventReceived) {
          eventReceived = true;
          console.log('[AIAssistantModel] Received storage event, continuing execution');
        resolve();
        }
      });
    });
    
    // Return the promise and the cleanup function
    return [
      // Wrap the promise with a timeout
      Promise.race([
        promise,
        new Promise<void>((resolve) => {
      setTimeout(() => {
            // If not resolved by timeouts
            if (!eventReceived) {
              console.warn('[AIAssistantModel] Storage event wait timed out after 1000ms, continuing execution');
        resolve();
            } else {
              // Already resolved, just continue
              resolve();
            }
          }, 1000); // Reduced timeout to 1000ms (1 second) since operations happen quickly
        })
      ]),
      // Cleanup function
      () => {
        if (unsubscribe) unsubscribe();
      }
    ];
  }

  /**
   * Performs a channel operation with proper event handling
   * This helper method registers a listener before the operation, executes the operation,
   * then waits for the event or timeout before continuing.
   * @param operationName The name of the operation for logging
   * @param channelOperation The operation function to execute
   * @returns The result of the channel operation
   */
  private async performChannelOperation<T>(
    operationName: string, 
    channelOperation: () => Promise<T>
  ): Promise<T> {
    // Check if ChannelManager is available
    if (!this.channelManager || !this.channelManager.onUpdated) {
      console.warn(`[AIAssistantModel] Cannot perform ${operationName} with proper event handling - ChannelManager.onUpdated not available`);
      // Just execute the operation without event handling
      return channelOperation();
    }
    
    // Track if the operation has completed to prevent double completions
    let operationCompleted = false;
    let result: T;
    
    // Register listener BEFORE operation
    const [eventPromise, cleanup] = this.prepareStorageEventListener();
    
    try {
      // Perform the operation
      console.log(`[AIAssistantModel] Performing ${operationName}...`);
      result = await channelOperation();
      operationCompleted = true;
      console.log(`[AIAssistantModel] ${operationName} completed, waiting for storage event...`);
      
      // Wait for event with a shorter timeout
      await eventPromise;
      console.log(`[AIAssistantModel] ${operationName} storage event completed`);
      
      // Return the result
      return result;
    } catch (error) {
      console.error(`[AIAssistantModel] Error during ${operationName}:`, error);
      throw error;
    } finally {
      // Always clean up the listener
      cleanup();
    }
  }

  /**
   * Sends an initial system message to a topic
   * @param topicId ID of the topic to send the message to
   * @param forceSend Whether to force sending even if the topic might already have messages
   */
  private async sendInitialSystemMessage(topicId: string, forceSend: boolean = false): Promise<void> {
    try {
      console.log(`[AIAssistantModel] Preparing initial system message for topic ${topicId}`);
      
      // Get the model for this topic
      const modelId = this.topicModelMap.get(topicId);
      if (!modelId) {
        console.warn(`[AIAssistantModel] No model mapped for topic ${topicId}, skipping initial message`);
        return;
      }
      
      // Skip sending message if we're not forcing send and topic already exists
      if (!forceSend) {
        // Check if the topic already has messages
        try {
          const topic = await this.topicModel.topics.queryById(topicId);
          if (topic) {
            console.log(`[AIAssistantModel] Topic ${topicId} already exists, skipping initial system message`);
            return;
          }
        } catch (error) {
          console.warn(`[AIAssistantModel] Error checking topic ${topicId}, continuing with message send:`, error);
        }
      }
      
      // Get model name
      const modelName = await this.getModelName(modelId) || 'AI Assistant';
      
      // Create system message using our helper function
      const systemMessageText = `[SYSTEM] Welcome to your conversation with ${modelName}. How can I assist you today?`;
      const systemMessage = await createSystemMessage(systemMessageText, this.personId);
      
      // Send message to topic
      await this.sendResponseToTopic(topicId, systemMessage.text);
      
      console.log(`[AIAssistantModel] Sent initial system message to topic ${topicId}`);
    } catch (error) {
      console.error(`[AIAssistantModel] Error sending initial system message to topic ${topicId}:`, error);
    }
  }

  /**
   * Creates a contact for an AI model, treating it as a first-class citizen
   * using the proper LeuteModel methods rather than manual object creation.
   * This implementation properly checks for existing contacts by personId hash to prevent duplicates.
   * 
   * @param modelName Name of the AI model
   * @returns Promise resolving to the Someone object for the AI model
   */
  public async createAIContact(modelName: string): Promise<any> {
    try {
      console.log(`[AIAssistantModel] Creating AI contact for model ${modelName}`);
      
      // Ensure leuteModel is available
      if (!this.ensureLeuteModelAvailable()) {
        throw new Error('[AIAssistantModel.createAIContact] LeuteModel not available');
      }
      
      // 1. First normalize the email address using consistent pattern
      const normalizedModelName = modelName.toLowerCase().replace(/[^a-z0-9]/g, '-');
      const email = `ai.${normalizedModelName}@lama.one`;
      const displayName = `${modelName} (AI)`;
      
      // 2. Calculate the deterministic Person ID hash for this email
      // This is the critical step to prevent duplicates - we need to consistently generate the same ID hash
      let personId;
      try {
        // Import calculateIdHashOfObj directly from one.core
        const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
        
        // Calculate a deterministic hash for the person
        personId = await calculateIdHashOfObj({
          $type$: 'Person',
          email: email,
          name: displayName
        });
        
        console.log(`[AIAssistantModel] Calculated deterministic Person ID hash for ${modelName}: ${personId}`);
      } catch (hashError) {
        console.error(`[AIAssistantModel] Error calculating Person ID hash for ${modelName}:`, hashError);
        throw hashError;
      }
      
      // 3. Check if Someone object already exists for this Person ID
      const existingSomeone = await this.leuteModel.getSomeone(personId);
      if (existingSomeone) {
        console.log(`[AIAssistantModel] Found existing Someone ${existingSomeone.idHash} for Person ${personId}`);
        
        // Make sure this Someone is in contacts
        const others = await this.leuteModel.others();
        const isInContacts = others.some((contact: any) => 
          (contact.idHash && contact.idHash.toString()) === (existingSomeone.idHash && existingSomeone.idHash.toString())
        );
        
        if (!isInContacts) {
          console.log(`[AIAssistantModel] Adding existing Someone ${existingSomeone.idHash} to contacts`);
          await this.leuteModel.addSomeoneElse(existingSomeone.idHash);
        }
        
        return existingSomeone;
      }
      
      // 4. No existing Someone, create a new contact
      console.log(`[AIAssistantModel] No existing Someone for ${modelName}, creating new contact`);
      
      // Try using contactUtils for a more reliable implementation
      try {
        const { createContact } = await import('../utils/contactUtils');
        const result = await createContact(email, this.leuteModel, {
          displayName,
          isAI: true,
          llmData: { name: modelName, type: 'llm' }
        });
        
        // Get the Someone object using the calculated personId
        const someone = await this.leuteModel.getSomeone(result.personId);
        if (!someone) {
          throw new Error(`Failed to get Someone for new contact with Person ID ${result.personId}`);
        }
        
        console.log(`[AIAssistantModel] Successfully created Someone ${someone.idHash} for AI model ${modelName}`);
        return someone;
      } catch (error) {
        console.error(`[AIAssistantModel] Error creating contact for ${modelName}:`, error);
        throw error;
      }
    } catch (error) {
      console.error(`[AIAssistantModel] Error in createAIContact for ${modelName}:`, error);
      throw error;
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
   * Creates a topic for a model
   * @param topicId The ID to use for the topic
   * @param modelName The name of the model
   * @param someone The Someone object for the model
   * @returns The created topic or null if creation failed
   */
  private async createTopic(
    topicId: string,
    modelName: string,
    someone: any
  ): Promise<any> {
    try {
      console.log(`[AIAssistantModel] Creating topic ${topicId} for model ${modelName}`);
      
      // Get model ID hash first - we need to manage models by their ID hash
      let modelIdHash: string;
      try {
        modelIdHash = await this.llmManager.getModelIdHash(modelName);
        if (!modelIdHash) {
          throw new Error(`Cannot get ID hash for model ${modelName}`);
        }
        console.log(`[AIAssistantModel] Using model ID hash: ${modelIdHash} for model ${modelName}`);
      } catch (hashError) {
        console.error(`[AIAssistantModel] Error getting model ID hash:`, hashError);
        throw hashError;
      }
      
      // Update the mapping between topic ID and model ID hash
      this.topicModelMap.set(topicId, modelIdHash);
      
      // Check if topic already exists
      let topic = await this.topicModel.topics.queryById(topicId);
      if (!topic) {
        // If not, create it
        topic = await this.topicModel.createGroupTopic(`Chat with ${modelName}`, topicId);
        console.log(`[AIAssistantModel] Created new topic ${topicId} for model ${modelName}`);
      } else {
        console.log(`[AIAssistantModel] Using existing topic ${topicId} for model ${modelName}`);
      }
      
      // Create or enter the topic room to add members
      try {
        const topicRoom = await this.topicModel.enterTopicRoom(topicId);
        if (topicRoom && topicRoom.addMember) {
          await topicRoom.addMember(someone.idHash);
          console.log(`[AIAssistantModel] Added Someone ${someone.idHash} as member to topic ${topicId}`);
        }
      } catch (roomError) {
        console.error(`[AIAssistantModel] Error with topic room for ${topicId}:`, roomError);
      }
      
      // Store the display name for reference
      this.topicDisplayNames[topicId] = this.generateTopicDisplayName(modelName);
      
      return topic;
    } catch (error) {
      console.error(`[AIAssistantModel] Error in createTopic:`, error);
      return null;
    }
  }

  /**
   * Create a topic for a specific LLM model
   * @param model The LLM model object
   * @returns Promise resolving to the topic ID
   */
  private async createTopicForModel(model: any): Promise<string> {
    try {
      console.log(`[AIAssistantModel] Creating topic for model ${model.name}`);
      
      // Use the existing ensureTopicForModel method which already has proper implementations
      // This avoids duplicating code and potential type errors
      return this.ensureTopicForModel(model);
    } catch (error) {
      console.error(`[AIAssistantModel] Error creating topic for model ${model.name}:`, error);
      throw error;
    }
  }
  
  /**
   * Get the topic ID for a model based on its name
   * @param modelName The name of the model
   * @returns The topic ID
   */
  private getTopicIdForModel(modelName: string): string {
    return `chat-with-${slugifyModelName(modelName)}`;
  }

  /**
   * Stores a message from a system topic for access by all LLMs
   * @param topicId The ID of the system topic (e.g., EveryoneTopic)
   * @param message The message text
   * @param sender The sender ID or identifier
   */
  private storeSystemTopicMessage(topicId: string, message: string, sender: string): void {
    if (!this.systemTopicMessages.has(topicId)) {
      this.systemTopicMessages.set(topicId, []);
    }
    
    const messages = this.systemTopicMessages.get(topicId)!;
    messages.push({
      text: message,
      sender,
      timestamp: Date.now()
    });
    
    // Limit to last 100 messages per topic to avoid memory issues
    if (messages.length > 100) {
      messages.shift(); // Remove oldest message
    }
    
    console.log(`[AIAssistantModel] Stored message in system topic ${topicId}, total messages: ${messages.length}`);
  }
  
  /**
   * Gets recent messages from a system topic
   * @param topicId The topic ID to get messages for (e.g., EveryoneTopic)
   * @param limit Maximum number of messages to return (default 10)
   * @returns Array of message objects, newest first
   */
  public getSystemTopicMessages(topicId: string, limit: number = 10): Array<{text: string, sender: string, timestamp: number}> {
    const messages = this.systemTopicMessages.get(topicId) || [];
    // Return newest messages first, limited to requested count
    return [...messages].reverse().slice(0, limit);
  }
  
  /**
   * Checks if a topic ID is a system topic
   * @param topicId The topic ID to check
   * @returns true if this is a system topic
   */
  private isSystemTopic(topicId: string): boolean {
    return topicId === 'EveryoneTopic' || 
           topicId === 'GlueTopic' || 
           topicId === 'GlueOneTopic';
  }
}
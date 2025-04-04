// Core imports - using proper package resolution
import { STORAGE } from '@refinio/one.core/lib/storage-base-common';
import { getStorageDir, exists, fileSize, deleteFile } from '@refinio/one.core/lib/system/expo/storage-base';
import { StorageStreams } from '@refinio/one.core/lib/system/expo/storage-streams-impl';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ChannelInfo } from '@refinio/one.models/lib/recipes/ChannelRecipes.js';
import type { Person, OneObjectTypes, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks';
import { createMessageBus, type MessageBusObj } from '@refinio/one.core/lib/message-bus';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { getPersonIdForLLM, normalizeModelNameToEmail } from '../../utils/contactUtils';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { LLM } from '../../@OneObjectInterfaces';
import type { LLMSettings } from '../../types/ai';
import { ModelService } from '../../services/ModelService';

// File system utilities
import * as FileSystem from 'expo-file-system';

// Debug imports
import { startLogger } from '@refinio/one.core/lib/logger.js';
import Debug from 'debug';

// Core functionality
import { storeVersionedObject, getObjectByIdHash, getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';

// Initialize debug but don't enable it - controlled by message bus
const debugFn = Debug('one:llm:manager');

// Create simple wrapper functions for debugging
function debugLog(message: string, ...args: any[]) {
  try {
    console.log(message, ...args); // Always log to console for visibility
    debugFn(message, ...args);     // Also log to debug if enabled
  } catch (e) {
    console.warn('[LLMManager] Error in debug logging:', e);
  }
}

function debugError(message: string, ...args: any[]) {
  try {
    console.error(message, ...args);
    debugFn(message, ...args);
  } catch (e) {
    console.warn('[LLMManager] Error in debug error logging:', e);
  }
}

// Use the normal function as a simple log function
const debug = debugFn;

// Define minimal Channel interface for what we need
interface Channel {
  id: string;
  owner?: string;
}

// Define interface for channel objects
interface ChannelObject<T = any> {
  data: T & {
    $type$: string;
  };
}

// Define test object type
interface TestObject {
  $type$: 'TestObject';
  id: string;
  name: string;
  timestamp: number;
}

// Type for ChannelManager methods we use
interface IChannelManager {
  createChannel(channelId: string, owner?: any): Promise<SHA256IdHash<ChannelInfo>>;
  getChannelInfo(channelId: string): Promise<ChannelInfo>;
  setChannelSettingsMaxSize(channelInfoIdHash: SHA256IdHash<ChannelInfo>, maxSize: number): void;
  setChannelSettingsAppendSenderProfile(channelInfoIdHash: SHA256IdHash<ChannelInfo>, enable: boolean): void;
  setChannelSettingsRegisterSenderProfileAtLeute(channelInfoIdHash: SHA256IdHash<ChannelInfo>, enable: boolean): void;
  postToChannel(channelId: string, data: any, channelOwner?: any, timestamp?: number, author?: any): Promise<void>;
  getObjects(options: any): Promise<any[]>;
}

/**
 * Helper function to get filename from URI
 */
function getFilename(uri: string): string {
  const parts = uri.split('/');
  return parts[parts.length - 1];
}

/**
 * Helper function to get name without extension
 */
function getNameWithoutExtension(filename: string): string {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex === -1 ? filename : filename.substring(0, dotIndex);
}

interface LLMImportOptions {
  name?: string;
  deleted?: boolean;
  active?: boolean;
  creator?: string;
}

/**
 * Default models that can be downloaded and initialized
 */
const knownModels: LLMSettings[] = [
  {
    $type$: 'LLMSettings',
    name: 'DeepSeek-R1-Distill-Qwen-1.5B',
    creator: 'system',
    created: Date.now(),
    modified: Date.now(),
    createdAt: new Date().toISOString(),
    lastUsed: new Date().toISOString(),
    isLoaded: false,
    loadProgress: 0,
    llm: 'default-hash-replaced-at-runtime', // Will be replaced with actual hash
    modelPath: '', // Will be set during initialization
    downloadUrl: 'https://huggingface.co/TheBloke/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/resolve/main/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf'
  }
];

/**
 * LLMManager class
 */
export class LLMManager {
  private channelManager: ChannelManager;
  private fs: StorageStreams;
  private models = new Map<string, LLM>();
  private modelPaths = new Map<string, string>();
  private modelLoadState = new Map<string, boolean>();
  private leuteModel?: LeuteModel;

  // Static instance
  private static _instance: LLMManager;

  // Events
  private static readonly _modelChangedEvent = new OEvent<() => void>();
  private static readonly _modelImportedEvent = new OEvent<(model: LLM) => void>();
  private readonly _llmModelChangedEvent = new OEvent<(model: LLM) => void>();

  /**
   * Event emitted when a new model is imported
   */
  public readonly onModelImported = new OEvent<(metadata: LLM) => void>();

  /**
   * Event emitted when models are updated
   */
  public readonly onModelsUpdated = new OEvent<() => void>();

  /**
   * Event emitted when a model's state changes (activated/deactivated/loaded/unloaded)
   */
  public readonly onModelStateChanged = new OEvent<(model: LLM) => void>();

  /**
   * Event emitted when a model is removed
   */
  public readonly onModelRemoved = new OEvent<(modelId: string) => void>();

  /**
   * Event emitted when a model is refreshed
   */
  public readonly onModelRefreshed = new OEvent<(model: LLM) => void>();

  /**
   * Event emitted when a new model is added or updated - used by AIAssistantModel to handle topic creation
   */
  public readonly onModelUpdated = new OEvent<(model: LLM) => void>();

  // Event getters
  public static get modelChanged(): OEvent<() => void> {
    return LLMManager._modelChangedEvent;
  }

  public static get modelImported(): OEvent<(model: LLM) => void> {
    return LLMManager._modelImportedEvent;
  }

  public get onLLMModelChanged(): OEvent<(model: LLM) => void> {
    return this._llmModelChangedEvent;
  }

  // Private fields
  private _cachedChannelInfoHash: SHA256IdHash<ChannelInfo> | null = null;

  // Channel ID for LLM storage
  private _llmChannelId: string = 'llm';

  // Flag to track if channel listeners are set up
  private _channelListenerSetup = false;

  // Flag to track if models are loaded
  private _modelsLoaded = false;

  // Map to store object hashes
  private objectHashes = new Map<string, { hash: string, idHash: string }>();

  // Store model settings
  private modelSettings: Map<string, LLMSettings> = new Map();

  constructor(
    channelManager: ChannelManager,
    fs: StorageStreams,
    leuteModel?: LeuteModel
  ) {
    console.log('[LLMManager] Initializing');
    this.channelManager = channelManager;
    this.fs = fs;
    this.leuteModel = leuteModel;
    
    // Initialize the channel when instantiated, but don't wait for it to complete
    // All methods that need channel access will ensure it's properly initialized
    this.initChannel().catch(error => {
      console.error('[LLMManager] Error during async initialization:', error);
    });
  }

  /**
   * Initialize the LLM channel
   */
  private async initChannel(): Promise<void> {
    try {
      // Use ensureLLMChannelExists to ensure proper caching of channel info hash
      const channelInfoIdHash = await this.ensureLLMChannelExists();
      console.log(`[LLMManager] Channel ${this._llmChannelId} initialized with hash ${channelInfoIdHash}`);
      
      // Cache LLMs for faster access
      await this.loadModelsFromChannel();
    } catch (error) {
      console.error('[LLMManager] Error initializing channel:', error);
    }
  }

  /**
   * Load models from the channel
   * @param skipChannelInit Skip channel initialization (used during default model init)
   * @returns Promise with array of loaded LLM objects
   */
  private async loadModelsFromChannel(skipChannelInit: boolean = false): Promise<LLM[]> {
    console.log('[LLMManager] Loading models from channel');
    
    try {
      // Only initialize channel if not skipping (to avoid circular dependencies)
      if (!skipChannelInit) {
        await this.ensureLLMChannelExists();
      }
      
      // Verify channel ID is correct
      console.log(`[LLMManager] Using channel ID: ${this._llmChannelId}`);
      if (this._llmChannelId !== 'llm') {
        console.warn(`[LLMManager] Channel ID mismatch: expected 'llm', got '${this._llmChannelId}'`);
        console.log(`[LLMManager] Setting channel ID to 'llm'`);
        this._llmChannelId = 'llm';
      }
      
      // Get all objects from the channel
      const objects = await this.getChannelObjects(this._llmChannelId);
      
      // Filter for LLM objects
      const llmObjects = objects.filter((obj: any) => 
        obj.data && obj.data.$type$ === 'LLM'
      ).map(obj => obj.data as LLM);
      
      console.log(`[LLMManager] Found ${llmObjects.length} LLM objects in channel`);
      
      // Initialize default models if none exist but don't recursively call loadModelsFromChannel
      if (llmObjects.length === 0 && !skipChannelInit) {
        console.log('[LLMManager] No models found in channel, initializing defaults');
        await this.initializeDefaultModels();
        // No longer recursively loading models - just continue with empty array
        console.log('[LLMManager] No models available after initialization');
        
        // Set loaded flag even though we have no models
        this._modelsLoaded = true;
        return [];
      }
      
      // Migrate models with incorrect paths
      if (!skipChannelInit) {
        await this.migrateModelPaths(llmObjects);
      }
      
      // Store only by ID hash - content-addressed storage
      this.models.clear(); // Clear existing models to avoid stale data
      
      // Process each LLM object
      for (const model of llmObjects) {
        // Skip deleted models
        if (model.deleted) {
          console.log(`[LLMManager.loadModelsFromChannel] Skipping deleted model: ${model.name}`);
          continue;
        }
        
        // Calculate hashes for this model
        const { idHash } = await this.calculateAndStoreHashes(model);
        
        // Store by ID hash only - strictly content-addressed
        this.models.set(idHash, model);
        
        // Create settings if needed
        if (!this.modelSettings.has(idHash)) {
          const settings = await this.convertLLMToSettings(model);
          this.modelSettings.set(idHash, settings);
        }
      }
      
      // Set loaded flag
      this._modelsLoaded = true;
      
      // Return the models as an array
      // When using Object.values(), duplicates are automatically removed
      // since they have the same ID hash in the map
      const modelList = Array.from(this.models.values());
      
      console.log(`[LLMManager] Models loaded successfully: ${modelList.length} unique models`);
      return modelList;
    } catch (error) {
      console.error('[LLMManager] Error loading models from channel:', error);
      throw error;
    }
  }

  /**
   * Migrate model paths to use the correct storage directory
   * This fixes models created with hardcoded paths before the storage path fix
   */
  private async migrateModelPaths(models: LLM[]): Promise<void> {
    console.log('[LLMManager] Checking for models with incorrect paths');
    
    let modelsFixed = 0;
    
    for (const model of models) {
      // Skip deleted models
      if (model.deleted) continue;
      
      // Find settings for this model
      const settings = this.modelSettings.get(model.name);
      
      // Check if model has settings with a path
      if (settings && settings.modelPath) {
        const hasOldPath = settings.modelPath && (
          settings.modelPath.includes('file:///') || 
          settings.modelPath.includes('/Documents/models/') ||
          !settings.modelPath.includes('/private/models/')
        );
        
        if (hasOldPath) {
          console.log(`[LLMManager] Found model with incorrect path: ${model.name}`);
          console.log(`[LLMManager] Old path: ${settings.modelPath}`);
          
          // Calculate the correct path
          const correctPath = await this.getModelStoragePath(model.filename);
          console.log(`[LLMManager] New path: ${correctPath}`);
          
          // Update the model path in settings
          settings.modelPath = correctPath;
          
          // Store the updated model
          await this.storeModel(model);
          
          modelsFixed++;
          console.log(`[LLMManager] Fixed path for model: ${model.name}`);
        }
      }
    }
    
    if (modelsFixed > 0) {
      console.log(`[LLMManager] Fixed paths for ${modelsFixed} models`);
    } else {
      console.log('[LLMManager] No models with incorrect paths found');
    }
  }

  /**
   * Initialize default models
   * 
   * Disabled to prevent confusion when models appear in settings but don't exist in contacts.
   * Users should explicitly import models instead.
   */
  public async initializeDefaultModels(): Promise<void> {
    console.log('[LLMManager] Default model initialization is disabled - users must explicitly import models');
    // Intentionally left empty to avoid creating default models
  }

  /**
   * Get the singleton instance of LLMManager
   */
  public static async getInstance({
    channelManager,
    fs,
    leuteModel
  }: {
    channelManager: ChannelManager;
    fs: StorageStreams;
    leuteModel?: LeuteModel;
  }): Promise<LLMManager> {
    if (LLMManager._instance) {
      return LLMManager._instance;
    }
    
    if (!channelManager) {
      throw new Error('LLMManager.getInstance: channelManager is required');
    }
    
    if (!fs) {
      throw new Error('LLMManager.getInstance: fs is required');
    }
    
    // Create new instance
    LLMManager._instance = new LLMManager(channelManager, fs, leuteModel);

    try {
      // Ensure the LLM channel exists and wait for it to be fully initialized
      console.log('[LLMManager.getInstance] Ensuring channel initialization');
    await LLMManager._instance.ensureLLMChannelExists();
    
      // Wait for models to be loaded from storage
      console.log('[LLMManager.getInstance] Loading models from storage');
    await LLMManager._instance.recoverModelsFromStorage();
      
      console.log('[LLMManager.getInstance] Initialization complete');
    } catch (error) {
      console.error('[LLMManager.getInstance] Error during initialization:', error);
      // Continue despite errors - the instance methods will handle recovery
    }

    return LLMManager._instance;
  }

  /**
   * Notify listeners that models have changed
   * @private
   */
  private async _notifyModelChanged(): Promise<void> {
    console.log('[LLMManager.notifyModelChanged] Notifying listeners of model changes');
    try {
      LLMManager._modelChangedEvent.emit();
    } catch (error) {
      console.error('[LLMManager.notifyModelChanged] Error notifying model change:', error);
    }
  }

  /**
   * Notify listeners that LLM models have changed
   * @private
   */
  private async _notifyLLMModelChanged(llm: LLM): Promise<void> {
    console.log('[LLMManager.notifyLLMModelChanged] Notifying listeners of LLM model changes:', llm.name);
    try {
      this._llmModelChangedEvent.emit(llm);
    } catch (error) {
      console.error('[LLMManager.notifyLLMModelChanged] Error notifying LLM model change:', error);
    }
  }

  /**
   * Helper method to trace channel state for diagnostic purposes
   */
  private async traceChannelState(stage: string): Promise<void> {
    try {
      if (!this.channelManager) {
        console.log(`[LLMManager] Cannot trace channel state: No channel manager`);
        return;
      }
      
      // Get channel info hash using our cached value or create it if needed
      if (!this._cachedChannelInfoHash) {
        // Create the channel if needed using the existing API
        this._cachedChannelInfoHash = await this.ensureLLMChannelExists();
      }
      
      // Get channel objects to check their integrity
      const objects = await this.getChannelObjects(this._llmChannelId);
      
      // Create hash sets to check for duplicates
      const objectIds = new Set<string>();
      const names = new Set<string>();
      const duplicateIds = new Set<string>();
      const duplicateNames = new Set<string>();
      
      // Check for duplicates
      objects.forEach(obj => {
        if (!obj.data || obj.data.$type$ !== 'LLM') return;
        
        const llm = obj.data as LLM;
        
        // Check for duplicate names
        if (names.has(llm.name)) {
          duplicateNames.add(llm.name);
        } else {
          names.add(llm.name);
        }
        
        // Use object reference for identity instead of idHash
        const objectId = `${llm.name}-${llm.modified || llm.created || 0}`;
        if (objectIds.has(objectId)) {
          duplicateIds.add(objectId);
        } else {
          objectIds.add(objectId);
        }
      });
      
      // Log diagnostic info
      console.log(`[LLMManager.traceChannelState-${stage}] Channel state:`, {
        channelInfoIdHash: this._cachedChannelInfoHash,
        objectCount: objects.length,
        llmCount: objects.filter(o => o.data && o.data.$type$ === 'LLM').length,
        duplicateNames: Array.from(duplicateNames),
        duplicateIds: Array.from(duplicateIds)
      });
      
    } catch (error) {
      console.error(`[LLMManager.traceChannelState] Error tracing channel state:`, error);
    }
  }

  /**
   * Ensure the LLM channel exists in the channel manager
   * Following proper channel creation pattern from documentation
   */
  private async ensureLLMChannelExists(): Promise<SHA256IdHash<ChannelInfo>> {
    try {
      // Check if we already have a channel info hash
      if (this._cachedChannelInfoHash) {
        return this._cachedChannelInfoHash;
      }
      
      // First set channel ID
      const channelId = 'llm';
      this._llmChannelId = channelId;
      
      // Get owner ID if we have LeuteModel available
      let owner: SHA256IdHash<Person> | null = null;
      if (this.leuteModel) {
        try {
          owner = await this.leuteModel.myMainIdentity();
          console.log(`[LLMManager] Using owner ID for channel: ${owner}`);
        } catch (e) {
          console.warn('[LLMManager] Could not get owner ID:', e);
        }
      }
      
      // Simplify channel existence check to a basic try-catch approach
      let channelExists = false;
      try {
        // Just use direct channel access approach
        // If the channel doesn't exist, this will throw an error
        const objects = await this.channelManager.getObjects({
          channelId
        });
        channelExists = true;
        console.log(`[LLMManager] Channel ${channelId} exists`);
      } catch (error: any) {
        // An error means the channel doesn't exist
        const errorMessage = error?.message || 'Unknown error';
        console.log(`[LLMManager] Channel ${channelId} doesn't exist: ${errorMessage}`);
        channelExists = false;
      }
      
      if (channelExists) {
        console.log('[LLMManager] LLM channel already exists');
        // Get the channel info ID hash from the manager
        try {
          // We don't have direct access to the channel info ID hash if it exists
          // So we'll create a temp listener to capture it when we post
          let channelInfoIdHash: SHA256IdHash<ChannelInfo> | null = null;
          const listenerRemover = this.channelManager.onUpdated(
            (infoIdHash, cId, cOwner, timeOfEarliestChange, data) => {
              if (cId === channelId) {
                channelInfoIdHash = infoIdHash;
              }
            }
          );
          
          // Post a dummy object to trigger the listener
          await this.channelManager.postToChannel(
            channelId,
            { $type$: 'TestObject', id: 'test', name: 'test', timestamp: Date.now() },
            owner
          );
          
          // Wait a moment for the event to fire
          await new Promise(resolve => setTimeout(resolve, 100));
          
          // Clean up the listener
          listenerRemover();
          
          if (channelInfoIdHash) {
            console.log(`[LLMManager] Retrieved channel info ID hash: ${channelInfoIdHash}`);
            this._cachedChannelInfoHash = channelInfoIdHash;
            return channelInfoIdHash;
          }
        } catch (e) {
          console.warn('[LLMManager] Failed to get channel info ID hash:', e);
        }
      }
      
      // Create the channel
      console.log('[LLMManager] Creating LLM channel');
      const infoIdHash = await this.channelManager.createChannel(channelId, owner);
      
      if (!infoIdHash) {
        throw new Error('Failed to create LLM channel');
      }
      
      console.log(`[LLMManager] LLM channel created with ID hash: ${infoIdHash}`);
      this._cachedChannelInfoHash = infoIdHash;
      return infoIdHash;
    } catch (error) {
      console.error('[LLMManager] Error ensuring LLM channel exists:', error);
      throw error;
    }
  }

  /**
   * Recover LLM models from channel storage
   */
  private async recoverModelsFromStorage(): Promise<LLM[]> {
    try {
      // Ensure channel exists first
      await this.ensureLLMChannelExists();
      
      // Query for LLM objects
      const queryParams: QueryOptions = { 
        channelId: this._llmChannelId,
        orderBy: Order.Descending,
        type: 'LLM' as OneObjectTypeNames
      };
      
      console.log('[LLMManager] Querying channel for LLMs:', queryParams);
      const objects = await this.channelManager.getObjects(queryParams);
      console.log('[LLMManager] Retrieved objects count:', objects.length);
      
      // Process and return the LLMs
      return objects.map(obj => obj.data as LLM);
    } catch (error) {
      console.error('[LLMManager] Error recovering models:', error);
      throw error;
    }
  }

  /**
   * List all available models
   */
  public async listModels(): Promise<LLM[]> {
    console.log(`[LLMManager.listModels] Listing all models`);
    
    try {
      // Get objects from channel
      const objects = await this.getChannelObjects(this._llmChannelId);
      
      // Filter for LLMSettings objects
      const settingsObjects = objects.filter(obj => 
        obj.data && 
        obj.data.$type$ === 'LLMSettings'
      );
      
      console.log(`[LLMManager] Found ${settingsObjects.length} LLMSettings objects in channel`);
      
      if (settingsObjects.length === 0) {
        return [];
      }
      
      // Extract LLMs from settings objects
      const models: LLM[] = [];
      
      for (const obj of settingsObjects) {
        try {
          const settings = obj.data as LLMSettings;
          
          // Get the LLM object by ID hash
          if (typeof settings.llm === 'string') {
            const llmIdHash = settings.llm;
            console.log(`[LLMManager.listModels] Getting LLM with hash: ${llmIdHash}`);
            
            try {
              // Ensure it's a valid hash format
              const idHash = ensureIdHash(llmIdHash);
              if (!idHash) {
                console.error(`[LLMManager.listModels] Invalid hash format: ${llmIdHash}`);
                continue;
              }
              
              // Try to get the LLM object using multiple approaches
              let llmObj;
              
              try {
                // First try getObjectByIdHash
                llmObj = await getObjectByIdHash(idHash);
              } catch (error) {
                console.warn(`[LLMManager.listModels] Error using getObjectByIdHash: ${error}`);
                
                // Fall back to getCurrentVersion
                try {
                  llmObj = await getCurrentVersion(idHash);
                } catch (innerError) {
                  console.error(`[LLMManager.listModels] Failed to get object by hash ${llmIdHash}:`, innerError);
                  continue;
                }
              }
              
              if (!llmObj) {
                console.error(`[LLMManager.listModels] Could not find LLM with hash: ${llmIdHash}`);
                continue;
              }
              
              // Extract the LLM using our helper function
              const llm = this.extractLLMFromVersionedObject(llmObj, llmIdHash);
              
              if (!llm) {
                console.error(`[LLMManager.listModels] Failed to extract LLM data from object for hash: ${llmIdHash}`);
                continue;
              }
              
              // Log successful extraction
              console.log(`[LLMManager.listModels] Successfully extracted LLM: ${llm.name}`);
              
              // Skip deleted models
              if (llm.deleted) {
                console.log(`[LLMManager.listModels] Skipping deleted model: ${llm.name}`);
                continue;
              }
              
              // Add to model caches if not already there
              if (!this.models.has(llm.name)) {
                this.models.set(llm.name, llm);
              }
              
              if (!this.modelSettings.has(llm.name)) {
                this.modelSettings.set(llm.name, settings);
              }
              
              // Add to result list
              models.push(llm);
            } catch (error) {
              console.error(`[LLMManager.listModels] Error retrieving LLM with hash ${llmIdHash}:`, error);
            }
          } else {
            console.error(`[LLMManager.listModels] LLM property in settings is not a string hash`);
          }
        } catch (error) {
          console.error(`[LLMManager.listModels] Error processing settings object:`, error);
        }
      }
      
      console.log(`[LLMManager.listModels] Returning ${models.length} models`);
      if (models.length > 0) {
        console.log(`[LLMManager.listModels] Model names: ${models.map(m => m.name).join(', ')}`);
      }
      
      return models;
    } catch (error) {
      console.error('[LLMManager.listModels] Error listing models:', error);
      return [];
    }
  }

  /**
   * Helper function to extract an LLM object from a versioned object result
   * This handles various formats that might be returned from storage
   */
  private extractLLMFromVersionedObject(object: any, hash: string): LLM | null {
    if (!object) {
      console.error(`[LLMManager.extractLLMFromVersionedObject] Object is null or undefined for hash: ${hash}`);
      return null;
    }
    
    try {
      // Case 1: The object has a data property with the LLM
      if (object.data && typeof object.data === 'object' && object.data.$type$ === 'LLM') {
        return object.data as LLM;
      }
      
      // Case 2: The object has an object property with the LLM
      if (object.object && typeof object.object === 'object' && object.object.$type$ === 'LLM') {
        return object.object as LLM;
      }
      
      // Case 3: The object has an obj property with the LLM (common from getObjectByIdHash)
      if (object.obj && typeof object.obj === 'object' && object.obj.$type$ === 'LLM') {
        return object.obj as LLM;
      }
      
      // Case 4: The object is the LLM itself
      if (object.$type$ === 'LLM') {
        return object as LLM;
      }
      
      // Case 5: Search for the LLM in object properties (it might be nested)
      for (const key in object) {
        if (object[key] && typeof object[key] === 'object') {
          if (object[key].$type$ === 'LLM') {
            return object[key] as LLM;
          }
        }
      }
      
      // Case 6: Nested property traverse (for getCurrentVersion results)
      if (object.versions && Array.isArray(object.versions) && object.versions.length > 0) {
        const latestVersion = object.versions[object.versions.length - 1];
        if (latestVersion && typeof latestVersion === 'object') {
          if (latestVersion.$type$ === 'LLM') {
            return latestVersion as LLM;
          }
          if (latestVersion.data && latestVersion.data.$type$ === 'LLM') {
            return latestVersion.data as LLM;
          }
        }
      }
      
      console.error(`[LLMManager.extractLLMFromVersionedObject] Could not find LLM object in:`, 
        JSON.stringify(object).substring(0, 200));
      return null;
    } catch (error) {
      console.error(`[LLMManager.extractLLMFromVersionedObject] Error extracting LLM:`, error);
      return null;
    }
  }

  /**
   * Store an LLM in the channel and memory cache
   */
  public async storeModel(
    llm: LLM, 
    options: { skipValidation?: boolean; skipEmit?: boolean; } = {}
  ): Promise<LLM | null> {
    console.log(`[LLMManager.storeModel] Storing model ${llm.name}`);
    
    try {
      // 1. Validate first if required
      if (!options.skipValidation) {
        const validation = this.validateLLMObject(llm);
        if (!validation.isValid) {
          throw new Error(`Invalid LLM object: ${validation.issues.join(', ')}`);
        }
        console.log(`[LLMManager] LLM object validation passed for ${llm.name}`);
      }
      
      // Check if personId is already set
      if (llm.personId) {
        console.log(`[LLMManager.storeModel] Model ${llm.name} already has personId: ${llm.personId}`);
      }
      
      // 2. Store in channel
      await this.addLLMToChannel(llm);
      
      // 3. Store in memory cache
      this.models.set(llm.name, llm);
      
      // 4. Make sure we have settings for this model
      const settings = await this.convertLLMToSettings(llm);
      
      // 5. Update model settings
      this.modelSettings.set(llm.name, settings);
      
      // Trace model to help with debugging
      debugLog(`[LLMManager.storeModel] Model stored:
      - Name: ${llm.name}
      - Filename: ${llm.filename}
      - PersonId: ${llm.personId || 'Not set'}
      - Settings available: ${this.modelSettings.has(llm.name)}
      - In models cache: ${this.models.has(llm.name)}
      `);
      
      // 6. Emit events unless told not to
      if (!options.skipEmit) {
        if (this.models.has(llm.name)) {
          this.emitModelAdded(llm.name);
          this.emitModelUpdated(llm.name);
          this.emitModelsChanged();
        }
      }
      
      return llm;
    } catch (error) {
      console.error(`[LLMManager.storeModel] Error storing model ${llm.name}:`, error);
      return null;
    }
  }
  
  /**
   * Validate that an LLM object has all required properties
   * 
   * @param model The LLM object to validate
   * @returns An object with isValid flag and issues array
   */
  private validateLLMObject(model: LLM): { isValid: boolean; issues: string[] } {
    const issues: string[] = [];
    
    // Check required fields
    if (!model) {
      issues.push('LLM object is null or undefined');
      return { isValid: false, issues };
    }
    
    if (!model.$type$ || model.$type$ !== 'LLM') {
      issues.push(`Missing or incorrect $type$ field (expected: LLM, got: ${model.$type$ || 'undefined'})`);
    }
    
    // Basic required fields
    const requiredFields = ['name', 'filename', 'modelType'];
    for (const field of requiredFields) {
      if (!(field in model)) {
        issues.push(`Missing required field: ${field}`);
      }
    }
    
    // Check field types
    if (model.active !== undefined && typeof model.active !== 'boolean') {
      issues.push(`'active' field must be a boolean if present`);
    }
    
    if (model.deleted !== undefined && typeof model.deleted !== 'boolean') {
      issues.push(`'deleted' field must be a boolean if present`);
    }
    
    // Check capabilities array
    if (!model.capabilities || !Array.isArray(model.capabilities)) {
      issues.push(`'capabilities' must be a valid array`);
    }
    
    // Log the validation results
    if (issues.length > 0) {
      console.warn(`[LLMManager] LLM object validation issues found for ${model.name || 'unknown model'}:`, issues);
      return { isValid: false, issues };
    } else {
      console.log(`[LLMManager] LLM object validation passed for ${model.name}`);
      return { isValid: true, issues: [] };
    }
  }
  
  /**
   * Calculate and store both ID and full hashes for an LLM object
   * The hash calculation transforms the object to microdata format first according to one.core architecture
   */
  private async calculateAndStoreHashes(model: LLM): Promise<{idHash: string, hash: string}> {
    try {
      // Create a clean copy of the model
      const modelCopy = { ...model };
      
      // Import hash calculation functions from one.core
      const { calculateIdHashOfObj, calculateHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate both types of hashes as required by ONE architecture
      const idHash = await calculateIdHashOfObj(modelCopy);
      const hash = await calculateHashOfObj(modelCopy);
      
      // Store for future use
      this.objectHashes.set(model.name, { hash, idHash });
      
      console.log(`[LLMManager] Hashes calculated for model ${model.name}:`);
      console.log(`  - ID Hash: ${idHash} (contains only ID properties)`);
      console.log(`  - Full Hash: ${hash} (contains all properties)`);
      
      return { idHash, hash };
    } catch (err) {
      console.error(`[LLMManager] Critical error calculating hashes for model ${model.name}:`, err);
      
      // Additional diagnostics about the model
      console.error(`[LLMManager] Model properties:`, Object.keys(model).join(', '));
      
      throw new Error(`Failed to calculate hash for LLM object: ${err}`);
    }
  }
  
  /**
   * Create a diagnostic log entry for model operations
   */
  private async createDiagnosticLog(model: LLM): Promise<void> {
    let idHash: string;
    let hash: string;
    
    try {
      // Get or calculate hashes
    const storedHashes = this.objectHashes.get(model.name);
    
      if (storedHashes?.idHash && storedHashes?.hash) {
        // Use cached hashes if available
      idHash = storedHashes.idHash;
        hash = storedHashes.hash;
    } else {
        // Calculate hashes if not available
        const hashes = await this.calculateAndStoreHashes(model);
        idHash = hashes.idHash;
        hash = hashes.hash;
      }
      
      // Diagnostic logging
    console.log(`\n======= LLM DIAGNOSTIC LOG =======`);
    console.log(`LLM: ${model.name}`);
      console.log(`  - LLM ID Hash: ${idHash}`);
      console.log(`  - LLM Full Hash: ${hash}`);
    console.log(`  - Person ID: ${model.personId || '<none>'}`);
      
      // Check for proper hash validation
      if (!idHash || idHash.length !== 64) {
        console.warn(`  - WARNING: Invalid ID hash format for ${model.name}`);
      }
      
      if (!hash || hash.length !== 64) {
        console.warn(`  - WARNING: Invalid full hash format for ${model.name}`);
      }
    
    // Log channel state
    try {
      await this.traceChannelState('FINAL');
    } catch (err) {
      console.log(`  - Error tracing channel state: ${err}`);
    }
    
    console.log(`======= END LLM DIAGNOSTIC LOG =======\n`);
    } catch (err) {
      console.error(`[LLMManager] Error creating diagnostic log:`, err);
    }
  }

  /**
   * Check if an LLM object has all required properties
   */
  private isCompleteLLM(obj: Partial<LLM>): obj is LLM {
    const required = [
      '$type$',
      'name',
      'filename',
      'modelType',
      'capabilities'
    ];

    const hasAllRequired = required.every(prop => prop in obj);
    if (!hasAllRequired) {
      debug('[LLMManager.isCompleteLLM] Missing required properties:', 
        required.filter(prop => !(prop in obj)));
      return false;
    }

    if (obj.$type$ !== 'LLM') {
      debug('[LLMManager.isCompleteLLM] Invalid $type$:', obj.$type$);
      return false;
    }

    if (!Array.isArray(obj.capabilities)) {
      debug('[LLMManager.isCompleteLLM] capabilities is not an array');
      return false;
    }

    return true;
  }

  /**
   * Delete a model by ID
   * @param modelId - ID (name) of the model to delete
   * @returns true if model was deleted, false if not found
   */
  public async deleteModel(modelId: string): Promise<boolean> {
    debug('[LLMManager.deleteModel] Deleting model:', modelId);
    
    try {
      // Create a query for the exact model
      const queryParams: QueryOptions = {
        channelId: this._llmChannelId,
        type: 'LLM' as OneObjectTypeNames
      };

      // Find the model in storage
      const objects = await this.channelManager.getObjects(queryParams);
      debug(`[LLMManager.deleteModel] Found ${objects.length} matching objects`);
      
      // Find the object with matching ID (name)
      const modelObject = objects.find(obj => 
        obj.data && 
        obj.data.$type$ === 'LLM' && 
        obj.data.name === modelId
      );
      
      if (!modelObject) {
        debug('[LLMManager.deleteModel] No matching model found');
        return false;
      }
      
      // Get the model data
      const model = modelObject.data as LLM;
      debug('[LLMManager.deleteModel] Found model:', model.name);
      
      // Delete the model file if it exists
      if (model.modelPath) {
        try {
          const modelFileInfo = await FileSystem.getInfoAsync(model.modelPath);
          if (modelFileInfo.exists) {
            debug('[LLMManager.deleteModel] Deleting model file:', model.modelPath);
            await FileSystem.deleteAsync(model.modelPath);
          }
        } catch (err) {
          debug('[LLMManager.deleteModel] Error deleting model file:', err);
          // Continue regardless of file deletion errors
        }
      }
      
      // Mark the model as deleted and update the channel
      model.deleted = true;
      model.active = false;
      model.modelLoaded = false;
      
      // Post the updated model to the channel
      await this.channelManager.postToChannel(this._llmChannelId, model);
      debug('[LLMManager.deleteModel] Posted deleted model status to channel');
      
      // Remove from in-memory map
      this.models.delete(modelId);
      this.modelPaths.delete(modelId);
      this.modelLoadState.delete(modelId);
      debug('[LLMManager.deleteModel] Removed from in-memory maps');
      
      // Notify listeners
      this.onModelRemoved.emit(modelId);
      debug('[LLMManager.deleteModel] Notified listeners of removal');
      
      return true;
    } catch (error) {
      console.error('[LLMManager.deleteModel] Error deleting model:', error);
      return false;
    }
  }

  /**
   * Extract metadata from a model file
   */
  private async extractModelMetadata(modelPath: string): Promise<Partial<LLM>> {
    // For now, we only extract basic metadata
    const metadata: Partial<LLM> = {
      architecture: 'llama', // Default architecture
      contextLength: 2048,   // Default context length
      quantization: 'unknown',
      maxTokens: 2048,
      temperature: 0.7,
      threads: 4,
      capabilities: ['chat', 'inference'] // Default capabilities
    };
    
    // Add more sophisticated extraction logic here if needed
    
    return metadata;
  }

  /**
   * Set up an LLM with identity (Person and Someone objects)
   * @returns The personId for the created identity or null if failed
   */
  private async setupLLMWithIdentity(llm: LLM): Promise<SHA256IdHash<Person> | null> {
    try {
      debugLog(`Setting up identity for LLM: ${llm.name}`);

      // Get required models
      const leuteModel = ModelService.getLeuteModel();
      if (!leuteModel) {
        debugError('LeuteModel not available');
        throw new Error('LeuteModel not available for identity setup');
      }

      // Create person object
      const email = normalizeModelNameToEmail(llm.name);
      const person = {
        $type$: 'Person' as const,
        email,
        name: llm.name
      } as const;

      // Store person and get ID
      const personIdHash = await calculateIdHashOfObj(person);
      const personId = ensureIdHash<Person>(personIdHash);
      if (!personId) {
        debugError('Failed to generate valid person ID');
        throw new Error('Failed to generate valid person ID');
      }

      // Store the person object with its ID hash
      const result = await storeVersionedObject(person);
      if (!result?.idHash) {
        throw new Error('Failed to store person object');
      }
      debugLog(`[LLMManager] Created new Person object for ${llm.name}`);

      // Create profile
      const profile = await ProfileModel.constructWithNewProfile(
        personId,
        personId,
        'default',
        [],
        [{ $type$: 'PersonName' as const, name: llm.name }]
      );

      if (!profile?.idHash) {
        debugError('Failed to create profile');
        throw new Error('Failed to create profile');
      }

      const profileId = ensureIdHash(profile.idHash);
      if (!profileId) {
        debugError('Invalid profile ID hash');
        throw new Error('Invalid profile ID hash');
      }

      // Create Someone
      const someone = await SomeoneModel.constructWithNewSomeone(
        personId,
        profileId
      );

      if (!someone?.idHash) {
        debugError('Failed to create Someone');
        throw new Error('Failed to create Someone');
      }

      const someoneId = ensureIdHash(someone.idHash);
      if (!someoneId) {
        debugError('Invalid someone ID hash');
        throw new Error('Invalid someone ID hash');
      }

      // Add to contacts
      await leuteModel.addSomeoneElse(someoneId);

      // Verify contact was added
      const others = await leuteModel.others();
      const added = others.some(contact => contact.idHash === someoneId);

      if (!added) {
        throw new Error(`Contact verification failed for ${llm.name}`);
      }

      // Set the personId on the model
      llm.personId = personId;

      debugLog(`Successfully set up identity for LLM: ${llm.name}`);
      return personId;
    } catch (error) {
      debugError('Error setting up LLM identity:', error);
      throw error;
    }
  }

  /**
   * Import a model from a file URI
   */
  public async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM> {
    console.log(`[LLMManager] Importing model from ${fileUri}`);
    
    try {
      // Get filename from metadata.name, metadata.filename, or from the URI
      let originalFilename: string;
      let displayName: string;

      // 1. If metadata contains a filename, use that directly
      if (metadata.filename) {
        originalFilename = metadata.filename;
        console.log(`[LLMManager] Using filename from metadata: ${originalFilename}`);
      } 
      // 2. Or use the name from metadata with .gguf extension
      else if (metadata.name) {
        originalFilename = metadata.name.endsWith('.gguf') ? metadata.name : `${metadata.name}.gguf`;
        console.log(`[LLMManager] Using name from metadata as filename: ${originalFilename}`);
      }
      // 3. Last resort: extract from the URI
      else {
        const uriFilename = getFilename(fileUri);
        // Check if it's a UUID (DocumentPicker generates these)
        const isUUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\./i.test(uriFilename);
        originalFilename = isUUID ? 'model.gguf' : uriFilename;
        console.log(`[LLMManager] Using filename from URI: ${originalFilename}`);
      }

      // Get display name (without extension)
      displayName = metadata.name || getNameWithoutExtension(originalFilename);
      console.log(`[LLMManager] Using display name: ${displayName}`);
      
      // Determine target storage path
      const modelStoragePath = await this.getModelStoragePath(originalFilename);
      console.log(`[LLMManager] Model storage path: ${modelStoragePath}`);
      
      // Check if already imported
      if (await exists(modelStoragePath)) {
        console.log(`[LLMManager] Model already exists at ${modelStoragePath}, skipping copy`);
      } else {
        // Ensure directory exists
        const modelDir = modelStoragePath.substring(0, modelStoragePath.lastIndexOf('/'));
        await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
        
        try {
          // Copy file to models directory
          console.log(`[LLMManager] Copying model from ${fileUri} to ${modelStoragePath}`);
          await FileSystem.copyAsync({
            from: fileUri,
            to: modelStoragePath
          });
          console.log(`[LLMManager] Copy complete`);
        } catch (error) {
          console.error(`[LLMManager] Error copying model:`, error);
          throw new Error(`Failed to copy model file: ${error}`);
        }
      }
      
      // Get file size AFTER copying to ensure we have accurate size
      const modelFileInfo = await FileSystem.getInfoAsync(modelStoragePath);
      const fileSize = modelFileInfo.exists ? (modelFileInfo as any).size : 0;
      
      if (!fileSize) {
        console.warn(`[LLMManager] Warning: Could not determine file size for ${modelStoragePath}`);
      } else {
        console.log(`[LLMManager] File size: ${fileSize} bytes`);
      }
      
      // Extract model metadata
      let extractedMetadata: Partial<LLM> = {
        size: fileSize // Set size directly from file info
      };
      let capabilities: Array<'chat' | 'inference'> = ['chat', 'inference'];
      
      try {
        // Import llama.rn dynamically
        const llama = await import('llama.rn');
        const llamaInfo = await llama.loadLlamaModelInfo(modelStoragePath);
        
        // Convert from llama.rn model info to our metadata format
        extractedMetadata = {
          ...extractedMetadata,
          architecture: llamaInfo.architecture || "unknown",
          contextLength: 2048, // Default context length
        };
        
        console.log(`[LLMManager] Extracted model metadata: ${JSON.stringify(extractedMetadata)}`);
      } catch (error) {
        console.error(`[LLMManager] Error extracting model metadata: ${error}`);
        // Continue anyway, using defaults
      }
      
      // Create the model object with combined metadata
      const model: LLM = {
        $type$: 'LLM',
        name: displayName,
        filename: originalFilename, // This must be set to avoid the "mandatory property" error
        modelType: 'local',
        active: true,
        deleted: false,
        creator: 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        lastInitialized: 0,
        usageCount: 0,
        capabilities,
        size: fileSize,
        ...extractedMetadata,
        ...metadata
      };
      
      // Make sure critical fields are never overridden
      if (!model.filename) {
        model.filename = originalFilename;
      }
      
      // Make sure name is set
      if (!model.name) {
        model.name = displayName;
      }
      
      // Final check to ensure size is present
      if (!model.size) {
        model.size = fileSize;
      }
      
      // Log complete model for debugging
      console.log(`[LLMManager] Model properties before store:`, Object.keys(model).join(', '));
      console.log(`[LLMManager] Model filename:`, model.filename);
      console.log(`[LLMManager] Model name:`, model.name);
      console.log(`[LLMManager] Model size:`, model.size);
      
      // Create settings object for this model
      const settings: LLMSettings = {
        $type$: 'LLMSettings',
        name: model.name,
        creator: model.creator,
        created: model.created,
        modified: model.modified,
        createdAt: model.createdAt || new Date().toISOString(),
        lastUsed: model.lastUsed || new Date().toISOString(),
        isLoaded: false,
        loadProgress: 0,
        llm: 'placeholder-hash', // Use a placeholder hash if not available yet
        modelPath: modelStoragePath
      };
      
      // Store settings
      this.modelSettings.set(model.name, settings);
      
      // Set up identity for the LLM (creates Person and Someone objects)
      console.log('[LLMManager] Setting up identity for LLM');
      
      // Set up identity and get personId
      const personId = await this.setupLLMWithIdentity(model);
      
      // Double check that the personId is set on the model and log it
      if (!model.personId) {
        throw new Error('Failed to set personId on model after identity setup');
      }
      
      console.log(`[LLMManager] Successfully set up identity for LLM with personId: ${model.personId}`);
      
      // Ensure we have a valid channel
      const channelInfoIdHash = await this.ensureLLMChannelExists();
      if (!channelInfoIdHash) {
        throw new Error('Failed to create channel for LLM storage');
      }
      
      // Store in channel
      await this.storeModel(model);
      
      // Store in memory cache
      this.models.set(model.name, model);
      
      // Log diagnostic info about model
      await this.createDiagnosticLog(model);
      
      // Emit events
      this.onModelsUpdated.emit();
      this.onModelUpdated.emit(model);
      
      return model;
    } catch (error) {
      console.error(`[LLMManager] Error importing file ${fileUri}:`, error);
      throw error;
    }
  }

  /**
   * Find a known model by ID
   * @param id The model ID to search for
   * @returns The matching model or undefined if not found
   */
  public findKnownModel(id: string): LLMSettings | undefined {
    // Check settings that match the ID (either match settings.name or by llm hash)
    return Array.from(this.modelSettings.values()).find(
      settings => settings.name === id || settings.llm === id
    );
  }

  /**
   * Check if a model is loaded by ID hash
   * 
   * @param modelIdOrName The ID hash of the model to check
   * @returns True if the model is loaded, false otherwise
   * @throws Error if using a deprecated lookup method with model name
   */
  public isModelLoaded(modelIdOrName: string): boolean {
    // Check if this is potentially an ID hash (64 hex characters)
    const isIdHash = /^[0-9a-f]{64}$/i.test(modelIdOrName);
    
    if (!isIdHash) {
      const errorMsg = `DEPRECATED: isModelLoaded with model name is not supported. Use ID hash instead.`;
      console.error(`[LLMManager.isModelLoaded] ${errorMsg}`);
      throw new Error(errorMsg);
    }
    
    return this.modelLoadState.get(modelIdOrName) || false;
  }

  /**
   * Retrieve channel objects using the channel manager
   * 
   * @param channelId The ID of the channel to retrieve objects from
   * @param queryOptions Additional query options
   * @returns Promise resolving to an array of channel objects
   */
  private async getChannelObjects<T = any>(
    channelId: string,
    queryOptions?: Partial<QueryOptions>
  ): Promise<ChannelObject<T>[]> {
    try {
      console.log(`[LLMManager.getChannelObjects] Retrieving objects from channel: ${channelId}`);
      
      // Prepare query parameters
      const options: QueryOptions = {
        channelId,
        orderBy: Order.Descending,
        ...(queryOptions || {})
      };
      
      // Query for objects
      let objects;
      try {
        objects = await this.channelManager.getObjects(options);
      } catch (err) {
        if (String(err).includes('missing required hash identifier')) {
          console.warn(`[LLMManager.getChannelObjects] Hash identifier error, trying alternative approach: ${err}`);
          
          // Try with more generic options
          const simpleOptions = {
            channelId
          };
          objects = await this.channelManager.getObjects(simpleOptions);
        } else {
          throw err;
        }
      }
      
      // Filter out objects without proper data structure
      const validObjects = objects.filter(obj => obj && obj.data && typeof obj.data === 'object');
      
      console.log(`[LLMManager.getChannelObjects] Retrieved ${validObjects.length} objects`);
      
      return validObjects;
    } catch (error) {
      console.error(`[LLMManager.getChannelObjects] Error retrieving channel objects:`, error);
      return [];
    }
  }

  /**
   * Get the proper storage path for a model file
   * 
   * @param filename The filename of the model
   * @returns The full path where the model should be stored
   */
  private async getModelStoragePath(filename: string): Promise<string> {
    try {
      // Get the base private storage directory
      const privateDir = await getStorageDir(STORAGE.PRIVATE);
      
      // Define models directory as a subdirectory of private
      const modelsDir = `${privateDir}/models`;
      
      // Check if models directory exists, create if missing
      const modelsDirInfo = await FileSystem.getInfoAsync(modelsDir);
      if (!modelsDirInfo.exists) {
        console.log(`[LLMManager.getModelStoragePath] Models directory doesn't exist, creating: ${modelsDir}`);
        await FileSystem.makeDirectoryAsync(modelsDir, { intermediates: true });
      }
      
      // Build the complete path
      const modelPath = `${modelsDir}/${filename}`;
      
      console.log(`[LLMManager.getModelStoragePath] Model storage path: ${modelPath}`);
      return modelPath;
    } catch (error) {
      console.error(`[LLMManager.getModelStoragePath] Error getting model storage path:`, error);
      throw new Error(`Failed to determine model storage path: ${error}`);
    }
  }

  /**
   * Add an LLM object to the channel
   * 
   * @param llm The LLM object to add
   * @returns Promise resolving to void
   */
  private async addLLMToChannel(llm: LLM): Promise<void> {
    console.log(`[LLMManager.addLLMToChannel] Adding LLM to channel: ${llm.name}`);
    
    // 1. Validate required fields
    const requiredFields = ['name', 'filename', 'creator', 'created', 'modified'];
    const missingFields = requiredFields.filter(field => !(field in llm));
    
    if (missingFields.length > 0) {
      const error = new Error(`LLM object missing required fields: ${missingFields.join(', ')}`);
      console.error(`[LLMManager.addLLMToChannel] ${error.message}`);
      throw error;
    }
    
    // 2. Ensure channel exists
    await this.ensureLLMChannelExists();
    
    // 3. Add LLM to channel
    try {
      // Store the LLM object first to get its hash
      console.log(`[LLMManager.addLLMToChannel] Storing LLM object first to get its hash`);
      await storeVersionedObject(llm);
      
      // Calculate the hash of the LLM object
      const { idHash } = await this.calculateAndStoreHashes(llm);
      console.log(`[LLMManager.addLLMToChannel] Calculated LLM hash: ${idHash}`);
      
      // Create LLMSettings object with hash reference to LLM
      const settings: LLMSettings = {
        $type$: 'LLMSettings',
        name: llm.name,
        creator: llm.creator,
        created: llm.created,
        modified: llm.modified,
        createdAt: llm.createdAt || new Date().toISOString(),
        lastUsed: llm.lastUsed || new Date().toISOString(),
        isLoaded: false,
        loadProgress: 0,
        llm: idHash, // Use the hash instead of the full object
        modelPath: await this.getModelStoragePath(llm.filename)
      };
      
      // Post to channel
      await this.channelManager.postToChannel(this._llmChannelId, settings);
      console.log(`[LLMManager.addLLMToChannel] Posted LLMSettings to channel with LLM hash: ${idHash}`);
    } catch (error) {
      console.error(`[LLMManager.addLLMToChannel] Error posting to channel:`, error);
      throw error;
    }
    
    console.log(`[LLMManager.addLLMToChannel] Successfully added LLM to channel: ${llm.name}`);
  }
  
  /**
   * Convert an LLM object to an LLMSettings object
   * 
   * @param llm The LLM object to convert
   * @returns An LLMSettings object
   */
  private async convertLLMToSettings(llm: LLM): Promise<LLMSettings> {
    console.log(`[LLMManager.convertLLMToSettings] Converting LLM to settings: ${llm.name}`);
    
    // Get existing settings if available
    const existingSettings = this.modelSettings.get(llm.name);
    
    // Calculate the hash of the LLM object
    const { idHash } = await this.calculateAndStoreHashes(llm);
    
    // Create settings object with defaults
    const settings: LLMSettings = {
      $type$: 'LLMSettings',
      name: llm.name,
      creator: llm.creator,
      created: llm.created,
      modified: llm.modified,
      createdAt: llm.createdAt || new Date().toISOString(),
      lastUsed: llm.lastUsed || new Date().toISOString(),
      isLoaded: existingSettings?.isLoaded || false,
      loadProgress: existingSettings?.loadProgress || 0,
      llm: idHash, // Use hash reference
      modelPath: existingSettings?.modelPath || await this.getModelStoragePath(llm.filename)
    };
    
    console.log(`[LLMManager.convertLLMToSettings] Created settings for LLM: ${llm.name}`);
    return settings;
  }
  
  /**
   * Emit model added event
   */
  private emitModelAdded(modelName: string): void {
    const model = this.models.get(modelName);
    if (model) {
      this.onModelImported.emit(model);
      console.log(`[LLMManager.emitModelAdded] Emitted model added event for: ${modelName}`);
    }
  }
  
  /**
   * Emit model updated event
   */
  private emitModelUpdated(modelName: string): void {
    const model = this.models.get(modelName);
    if (model) {
      this.onModelUpdated.emit(model);
      console.log(`[LLMManager.emitModelUpdated] Emitted model updated event for: ${modelName}`);
    }
  }
  
  /**
   * Emit models changed event
   */
  private emitModelsChanged(): void {
    this.onModelsUpdated.emit();
    console.log(`[LLMManager.emitModelsChanged] Emitted models changed event`);
  }

  /**
   * Get the path to a model by ID hash
   * 
   * @param modelIdHash The ID hash of the model
   * @returns The full path to the model file
   */
  public async getModelPath(modelIdHash: string): Promise<string> {
    console.log(`[LLMManager.getModelPath] Getting path for model with ID hash: ${modelIdHash}`);
    
    try {
      // First check if we have a model with this ID hash
      const models = await this.listModels();
      
      // Find the model with matching ID hash
      // Need to use await to resolve the Promise<SHA256IdHash<LLM>>
      let matchingModel: LLM | undefined;
      for (const model of models) {
        const modelHash = await calculateIdHashOfObj(model);
        const hashStr = typeof modelHash === 'string' ? modelHash : String(modelHash);
        if (hashStr === modelIdHash) {
          matchingModel = model;
          break;
        }
      }
      
      if (!matchingModel) {
        throw new Error(`Model with ID hash ${modelIdHash} not found`);
      }
      
      // If the model has a path in settings, use that
      const settings = this.modelSettings.get(matchingModel.name);
      if (settings && settings.modelPath) {
        console.log(`[LLMManager.getModelPath] Found path in settings: ${settings.modelPath}`);
        return settings.modelPath;
      }
      
      // Otherwise, calculate the path based on the filename
      if (!matchingModel.filename) {
        throw new Error(`Model ${matchingModel.name} has no filename`);
      }
      
      const modelPath = await this.getModelStoragePath(matchingModel.filename);
      console.log(`[LLMManager.getModelPath] Calculated path: ${modelPath}`);
      
      // Update the settings with the path for future use
      if (settings) {
        settings.modelPath = modelPath;
        this.modelSettings.set(matchingModel.name, settings);
      }
      
      return modelPath;
    } catch (error) {
      console.error(`[LLMManager.getModelPath] Error getting model path:`, error);
      throw error;
    }
  }

  /**
   * Ensure a model is loaded by ID hash
   * 
   * @param modelIdHash The ID hash of the model to load
   * @returns True if the model was successfully loaded or was already loaded
   */
  public async ensureModelLoaded(modelIdHash: string): Promise<boolean> {
    console.log(`[LLMManager.ensureModelLoaded] Ensuring model is loaded: ${modelIdHash}`);
    
    try {
      // Check if model is already loaded
      if (this.isModelLoaded(modelIdHash)) {
        console.log(`[LLMManager.ensureModelLoaded] Model ${modelIdHash} is already loaded`);
        return true;
      }
      
      // Find the model
      const models = await this.listModels();
      
      // Find the model with matching ID hash
      // Need to use await to resolve the Promise<SHA256IdHash<LLM>>
      let matchingModel: LLM | undefined;
      for (const model of models) {
        const modelHash = await calculateIdHashOfObj(model);
        const hashStr = typeof modelHash === 'string' ? modelHash : String(modelHash);
        if (hashStr === modelIdHash) {
          matchingModel = model;
          break;
        }
      }
      
      if (!matchingModel) {
        throw new Error(`Model with ID hash ${modelIdHash} not found`);
      }
      
      console.log(`[LLMManager.ensureModelLoaded] Found model: ${matchingModel.name}`);
      
      // Get the model path
      const modelPath = await this.getModelPath(modelIdHash);
      
      // Check if the model file exists
      const fileInfo = await FileSystem.getInfoAsync(modelPath);
      if (!fileInfo.exists) {
        throw new Error(`Model file does not exist at path: ${modelPath}`);
      }
      
      // Mark model as loaded
      this.modelLoadState.set(modelIdHash, true);
      
      // Update the model object's state
      matchingModel.modelLoaded = true;
      matchingModel.lastInitialized = Date.now();
      
      // Update the settings
      const settings = this.modelSettings.get(matchingModel.name);
      if (settings) {
        settings.isLoaded = true;
        settings.loadProgress = 100;
        this.modelSettings.set(matchingModel.name, settings);
      }
      
      // Emit model updated event
      this.onModelStateChanged.emit(matchingModel);
      
      console.log(`[LLMManager.ensureModelLoaded] Model ${matchingModel.name} loaded successfully`);
      return true;
    } catch (error) {
      console.error(`[LLMManager.ensureModelLoaded] Error loading model:`, error);
      return false;
    }
  }
}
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
  
  // Cache management
  private modelsCache: LLM[] | null = null;
  private modelsCacheTime: number = 0;
  private readonly cacheTimeToLive: number = 30000; // 30 seconds in milliseconds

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
    
    // Initialize models directory and channel during startup
    this.initialize().catch(error => {
      console.error('[LLMManager] Error during initialization:', error);
    });
  }

  /**
   * Initialize the LLMManager
   * Called during construction to set up directories and channels
   */
  private async initialize(): Promise<void> {
    console.log('[LLMManager] Initializing');
    
    try {
      // Ensure the models directory exists
      await this.ensureModelsDirectoryExists();
      
      // Make sure the LLM channel exists for persistence
      await this.ensureLLMChannelExists();
      
      // Load models from the channel
      await this.loadModelsFromChannel();
      
      // Set up event handlers
      LLMManager._modelChangedEvent.listen(() => {
        this._notifyModelChanged().catch(error => {
          console.error('[LLMManager] Error notifying model changed:', error);
        });
      });
      
      // Rebuild model paths on startup to ensure all paths use current container ID
      await this.rebuildAllModelPaths();
      
      console.log('[LLMManager] Initialization completed successfully');
    } catch (error) {
      console.error('[LLMManager] Error initializing:', error);
      throw error;
    }
  }

  /**
   * Rebuild all model paths using current app directory
   * 
   * This should be called ONCE during app startup to ensure all paths
   * are valid for the current application container.
   */
  private async rebuildModelPaths(): Promise<void> {
    console.log('[LLMManager] Rebuilding model paths for current application directory');
    
    // Clear any cached paths
    this.modelPaths.clear();
    
    // First, ensure models directory exists
    const modelsDir = await this.ensureModelsDirectoryExists();
    
    // Get all settings objects that might contain paths
    const settingsEntries = Array.from(this.modelSettings.entries());
    
    if (settingsEntries.length === 0) {
      console.log('[LLMManager] No model settings found, skipping path rebuild');
      return;
    }
    
    console.log(`[LLMManager] Rebuilding paths for ${settingsEntries.length} models`);
    
    // Count of models with paths that needed rebuilding
    let rebuiltCount = 0;
    
    // Process each model's settings
    for (const [modelName, settings] of settingsEntries) {
      if (!settings.modelPath) {
        console.log(`[LLMManager] No path for model ${modelName}, skipping`);
        continue;
      }
      
      // Extract just the filename from the stored path
      const pathParts = settings.modelPath.split('/');
      const filename = pathParts[pathParts.length - 1];
      
      if (!filename) {
        console.warn(`[LLMManager] Cannot extract filename from path for model ${modelName}: ${settings.modelPath}`);
        continue;
      }
      
      // Reconstruct path using current app's storage directory
      const newPath = `${modelsDir}/${filename}`;
      
      if (newPath !== settings.modelPath) {
        console.log(`[LLMManager] Updating path for model ${modelName}:`);
        console.log(`  Old: ${settings.modelPath}`);
        console.log(`  New: ${newPath}`);
        
        // Update the settings with the new path
        settings.modelPath = newPath;
        rebuiltCount++;
      }
    }
    
    console.log(`[LLMManager] Path rebuild complete. Updated ${rebuiltCount} model paths.`);
  }

  /**
   * Ensure the models directory exists
   */
  private async ensureModelsDirectoryExists(): Promise<string> {
    try {
      const privateDir = await getStorageDir(STORAGE.PRIVATE);
      const modelsDir = `${privateDir}/models`;
      
      // Check if directory exists
      const dirInfo = await FileSystem.getInfoAsync(modelsDir);
      
      if (!dirInfo.exists) {
        console.log('[LLMManager] Creating models directory:', modelsDir);
        await FileSystem.makeDirectoryAsync(modelsDir, { intermediates: true });
      } else {
        console.log('[LLMManager] Models directory already exists:', modelsDir);
      }
      
      return modelsDir;
    } catch (error) {
      console.error('[LLMManager] Failed to create models directory:', error);
      throw error;
    }
  }

  /**
   * Load models from the channel
   * @returns Promise with array of loaded LLM objects
   */
  private async loadModelsFromChannel(): Promise<LLM[]> {
    console.log('[LLMManager] Loading models from channel');
    
    try {
      // Get all objects from the channel
      const objects = await this.getChannelObjects(this._llmChannelId);
      
      // Filter for LLM objects
      const llmObjects = objects.filter((obj: any) => 
        obj.data && obj.data.$type$ === 'LLM'
      ).map(obj => obj.data as LLM);
      
      console.log(`[LLMManager] Found ${llmObjects.length} LLM objects in channel`);
      
      // Clear existing models to avoid stale data
      this.models.clear();
      
      // Process each LLM object
      for (const model of llmObjects) {
        // Skip deleted models
        if (model.deleted) continue;
        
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
      const modelList = Array.from(this.models.values());
      console.log(`[LLMManager] Models loaded successfully: ${modelList.length} unique models`);
      return modelList;
    } catch (error) {
      console.error('[LLMManager] Error loading models from channel:', error);
      throw error;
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
   * List all available models (cached version)
   * 
   * This method returns models from cache if available and not expired.
   * Otherwise, it fetches models from storage.
   */
  public async cachedListModels(): Promise<LLM[]> {
    // Check if cache is valid
    const now = Date.now();
    if (this.modelsCache && (now - this.modelsCacheTime < this.cacheTimeToLive)) {
      console.log(`[LLMManager.cachedListModels] Returning ${this.modelsCache.length} models from cache`);
      return this.modelsCache;
    }
    
    // Cache is invalid or missing, fetch fresh data
    return this.listModels();
  }

  /**
   * Invalidate the models cache
   * This should be called whenever models are added, removed, or updated
   */
  public invalidateCache(): void {
    console.log(`[LLMManager.invalidateCache] Invalidating models cache`);
    this.modelsCache = null;
    this.modelsCacheTime = 0;
  }

  /**
   * List all available models
   */
  public async listModels(): Promise<LLM[]> {
    // Check if we have a valid cache
    if (this.modelsCache !== null && 
        (Date.now() - this.modelsCacheTime) < this.cacheTimeToLive) {
      // Use cached results instead of performing expensive lookups again
      console.log(`[LLMManager.listModels] Using cached models (${this.modelsCache.length})`);
      return this.modelsCache;
    }
    
    console.log(`[LLMManager.listModels] Cache invalid or expired, retrieving models from channel`);
    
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
        // Update cache with empty array
        this.modelsCache = [];
        this.modelsCacheTime = Date.now();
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
      
      // Update cache with fresh results
      this.modelsCache = models;
      this.modelsCacheTime = Date.now();
      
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
   * Store a model in the collection
   */
  public async storeModel(
    llm: LLM, 
    options: { skipValidation?: boolean; skipEmit?: boolean; } = {}
  ): Promise<LLM | null> {
    try {
      // Validate if required
      if (!options.skipValidation) {
        const validation = this.validateLLMObject(llm);
        if (!validation.isValid) {
          console.error(`[LLMManager.storeModel] Invalid LLM object: ${validation.issues.join(', ')}`);
          return null;
        }
      }
      
      // Store/update in memory map
      this.models.set(llm.name, llm);
      
      // Invalidate cache since a model changed
      this.invalidateCache();
      
      // Emit updated event
      if (!options.skipEmit) {
        this.emitModelUpdated(llm.name);
      }
      
      return llm;
    } catch (error) {
      console.error(`[LLMManager.storeModel] Error storing model:`, error);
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
      
      // Remove from memory cache
      this.models.delete(modelId);
      this.modelLoadState.delete(modelId);
      this.modelPaths.delete(modelId);
      
      // Invalidate cache
      this.invalidateCache();
      
      // Emit model removed event
      this.onModelRemoved.emit(modelId);
      
      debug('[LLMManager.deleteModel] Model deleted successfully');
      return true;
    } catch (error) {
      debug('[LLMManager.deleteModel] Error deleting model:', error);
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
   * Import an LLM model from a file
   */
  public async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM> {
    try {
      console.log(`[LLMManager.importFromFile] Importing model from ${fileUri}`);
      
      // Get the filename from the URL
      const filename = getFilename(fileUri);
      const nameWithoutExt = getNameWithoutExtension(filename);
      
      // Ensure the models directory exists
      const modelsDir = await this.ensureModelsDirectoryExists();
      
      // Copy the file to the models directory
      const destPath = `${modelsDir}/${filename}`;
      console.log(`[LLMManager.importFromFile] Copying file to ${destPath}`);
      
      // Copy the file
      await FileSystem.copyAsync({
        from: fileUri,
        to: destPath
      });
      
      // Now that we have copied the file, extract model features using llama.rn
      console.log(`[LLMManager.importFromFile] Extracting model features from ${destPath}`);
      let modelInfo = {
        architecture: 'unknown',
        contextLength: 2048,
        quantization: 'unknown',
        parameters: 0
      };
      
      try {
        // Try to get model info using llama.rn
        const { loadLlamaModelInfo } = await import('llama.rn');
        if (typeof loadLlamaModelInfo === 'function') {
          const cleanPath = destPath.replace(/^file:\/\/|^file:/i, '');
          modelInfo = await loadLlamaModelInfo(cleanPath);
          console.log(`[LLMManager.importFromFile] Model info extracted: ${JSON.stringify(modelInfo)}`);
        }
      } catch (infoError) {
        console.warn(`[LLMManager.importFromFile] Could not extract model info: ${infoError}`);
        // Continue with default values
      }
      
      // Get file size
      let size = metadata.size || 0;
      try {
        const fileInfo = await FileSystem.getInfoAsync(destPath);
        if (fileInfo.exists && fileInfo.size) {
          size = fileInfo.size;
        }
      } catch (e) {
        console.warn(`[LLMManager.importFromFile] Failed to get file size: ${e}`);
      }
      
      // Create a new LLM object with ONLY the properties defined in the LLMRecipe
      const newLLM: LLM = {
        $type$: 'LLM',
        name: metadata.name || nameWithoutExt,
        filename: filename,
        modelType: 'local',
        creator: 'user',
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        active: metadata.active !== undefined ? metadata.active : true,
        deleted: metadata.deleted || false,
        size: size,
        usageCount: 0,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        // Include model features we extracted
        architecture: modelInfo.architecture,
        contextLength: modelInfo.contextLength,
        quantization: modelInfo.quantization
      };
      
      // Check if model exists in ChannelManager and add if needed
      console.log(`[LLMManager.importFromFile] Adding model to channel`);
      await this.addLLMToChannel(newLLM);
      
      // Add an identity for this model
      const personId = await this.setupLLMWithIdentity(newLLM);
      if (personId) {
        console.log(`[LLMManager.importFromFile] Created person for model: ${personId}`);
        newLLM.personId = personId.toString();
      }
      
      // Store the model
      this.models.set(newLLM.name, newLLM);
      
      // Save modelPath in LLMSettings (not in the LLM object)
      try {
        const { idHash } = await this.calculateAndStoreHashes(newLLM);
        const settings: LLMSettings = {
          $type$: 'LLMSettings',
          name: newLLM.name,
          creator: newLLM.creator,
          created: newLLM.created,
          modified: newLLM.modified,
          createdAt: newLLM.createdAt,
          lastUsed: newLLM.lastUsed,
          isLoaded: false,
          loadProgress: 0,
          llm: idHash,
          modelPath: destPath
        };
        await this.channelManager.postToChannel(this._llmChannelId, settings);
        console.log(`[LLMManager.importFromFile] Added modelPath to LLMSettings`);
      } catch (settingsError) {
        console.error(`[LLMManager.importFromFile] Error storing settings: ${settingsError}`);
      }
      
      // Invalidate cache
      this.invalidateCache();
      
      // Emit model imported event
      this.onModelImported.emit(newLLM);
      LLMManager._modelImportedEvent.emit(newLLM);
      
      console.log(`[LLMManager.importFromFile] Model imported successfully: ${newLLM.name}`);
      
      return newLLM;
    } catch (error) {
      console.error(`[LLMManager.importFromFile] Error importing model:`, error);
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
   * Get the path to a model by ID hash (uses cache when possible)
   * 
   * @param modelIdHash The ID hash of the model
   * @returns The full path to the model file
   */
  public async getModelPath(modelIdHash: string): Promise<string> {
    console.log(`[LLMManager.getModelPath] Getting path for model with ID hash: ${modelIdHash}`);
    
    // First check if we have a cached path
    if (this.modelPaths.has(modelIdHash)) {
      const cachedPath = this.modelPaths.get(modelIdHash)!;
      
      // Verify the cached path exists
      try {
        const fileInfo = await FileSystem.getInfoAsync(cachedPath);
        if (fileInfo.exists) {
          return cachedPath;
        }
        console.log(`[LLMManager.getModelPath] Cached path invalid, will reconstruct: ${cachedPath}`);
      } catch (err) {
        console.warn(`[LLMManager.getModelPath] Error checking cached path: ${err}`);
      }
      
      // Path doesn't exist - container ID likely changed, clear from cache
      this.modelPaths.delete(modelIdHash);
    }
    
    // Find the model with this ID hash
    const matchingModel = await this.getModelByIdHash(modelIdHash);
    if (!matchingModel) {
      throw new Error(`Model with ID hash ${modelIdHash} not found`);
    }
    
    // Get settings for this model
    const settings = this.modelSettings.get(matchingModel.name);
    if (!settings) {
      throw new Error(`No settings found for model: ${matchingModel.name}`);
    }
    
    if (!settings.modelPath) {
      throw new Error(`No path configured for model: ${matchingModel.name}`);
    }
    
    // Try the stored path first
    try {
      const fileInfo = await FileSystem.getInfoAsync(settings.modelPath);
      if (fileInfo.exists) {
        // Cache the valid path
        this.modelPaths.set(modelIdHash, settings.modelPath);
        return settings.modelPath;
      }
      console.log(`[LLMManager.getModelPath] Stored path invalid, will reconstruct: ${settings.modelPath}`);
    } catch (err) {
      console.warn(`[LLMManager.getModelPath] Error checking stored path: ${err}`);
    }
    
    // Path doesn't exist - get just the filename and reconstruct path with current app directory
    const pathParts = settings.modelPath.split('/');
    const filename = pathParts[pathParts.length - 1];
    
    if (!filename) {
      throw new Error(`Cannot extract filename from path: ${settings.modelPath}`);
    }
    
    // Get the models directory
    const modelsDir = await this.ensureModelsDirectoryExists();
    const newPath = `${modelsDir}/${filename}`;
    
    console.log(`[LLMManager.getModelPath] Reconstructed path: ${newPath}`);
    
    // Check if the file exists at the new path
    const newFileInfo = await FileSystem.getInfoAsync(newPath);
    if (!newFileInfo.exists) {
      throw new Error(`Model file does not exist at reconstructed path: ${newPath}`);
    }
    
    // Update settings with new path
    settings.modelPath = newPath;
    
    // Cache the valid path
    this.modelPaths.set(modelIdHash, newPath);
    
    console.log(`[LLMManager.getModelPath] Updated path for model: ${matchingModel.name}`);
    return newPath;
  }

  /**
   * Get the storage path for a model file
   * 
   * @param filename The filename of the model
   * @returns The full path where the model should be stored
   */
  private async getModelStoragePath(filename: string): Promise<string> {
    try {
      // Get or create models directory
      const modelsDir = await this.ensureModelsDirectoryExists();
      
      // Build the complete path
      const modelPath = `${modelsDir}/${filename}`;
      
      // Log clear information about the result
      console.log(`[LLMManager.getModelStoragePath] Model path: ${modelPath}`);
      
      return modelPath;
    } catch (error) {
      console.error(`[LLMManager.getModelStoragePath] Error getting model storage path:`, error);
      throw error;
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
    const requiredFields = ['name', 'filename', 'creator', 'created', 'modified', 'modelType'];
    const missingFields = requiredFields.filter(field => !(field in llm));
    
    if (missingFields.length > 0) {
      const error = new Error(`LLM object missing required fields: ${missingFields.join(', ')}`);
      console.error(`[LLMManager.addLLMToChannel] ${error.message}`);
      throw error;
    }
    
    // 2. Ensure channel exists
    await this.ensureLLMChannelExists();
    
    // 3. Create a clean LLM object with only properties defined in the recipe
    const cleanLLM: LLM = {
      $type$: 'LLM',
      name: llm.name,
      filename: llm.filename,
      modelType: llm.modelType,
      active: llm.active,
      deleted: llm.deleted,
      creator: llm.creator,
      created: llm.created,
      modified: llm.modified,
      createdAt: llm.createdAt,
      lastUsed: llm.lastUsed,
      size: llm.size,
      capabilities: llm.capabilities,
      lastInitialized: llm.lastInitialized,
      usageCount: llm.usageCount
    };
    
    // Add optional properties only if they exist in the source object
    if (llm.personId) cleanLLM.personId = llm.personId;
    if (llm.temperature) cleanLLM.temperature = llm.temperature;
    if (llm.maxTokens) cleanLLM.maxTokens = llm.maxTokens;
    if (llm.contextSize) cleanLLM.contextSize = llm.contextSize;
    if (llm.batchSize) cleanLLM.batchSize = llm.batchSize;
    if (llm.threads) cleanLLM.threads = llm.threads;
    if (llm.mirostat) cleanLLM.mirostat = llm.mirostat;
    if (llm.topK) cleanLLM.topK = llm.topK;
    if (llm.topP) cleanLLM.topP = llm.topP;
    if (llm.architecture) cleanLLM.architecture = llm.architecture;
    if (llm.contextLength) cleanLLM.contextLength = llm.contextLength;
    if (llm.quantization) cleanLLM.quantization = llm.quantization;
    if (llm.checksum) cleanLLM.checksum = llm.checksum;
    if (llm.provider) cleanLLM.provider = llm.provider;
    if (llm.modelLoaded) cleanLLM.modelLoaded = llm.modelLoaded;
    
    // 4. Add LLM to channel
    try {
      // Store the LLM object
      console.log(`[LLMManager.addLLMToChannel] Storing LLM object`);
      await storeVersionedObject(cleanLLM);
      
      // Calculate the hash of the LLM object
      const { idHash } = await this.calculateAndStoreHashes(cleanLLM);
      console.log(`[LLMManager.addLLMToChannel] Calculated LLM hash: ${idHash}`);
      
      console.log(`[LLMManager.addLLMToChannel] Successfully added LLM to storage: ${llm.name}`);
    } catch (error) {
      console.error(`[LLMManager.addLLMToChannel] Error storing LLM:`, error);
      throw error;
    }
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
    // Invalidate the cache when models change
    this.invalidateCache();
    
    if (this.onModelsUpdated) {
      this.onModelsUpdated.emit();
    }
    
    // Also emit the static event
    if (LLMManager._modelChangedEvent) {
      LLMManager._modelChangedEvent.emit();
    }
  }

  /**
   * Get model by ID hash (uses cache when possible)
   * 
   * @param modelIdHash The ID hash of the model
   * @returns The model with the given ID hash, or undefined if not found
   */
  public async getModelByIdHash(modelIdHash: string): Promise<LLM | undefined> {
    // First try to get from cache
    const models = await this.cachedListModels();
    
    // Find model with matching hash
    for (const model of models) {
      const modelHash = await calculateIdHashOfObj(model);
      const hashStr = typeof modelHash === 'string' ? modelHash : String(modelHash);
      if (hashStr === modelIdHash) {
        return model;
      }
    }
    
    return undefined;
  }

  /**
   * Ensure a model is loaded by ID hash
   * 
   * @param modelIdHash The ID hash of the model to load
   * @returns True if the model was successfully loaded or was already loaded
   */
  public async ensureModelLoaded(modelIdHash: string): Promise<boolean> {
    console.log(`[LLMManager.ensureModelLoaded] Ensuring model is loaded: ${modelIdHash}`);
    
    // Check if model is already loaded
    if (this.isModelLoaded(modelIdHash)) {
      return true;
    }
    
    // Find the model
    const matchingModel = await this.getModelByIdHash(modelIdHash);
    if (!matchingModel) {
      throw new Error(`Model with ID hash ${modelIdHash} not found`);
    }
    
    // Get the model path - this will throw if file doesn't exist
    const modelPath = await this.getModelPath(modelIdHash);
    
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
    
    return true;
  }

  /**
   * Rebuild all model paths
   * 
   * Used when the app container directory changes (after reinstall, simulator reset, etc.)
   * This ensures all model paths are reconstructed using the current app's document directory.
   */
  public async rebuildAllModelPaths(): Promise<void> {
    console.log('[LLMManager] Rebuilding all model paths');
    
    // Clear the path cache
    this.modelPaths.clear();
    
    // Get all models
    const models = await this.cachedListModels();
    
    // Process each model
    for (const model of models) {
      try {
        // Get the model's ID hash
        const { idHash } = await this.calculateAndStoreHashes(model);
        
        // Skip models without a filename
        if (!model.filename) {
          console.warn(`[LLMManager] Model ${model.name} has no filename, skipping path rebuild`);
          continue;
        }
        
        // Get the settings
        const settings = this.modelSettings.get(model.name);
        if (!settings) {
          console.warn(`[LLMManager] No settings found for model ${model.name}, skipping path rebuild`);
          continue;
        }
        
        // Reconstruct the path
        const newPath = await this.getModelStoragePath(model.filename);
        
        // Check if the file exists at this path
        const fileInfo = await FileSystem.getInfoAsync(newPath);
        if (fileInfo.exists) {
          // Update the path
          settings.modelPath = newPath;
          this.modelPaths.set(idHash, newPath);
          console.log(`[LLMManager] Rebuilt path for model ${model.name}: ${newPath}`);
        } else {
          console.warn(`[LLMManager] Model file not found at rebuilt path: ${newPath}`);
        }
      } catch (error) {
        console.error(`[LLMManager] Error rebuilding path for model ${model.name}:`, error);
      }
    }
    
    console.log(`[LLMManager] Path rebuild completed for ${this.modelPaths.size} models`);
  }
}
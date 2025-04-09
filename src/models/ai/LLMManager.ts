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
import { getPersonIdForLLM, normalizeModelNameToEmail, getOrCreateSomeoneForLLM } from '../../utils/contactUtils';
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
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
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
  private models: Map<string, LLM> = new Map();
  private modelPaths: Map<string, string> = new Map();
  private modelLoadState: Map<string, boolean> = new Map();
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
   * Emits the model object, its ID hash, and its full version hash
   */
  public readonly onModelImported = new OEvent<(model: LLM, idHash: SHA256IdHash<LLM>, fullHash: SHA256Hash<LLM>) => void>();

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

  // Map to store model ID to name
  private modelIdToNameMap = new Map<string, string>();

  // Add cache timestamp property
  private _cacheTimestamp = 0;

  // Reference to AIAssistantModel for creating contacts
  public aiAssistantModel: any;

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
      
      // No need to set up a listener that triggers itself
      console.log('[LLMManager] Initialization: skipping recursive event listener setup');
      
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
        const { idHash } = await this.calculateHashes(model);
        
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
   * This method should only be called directly, not from event handlers
   * @private
   */
  private async _notifyModelChanged(): Promise<void> {
    try {
      // Emit the instance-specific event only
      // We use onModelsUpdated instead of the static event to avoid loops
      if (this.onModelsUpdated) {
        console.log('[LLMManager] Notifying listeners of model changes via instance event');
        this.onModelsUpdated.emit();
      }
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
   * Helper method to ensure AI contacts are created for LLM models
   * This ensures that even if leuteModel wasn't available during import,
   * contacts will be created when needed.
   */
  public async ensureContactsForModels(): Promise<void> {
    try {
      // Check if we have access to AIAssistantModel
      if (this.aiAssistantModel) {
        const models = Array.from(this.models.values());
        console.log(`[LLMManager] Ensuring contacts exist for ${models.length} models`);
        
        // Use AIAssistantModel's dedicated method to create contacts
        await this.aiAssistantModel.createContactsForModels(models);
      } else {
        console.warn('[LLMManager] Cannot ensure contacts - AIAssistantModel not available');
      }
    } catch (error) {
      console.error('[LLMManager] Error ensuring contacts for models:', error);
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
      
      // Try to check if channel exists by querying it
      let channelExists = false;
      try {
        // Use getObjects to check if channel exists
        const objects = await this.channelManager.getObjects({
          channelId
        });
        // If we got here, channel exists
        channelExists = true;
        console.log(`[LLMManager] Channel ${channelId} exists`);
      } catch (error) {
        // Channel doesn't exist if getObjects throws
        console.log(`[LLMManager] Channel ${channelId} doesn't exist, will create it`);
        channelExists = false;
      }
      
      // If channel already exists, we need a different approach to get the info hash
      if (channelExists) {
        console.log('[LLMManager] Using createChannel with existing channel name to get infoIdHash');
        try {
          // createChannel with an existing channel ID returns the infoIdHash
          const infoIdHash = await this.channelManager.createChannel(channelId, owner);
          if (infoIdHash) {
            console.log(`[LLMManager] Retrieved channel info ID hash: ${infoIdHash}`);
            this._cachedChannelInfoHash = infoIdHash;
            return infoIdHash;
          }
        } catch (e) {
          console.warn('[LLMManager] Error in channel info retrieval:', e);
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
      
      // Configure channel properties if needed
      try {
        this.channelManager.setChannelSettingsMaxSize(infoIdHash, 10 * 1024 * 1024); // 10MB limit
        this.channelManager.setChannelSettingsAppendSenderProfile(infoIdHash, false);
        this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(infoIdHash, false);
      } catch (error) {
        console.warn('[LLMManager] Error configuring channel settings:', error);
      }
      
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
   * 
   * This method retrieves all available models from the storage system and returns
   * an array of LLM model objects.
   * 
   * @returns Array of LLM model objects
   */
  public async listModels(): Promise<LLM[]> {
    const now = Date.now();
    if (now - this._cacheTimestamp < this.cacheTimeToLive) {
      // Return from cache if still valid
      const cachedModels = Array.from(this.models.values());
      console.log(`[LLMManager.listModels] Using cached models (${cachedModels.length})`);
      return cachedModels;
    }

    console.log(`[LLMManager.listModels] Cache invalid or expired, retrieving models`);
    
    try {
      await this.ensureLLMChannelExists();
      
      // Get LLM objects with correct query params
      const llmObjects = await this.getChannelObjects(this._llmChannelId, { type: 'LLM' });
      console.log(`[LLMManager] Retrieved ${llmObjects.length} LLM objects from channel`);
      
      // Get LLMSettings objects with correct query params
      const settingsObjects = await this.getChannelObjects(this._llmChannelId, { type: 'LLMSettings' });
      console.log(`[LLMManager] Retrieved ${settingsObjects.length} LLMSettings objects from channel`);
      
      // Process the objects using our new method
      await this.processChannelObjects(llmObjects, settingsObjects);
      
      // Update the cache timestamp
      this._cacheTimestamp = Date.now();
      
      // Convert the map to an array
      const modelArray = Array.from(this.models.values());
      console.log(`[LLMManager.listModels] Returning ${modelArray.length} models`);
      
      if (modelArray.length > 0) {
        console.log(`[LLMManager.listModels] Model names: ${modelArray.map(m => m.name).join(', ')}`);
      }
      
      return modelArray;
    } catch (error) {
      console.error(`[LLMManager] Error listing models:`, error);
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
   * Store a model in the channel
   * Creates a clean copy of the model without properties not defined in the Recipe
   * Only stores metadata, not the actual model file
   * 
   * @param model The model to store
   * @param options Options for storing the model
   * @returns Promise that resolves when the model is stored
   */
  private async storeModel(model: LLM, options: { skipEmit?: boolean } = {}): Promise<void> {
    console.log(`[LLMManager.storeModel] Entered with model.creator: '${model?.creator}', personId: '${model?.personId}'`);
    try {
      // --- Post Original LLM Metadata --- 
      // Trust channelManager to handle properties based on the 'LLM' Recipe
      console.log(`[LLMManager.storeModel] Posting original LLM object with creator: '${model?.creator}', personId: '${model?.personId}'`);
      await this.channelManager.postToChannel(this._llmChannelId, model); 
      
      // --- Create and Post LLMSettings --- 
      const settings = await this.convertLLMToSettings(model); // Still need settings
      console.log(`[LLMManager.storeModel] Posting settings for ${settings.name}`);
      await this.channelManager.postToChannel(this._llmChannelId, settings);

      // --- Update Internal State --- 
      this.models.set(model.name, model); 
      this.modelSettings.set(model.name, settings);
      
      // --- Emit Events --- 
      if (!options.skipEmit) {
        this.emitModelUpdated(model.name); 
        this.emitModelsChanged(); 
      }
    } catch (error) {
      console.error(`[LLMManager.storeModel] Error storing model/settings:`, error);
      throw error;
    }
  }
  
  /**
   * Validate that an LLM object has all required properties
   * 
   * @param model The LLM object to validate
   * @returns An object with isValid flag and issues array
   */
  private validateLLMObject(model: any, context: string = 'validation'): { isValid: boolean; issues: string[] } {
    // Validation removed as requested
    return { isValid: true, issues: [] };
  }
  
  /**
   * Calculate ID and full hash for an LLM model
   * This method calculates the ID hash and full hash for an LLM model
   * but does NOT modify the model object with its hash as that would break
   * content-addressability principles.
   * 
   * @param model LLM model to calculate hashes for
   * @returns Object containing ID and full hash
   */
  public async calculateHashes(model: LLM): Promise<{
    idHash: SHA256IdHash<LLM>;
    fullHash: SHA256Hash<LLM>;
  }> {
    // Calculate the hashes
    const idHash = await calculateIdHashOfObj(model) as SHA256IdHash<LLM>;
    const fullHash = await calculateHashOfObj(model);
    
    // Store the hashes in our lookup map without modifying the model
    this.objectHashes.set(model.name, {
      idHash,
      hash: fullHash
    });
    
    return { idHash, fullHash };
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
        const hashes = await this.calculateHashes(model);
        idHash = hashes.idHash;
        hash = hashes.fullHash; // Use fullHash, not hash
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
    // Validation removed as requested - always return true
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
   * Setup identity for an LLM
   * @param llm The LLM model to setup identity for
   * @returns The personId created for this LLM
   */
  private async setupLLMWithIdentity(llm: LLM): Promise<string | undefined> {
    try {
      debugLog(`Setting up identity for LLM ${llm.name}`);
      
      // Get LeuteModel
      const leuteModel = this.leuteModel;
      if (!leuteModel) {
        throw new Error('LeuteModel not available');
      }
      
      // Get a Person ID for the LLM
      const personId = await getPersonIdForLLM(llm.name);
      if (!personId) {
        throw new Error(`Could not get personId for LLM ${llm.name}`);
      }
      
      debugLog(`Got Person ID ${personId} for LLM ${llm.name}`);
      
      // Use getOrCreateSomeoneForLLM to get or create the Someone
      // This ensures a consistent Someone ID for the same Person ID
      const appModelForLLM = {
        leuteModel: this.leuteModel,
        llmManager: this
      };
      const someone = await getOrCreateSomeoneForLLM(llm.name, appModelForLLM);
      if (!someone?.idHash) {
        throw new Error(`Failed to create Someone for LLM ${llm.name}`);
      }
      
      debugLog(`Got Someone with ID ${someone.idHash} for LLM ${llm.name}`);
      
      // Ensure the Someone is in contacts - use a more robust comparison
      const others = await leuteModel.others();
      const someoneIdHashStr = someone.idHash.toString();
      const alreadyInContacts = others.some(contact => {
        // Try different representations of the ID hash
        const contactIdHash = contact.idHash?.toString();
        // Use safe type checking for personId property which might not be in the type definition
        const contactPersonId = (contact as any).personId?.toString();
        return contactIdHash === someoneIdHashStr || 
               contactPersonId === personId.toString();
      });
      
      if (!alreadyInContacts) {
        debugLog(`Adding Someone ${someone.idHash} to contacts`);
        await leuteModel.addSomeoneElse(someone.idHash);
      } else {
        debugLog(`Someone ${someone.idHash} already in contacts`);
      }
      
      // Set the personId on the model and return
      llm.personId = personId;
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
    console.log(`[LLMManager.importFromFile] Importing model from ${fileUri}`);
    
    const filename = getFilename(fileUri);
    const name = metadata.name || getNameWithoutExtension(filename);
    
    try {
      // --- Get Creator Identifier (String) ---
      let creatorIdentifier: string | undefined;
      if (this.leuteModel) {
        try {
          // DIRECTLY get the Person ID hash
          const creatorIdHash = await this.leuteModel.myMainIdentity();
          
          // Validate and convert to string
          if (creatorIdHash && typeof creatorIdHash === 'string' && creatorIdHash.length === 64) {
             creatorIdentifier = creatorIdHash.toString(); 
             console.log(`[LLMManager.importFromFile] Using Person ID hash string as creator: ${creatorIdentifier}`);
          } else {
             // Throw immediately if ID hash is invalid or missing
             console.error("[LLMManager.importFromFile] Failed to get a valid user Person ID hash.");
             throw new Error("Failed to get a valid user Person ID hash.");
          }
        } catch (error) {
          // Log and re-throw error from myMainIdentity() or validation
          console.error(`[LLMManager.importFromFile] Error getting user Person ID hash: ${error}`);
          throw new Error(`Error obtaining creator Person ID: ${error instanceof Error ? error.message : String(error)}`);
        }
      } else {
           // Throw immediately if LeuteModel is unavailable
           console.error("[LLMManager.importFromFile] LeuteModel not available, cannot determine creator.");
           throw new Error("LeuteModel not available to determine creator.");
      }
      // --- Creator Identifier is now guaranteed to be a valid string --- 

      // CRITICAL CHECK can be removed as we throw earlier if invalid
      /* 
      if (!creatorIdentifier || typeof creatorIdentifier !== 'string' || creatorIdentifier.length === 0) {
        console.error(`[LLMManager.importFromFile] Creator identifier (Person ID hash string) is mandatory but could not be obtained.`);
        throw new Error('Creator identifier (Person ID hash string) could not be obtained.');
      }
      */
      console.log(`[LLMManager.importFromFile] Creator identifier confirmed as string: '${creatorIdentifier}'`);
      
      // Ensure models directory exists
      const modelsDir = await this.ensureModelsDirectoryExists();
      
      // Build destination path
      const destPath = await this.getModelStoragePath(filename);
      
      console.log(`[LLMManager.importFromFile] Checking destination: ${destPath}`);
      
      // Check if file already exists using expo-file-system
      const currentFileInfo = await FileSystem.getInfoAsync(destPath, { size: true });
      
      if (!currentFileInfo.exists) {
        console.log(`[LLMManager.importFromFile] Copying file to ${destPath}`);
        // Copy file using expo-file-system
        await FileSystem.copyAsync({
          from: fileUri,
          to: destPath
        });
        console.log(`[LLMManager.importFromFile] File copied successfully`);
      } else {
        console.log(`[LLMManager.importFromFile] File already exists at destination, skipping copy`);
      }

      // Extract model features/metadata
      console.log(`[LLMManager.importFromFile] Extracting model features from ${destPath}`);
      const modelFeatures = await this.extractModelMetadata(destPath);
      console.log(`[LLMManager.importFromFile] Model info extracted:`, modelFeatures);
      
      // Get file size using expo-file-system stat result, handle case where file doesn't exist initially
      const fileSize = currentFileInfo.exists ? (currentFileInfo as FileSystem.FileInfo & { size: number }).size : 0;
      
      // Create the full LLM object
      const newLLM: LLM = {
        $type$: 'LLM',
        name,
        filename,
        modelType: 'local',
        creator: creatorIdentifier,
        created: Date.now(),
        modified: Date.now(),
        createdAt: new Date().toISOString(),
        lastUsed: new Date().toISOString(),
        active: metadata.active !== undefined ? metadata.active : true, 
        deleted: metadata.deleted || false,
        size: metadata.size || fileSize || 0,
        usageCount: 0,
        lastInitialized: 0,
        capabilities: ['chat', 'inference'],
        ...modelFeatures,
        ...metadata 
      };
      
      // --- Set Person ID --- 
      console.log(`[LLMManager.importFromFile] newLLM.creator before setupModelPersonIdReference: '${newLLM.creator}'`);
      await this.setupModelPersonIdReference(newLLM); // Sets newLLM.personId
      console.log(`[LLMManager.importFromFile] newLLM.personId after setup: '${newLLM.personId}'`);

      // --- Calculate Hashes --- 
      console.log(`[LLMManager.importFromFile] Calculating hashes for newLLM...`);
      const { idHash, fullHash } = await this.calculateHashes(newLLM);
      console.log(`[LLMManager.importFromFile] Calculated idHash: ${idHash}, fullHash: ${fullHash}`);
            
      // --- Store Path --- 
      this.modelPaths.set(idHash, destPath);
      
      // --- Store Model and Settings (ONCE) --- 
      console.log(`[LLMManager.importFromFile] Storing model and settings...`);
      await this.storeModel(newLLM); 
      
      console.log(`[LLMManager.importFromFile] Model imported successfully: ${newLLM.name}`);
      // Emit the object, idHash, and fullHash
      this.onModelImported.emit(newLLM, idHash, fullHash);
      
      // Create a contact for this model if possible
      try {
        if (this.aiAssistantModel) {
          console.log(`[LLMManager.importFromFile] Creating contact for imported model ${newLLM.name}`);
          await this.aiAssistantModel.createContactsForModels([newLLM]);
        } else {
          console.warn(`[LLMManager.importFromFile] AIAssistantModel not available, scheduling contact creation later`);
          // We'll handle this during ensureContactsForModels
        }
      } catch (contactError) {
        console.error(`[LLMManager.importFromFile] Error creating contact for ${newLLM.name}:`, contactError);
        // Continue anyway, this is not fatal
      }
      
      return newLLM;
    } catch (error) {
      // Log the specific error before rethrowing or handling
      if (error instanceof Error) {
        console.error(`[LLMManager.importFromFile] Error during import for ${fileUri}:`, error.message);
        console.error(error.stack);
      } else {
        console.error(`[LLMManager.importFromFile] Unknown error during import for ${fileUri}:`, error);
      }
      // Re-throw the original error to allow calling code to handle it if necessary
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
      
      // Get owner ID for consistent usage across operations
      let owner: SHA256IdHash<Person> | null = null;
      if (this.leuteModel) {
        try {
          owner = await this.leuteModel.myMainIdentity();
          console.log(`[LLMManager.getChannelObjects] Using owner ID for channel query: ${owner}`);
        } catch (e) {
          console.warn('[LLMManager.getChannelObjects] Could not get owner ID for query:', e);
        }
      }
      
      // Prepare query parameters
      const options: QueryOptions = {
        channelId,
        orderBy: Order.Descending,
        owner, // CRITICAL: Include the owner for consistent channel operations
        ...(queryOptions || {})
      };
      
      console.log(`[LLMManager.getChannelObjects] Query options:`, JSON.stringify(options, null, 2));
      
      // Query for objects
      let objects;
      try {
        objects = await this.channelManager.getObjects(options);
      } catch (err) {
        if (String(err).includes('missing required hash identifier')) {
          console.warn(`[LLMManager.getChannelObjects] Hash identifier error, trying alternative approach: ${err}`);
          
          // Try with more generic options but still include owner
          const simpleOptions = {
            channelId,
            owner // Keep owner consistent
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
   * Convert an LLM object to an LLMSettings object
   * 
   * @param llm The LLM object to convert
   * @returns An LLMSettings object
   */
  private async convertLLMToSettings(llm: LLM): Promise<LLMSettings> {
    console.log(`[LLMManager.convertLLMToSettings] Converting LLM to settings: ${llm.name}`);
    const existingSettings = this.modelSettings.get(llm.name);
    const { idHash } = await this.calculateHashes(llm);
    
    const settings: LLMSettings = {
      $type$: 'LLMSettings',
      name: llm.name,
      creator: llm.creator, 
      created: llm.created,
      modified: llm.modified || Date.now(),
      createdAt: llm.createdAt || new Date().toISOString(),
      lastUsed: llm.lastUsed || new Date().toISOString(),
      isLoaded: existingSettings?.isLoaded || false,
      loadProgress: existingSettings?.loadProgress || 0,
      llm: idHash,
      modelPath: existingSettings?.modelPath || await this.getModelStoragePath(llm.filename),
      temperature: existingSettings?.temperature ?? llm.temperature,
      threads: existingSettings?.threads ?? llm.threads,
      nGpuLayers: existingSettings?.nGpuLayers ?? llm.nGpuLayers,
      batchSize: existingSettings?.batchSize ?? llm.batchSize,
      maxTokens: existingSettings?.maxTokens ?? llm.maxTokens
    };
    
    console.log(`[LLMManager.convertLLMToSettings] Created settings for LLM: ${llm.name}`);
    return settings;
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
    
    // Don't recursively emit the static event - this causes an infinite loop
    // We're already handling the local instance notification
  }

  /**
   * Get model by ID hash (uses cache when possible)
   * 
   * @param modelIdHash The ID hash of the model
   * @returns The model with the given ID hash, or undefined if not found
   */
  public async getModelByIdHash(modelIdHash: string): Promise<LLM | undefined> {
    // First check if we have a mapping from this ID to a name
    if (this.modelIdToNameMap.has(modelIdHash)) {
      const modelName = this.modelIdToNameMap.get(modelIdHash);
      if (modelName && this.models.has(modelName)) {
        return this.models.get(modelName);
      }
    }
    
    // If not found in the mapping, try to look it up by calculating hashes
    return this.getModelById(modelIdHash);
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
        const { idHash } = await this.calculateHashes(model);
        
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

  /**
   * Get the ID hash for a model by name
   * @param modelName The model name to look up
   * @returns The ID hash or undefined if not found
   */
  public async getModelIdHash(modelName: string): Promise<string | undefined> {
    try {
      // First check if we have hash info in our hashes cache
      const hashInfo = this.objectHashes.get(modelName);
      if (hashInfo?.idHash) {
        return hashInfo.idHash;
      }
      
      // Next, check if we have it in known models
      const model = this.findKnownModel(modelName);
      if (model && 'llm' in model && model.llm) {
        return model.llm as string;
      }
      
      // Get the model object
      const localModel = this.models.get(modelName);
      if (localModel) {
        // Calculate the hash on demand
        const { idHash } = await this.calculateHashes(localModel);
        return idHash as string;
      }
      
      // If not in cache, try to get it from channel
      try {
        // To refresh the models, call listModels
        await this.listModels();
      } catch (refreshError) {
        console.warn(`[LLMManager.getModelIdHash] Error refreshing models: ${refreshError}`);
      }
      
      // Check again after refresh
      const refreshedModel = this.findKnownModel(modelName);
      if (refreshedModel && 'llm' in refreshedModel && refreshedModel.llm) {
        return refreshedModel.llm as string;
      }
      
      // Check the models map again after refresh
      const refreshedLocalModel = this.models.get(modelName);
      if (refreshedLocalModel) {
        // Calculate the hash on demand
        const { idHash } = await this.calculateHashes(refreshedLocalModel);
        return idHash as string;
      }
      
      console.warn(`[LLMManager.getModelIdHash] Could not find ID hash for model ${modelName}`);
      return undefined;
    } catch (error) {
      console.error(`[LLMManager.getModelIdHash] Error:`, error);
      return undefined;
    }
  }
  
  /**
   * Setup model with person ID reference
   * This method only handles the reference - no contact or topic creation
   * 
   * @param llm The LLM model to setup with identity reference
   * @returns The personId reference for this LLM
   */
  private async setupModelPersonIdReference(llm: LLM): Promise<string | undefined> {
    try {
      console.log(`[LLMManager] Setting up personId reference for model ${llm.name}`);
      const personId = await getPersonIdForLLM(llm.name);
      if (!personId) {
        console.error(`[LLMManager] Could not calculate personId for LLM ${llm.name}`);
        return undefined;
      }
      console.log(`[LLMManager] Calculated personId ${personId} for model ${llm.name}`);
      
      // Set the personId on the model object directly
      llm.personId = personId.toString();
      
      // DO NOT call storeModel here
      // console.log(`[LLMManager.setupModelPersonIdReference] llm.creator before storeModel: '${llm.creator}'`);
      // await this.storeModel(llm);
      
      return personId.toString(); // Return the ID
    } catch (error) {
      console.error('[LLMManager] Error setting up model personId reference:', error);
      return undefined;
    }
  }

  /**
   * Get the personId reference for a model
   * Only calculates or retrieves personId without creating contacts
   * 
   * @param modelNameOrHash The model name or ID hash
   * @returns Promise with the personId string
   */
  public async getModelPersonId(modelNameOrHash: string): Promise<string | undefined> {
    try {
      // Get model by name or hash
      let modelName = modelNameOrHash;
      let model = this.models.get(modelNameOrHash);
      
      if (!model) {
        // Check if it's a hash
        const modelSetting = this.findKnownModel(modelNameOrHash);
        if (modelSetting?.name) {
          modelName = modelSetting.name;
          model = this.models.get(modelName);
        }
      }
      
      if (model) {
        // If we already have a personId, return it
        if (model.personId) {
          return model.personId;
        }
        
        // Calculate and store personId
        return await this.setupModelPersonIdReference(model);
      }
      
      // No model found, just calculate personId without storing
      return (await getPersonIdForLLM(modelName))?.toString();
    } catch (error) {
      console.error(`[LLMManager] Error in getModelPersonId: ${error}`);
      return undefined;
    }
  }

  /**
   * Set the personId for a model
   * @param modelName The model name
   * @param personId The personId to set
   */
  public async setModelPersonId(modelName: string, personId: string): Promise<void> {
    try {
      const model = this.models.get(modelName);
      if (model) {
        model.personId = personId;
        await this.storeModel(model);
      }
    } catch (error) {
      console.error(`[LLMManager.setModelPersonId] Error:`, error);
    }
  }

  /**
   * Get a model by name
   * @param modelName Name of the model to retrieve
   * @returns The model object or undefined if not found
   */
  public async getModelByName(modelName: string): Promise<LLM | undefined> {
    console.log(`[LLMManager.getModelByName] Looking for model: ${modelName}`);
    
    // Get models from cache or load them
    const models = await this.cachedListModels();
    
    // Find model with matching name (case insensitive to be robust)
    const model = models.find(m => m.name.toLowerCase() === modelName.toLowerCase());
    
    if (!model) {
      console.log(`[LLMManager.getModelByName] Model not found: ${modelName}`);
      return undefined;
    }
    
    console.log(`[LLMManager.getModelByName] Found model: ${modelName}`);
    return model;
  }

  /**
   * Get a model by ID hash
   * @param modelId ID hash of the model to retrieve
   * @returns The model object or undefined if not found
   */
  public async getModelById(modelId: string): Promise<LLM | undefined> {
    console.log(`[LLMManager.getModelById] Looking for model with ID: ${modelId}`);
    
    // Get models from cache or load them
    const models = await this.cachedListModels();
    
    // First check our object hashes map for a match
    for (const [name, hashInfo] of this.objectHashes.entries()) {
      if (hashInfo.idHash === modelId) {
        // Find model with matching name
        const model = models.find(m => m.name === name);
        if (model) {
          return model;
        }
      }
    }
    
    // If we couldn't find it in our hash map, we need to calculate hashes for each model
    for (const model of models) {
      try {
        const { idHash } = await this.calculateHashes(model);
        if (idHash === modelId) {
          return model;
        }
      } catch (error) {
        console.error(`[LLMManager.getModelById] Error calculating hash for model ${model.name}:`, error);
      }
    }
    
    console.log(`[LLMManager.getModelById] Model not found with ID: ${modelId}`);
    return undefined;
  }

  /**
   * Process LLM and settings objects from channel
   * This method processes LLM and settings objects retrieved from the channel,
   * properly handling object-to-hash relationships without modifying the objects.
   * 
   * @param llmObjects Array of LLM objects
   * @param settingsObjects Array of LLM settings objects
   */
  private async processChannelObjects(
    llmObjects: any[],
    settingsObjects: any[]
  ): Promise<void> {
    // Clear existing maps
    this.models.clear();
    this.modelSettings.clear();
    
    // Process LLM objects - use calculated idHash as key
    for (const obj of llmObjects) {
      // Only check for basic type match
      if (obj.$type$ !== 'LLM') {
        continue;
      }
      
      const model = obj as LLM;
      
      // Calculate idHash for consistent keying
      const { idHash } = await this.calculateHashes(model);
      this.models.set(model.name, model); // Use name as key instead of idHash
      
      // Store the reference to this model by its ID hash as well
      this.modelIdToNameMap.set(idHash, model.name);
      
      // Debug output
      console.log(`[LLMManager] Processed model: ${model.name} with ID: ${idHash}`);
    }
    
    // Process Settings objects - map to corresponding model
    for (const obj of settingsObjects) {
      if (obj.$type$ !== 'LLMSettings' || !obj.llm) {
        continue;
      }
      
      const settings = obj as LLMSettings;
      
      // Find the corresponding model in our newly populated map to get its name
      let modelName: string | undefined;
      
      // If settings.llm is a hash, look up the model name from our map
      const hash = settings.llm.toString();
      if (this.modelIdToNameMap.has(hash)) {
        modelName = this.modelIdToNameMap.get(hash);
      }
      
      // If we found the model name, store the settings
      if (modelName) {
        this.modelSettings.set(modelName, settings); // Use model name as key
      }
    }
  }
}
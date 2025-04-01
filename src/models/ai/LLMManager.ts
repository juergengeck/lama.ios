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
 * Known models that can be downloaded and validated
 */
const KNOWN_MODELS: LLMSettings[] = [
    {
        id: 'tinyllama-1.1b',
        name: 'TinyLlama 1.1B',
        size: 1_017_611_264, // ~1GB
        parametersCount: 1_100_000_000,
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4,
        architecture: 'llama',
        version: '1.0.0',
        isLoaded: false,
        capabilities: ['chat', 'inference'],
        filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
        contextLength: 2048,
        quantization: 'Q4_K_M',
        downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf'
    },
    {
        id: 'deepseek-1.5b',
        name: 'DeepSeek Distilled 1.5B',
        size: 892_783_616, // ~850MB
        parametersCount: 1_500_000_000,
        temperature: 0.7,
        maxTokens: 4096,
        threads: 4,
        architecture: 'qwen2',
        version: '1.0.0',
        isLoaded: false,
        capabilities: ['chat', 'inference'],
        filename: 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
        contextLength: 4096,
        quantization: 'Q4_K_M',
        downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_K_M.gguf'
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

  private _cachedChannelInfoHash: SHA256IdHash<ChannelInfo> | null = null;

  // Add this property to track the actual channel ID
  private _llmChannelId: string = 'llm';

  // Add this property to track if channel listener is already set up
  private _channelListenerSetup = false;

  // Map to store object hashes separately from the objects themselves
  private objectHashes = new Map<string, { hash: string, idHash: string }>();

  constructor(
    channelManager: ChannelManager,
    fs: StorageStreams,
    leuteModel?: LeuteModel
  ) {
    this.channelManager = channelManager;
    this.fs = fs;
    this.leuteModel = leuteModel;
    
    // Enable debug for OEvent instances
    LLMManager._modelChangedEvent.setEventName('LLMManager.modelChanged');
    LLMManager._modelChangedEvent.enableDebug(true);
    
    LLMManager._modelImportedEvent.setEventName('LLMManager.modelImported');
    LLMManager._modelImportedEvent.enableDebug(true);
    
    this._llmModelChangedEvent.setEventName('LLMManager.onLLMModelChanged');
    this._llmModelChangedEvent.enableDebug(true);
    
    this.onModelImported.setEventName('LLMManager.onModelImported');
    this.onModelImported.enableDebug(true);
    
    this.onModelsUpdated.setEventName('LLMManager.onModelsUpdated');
    this.onModelsUpdated.enableDebug(true);
    
    this.onModelStateChanged.setEventName('LLMManager.onModelStateChanged');
    this.onModelStateChanged.enableDebug(true);
    
    this.onModelRemoved.setEventName('LLMManager.onModelRemoved');
    this.onModelRemoved.enableDebug(true);
    
    this.onModelUpdated.setEventName('LLMManager.onModelUpdated');
    this.onModelUpdated.enableDebug(true);
    
    // Subscribe to debug messages
    const messageBus = createMessageBus('one:llm:manager');
    messageBus.on('debug.enable', () => {
      debug.enabled = true;
      console.log('[LLMManager] Debug logging enabled');
    });
    
    messageBus.on('debug.disable', () => {
      debug.enabled = false;
      console.log('[LLMManager] Debug logging disabled');
    });
    
    // Listen to configuration updates
    messageBus.on('config', (config: any) => {
      // Handle configuration updates
    });
    
    console.log('[LLMManager] Initialized');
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

    // Ensure the LLM channel exists
    await LLMManager._instance.ensureLLMChannelExists();
    
    // Load existing models
    await LLMManager._instance.recoverModelsFromStorage();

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
   * Ensures the LLM channel exists and is ready for use
   */
  private async ensureLLMChannelExists(): Promise<void> {
    try {
      // Create or get existing channel - this handles all internal state management
      await this.channelManager.createChannel(this._llmChannelId);
      console.log(`[LLMManager] Channel ${this._llmChannelId} ready`);
    } catch (error) {
      console.error(`[LLMManager] Error ensuring channel exists:`, error);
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
   * Lists all models from the channel
   * @returns A promise resolving to an array of LLM objects
   */
  public async listModels(): Promise<LLM[]> {
    console.log(`[LLMManager.listModels] Listing all models`);
    
    try {
      // First, check if the channel exists
      if (!this._llmChannelId) {
        console.warn(`[LLMManager.listModels] No LLM channel ID set, cannot list models`);
        return [];
      }
      
      // Create query params with type parameter for consistency
      const queryParams: QueryOptions = {
        channelId: this._llmChannelId,
        orderBy: Order.Descending,
        type: 'LLM' as OneObjectTypeNames
      };
      
      // Use getObjects with type parameter
      const objects = await this.channelManager.getObjects(queryParams);
      console.log(`[LLMManager.listModels] Found ${objects.length} objects in channel`);
      
      // Filter objects to ensure they are LLMs and collect them in a Map keyed by name
      // to prevent duplicates - we'll take the most recent version of each model
      const modelMap = new Map<string, LLM>();
      
      for (const obj of objects) {
        if (obj.data && obj.data.$type$ === 'LLM') {
          const model = obj.data as LLM;
          
          // Skip if this model is marked as deleted
          if (model.deleted) {
            console.log(`[LLMManager.listModels] Skipping deleted model: ${model.name}`);
            continue;
          }
          
          // If this model name already exists in our map, we'll keep the most recent one
          // based on timestamp if available
          if (modelMap.has(model.name)) {
            const existing = modelMap.get(model.name)!;
            const existingTimestamp = existing.modified || existing.createdAt || 0;
            const newTimestamp = model.modified || model.createdAt || 0;
            
            if (newTimestamp > existingTimestamp) {
              console.log(`[LLMManager.listModels] Replacing model ${model.name} with newer version`);
              modelMap.set(model.name, model);
              
              // Update our in-memory maps
              this.models.set(model.name, model);
              if (model.modelPath) {
                this.modelPaths.set(model.name, model.modelPath);
              }
            }
          } else {
            // New model, add it to our map
            modelMap.set(model.name, model);
            
            // Update our in-memory maps
            this.models.set(model.name, model);
            if (model.modelPath) {
              this.modelPaths.set(model.name, model.modelPath);
            }
          }
        }
      }
      
      // Convert map to array and sort by name
      const modelArray = Array.from(modelMap.values()).sort((a, b) => {
        return a.name.localeCompare(b.name);
      });
      
      console.log(`[LLMManager.listModels] Returning ${modelArray.length} deduplicated models`);
      return modelArray;
    } catch (error) {
      console.error(`[LLMManager.listModels] Error listing models:`, error);
      // Return any models we have in memory as a fallback
      const fallbackModels = Array.from(this.models.values());
      console.log(`[LLMManager.listModels] Returning ${fallbackModels.length} models from in-memory cache`);
      return fallbackModels;
    }
  }

  /**
   * Store a model - also triggers onModelUpdated event for AIAssistantModel
   */
  async storeModel(model: LLM): Promise<void> {
    try {
      // Let ONE's recipe validation handle it - it will throw if invalid
      await this.channelManager.postToChannel(this._llmChannelId, model);
      
      // Store this model in our maps for internal tracking
      this.models.set(model.name, model);
      
      // Emit the model updated event
      this.onModelUpdated.emit(model);
      
      // Emit change events
      await this._notifyModelChanged();
      await this._notifyLLMModelChanged(model);
    } catch (error) {
      console.error('[LLMManager] Error storing model:', error);
      throw error; // Re-throw to let caller handle it
    }
  }
  
  /**
   * Validate that an LLM object has all required properties
   */
  private validateLLMObject(model: LLM): boolean {
    if (!model) return false;
    if (!model.$type$ || model.$type$ !== 'LLM') return false;
    if (!model.name) return false;
    if (!model.modelType) return false;
    
    return true;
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
      
      // Get channel info hash using createChannel (doesn't actually create if it exists)
      let channelInfoIdHash: string | null = null;
      try {
        channelInfoIdHash = await this.channelManager.createChannel(this._llmChannelId);
      } catch (err) {
        console.log(`[LLMManager] Error getting channel info hash: ${err}`);
      }
      
      // Try to get the head pointer
      let headPointer: string | null = null;
      let storedHeadPointer: string | null = null;
      
      // Use type assertion to access internal properties for diagnostic purposes
      // This is for debugging only and won't impact runtime behavior
      const channelManagerAny = this.channelManager as any;
      
      // Get cached head if possible
      if (channelManagerAny.channelInfoCache) {
        for (const [hash, info] of channelManagerAny.channelInfoCache.entries()) {
          if (info && info.id === this._llmChannelId) {
            headPointer = info.head;
            break;
          }
        }
      }
      
      // Get stored head if possible
      try {
        if (typeof channelManagerAny._getHeadPointerForChannel === 'function') {
          storedHeadPointer = await channelManagerAny._getHeadPointerForChannel(this._llmChannelId);
        } else if (typeof channelManagerAny.getHeadPointerForChannel === 'function') {
          storedHeadPointer = await channelManagerAny.getHeadPointerForChannel(this._llmChannelId);
        }
      } catch (err) {
        console.log(`[LLMManager] Error getting stored head pointer: ${err}`);
      }
      
      // Log complete state
      console.log(`[LLMManager] CHANNEL STATE - ${stage}:`, {
        channelId: this._llmChannelId,
        channelInfoIdHash,
        cachedHeadPointer: headPointer,
        storedHeadPointer,
        headPointerMismatch: headPointer !== storedHeadPointer
      });
    } catch (error) {
      console.log(`[LLMManager] Error tracing channel state: ${error}`);
    }
  }
  
  /**
   * Create a diagnostic log entry for model operations
   */
  private async createDiagnosticLog(model: LLM): Promise<void> {
    // First check if we have the hash stored in our map
    let idHash = '<unknown>';
    const storedHashes = this.objectHashes.get(model.name);
    
    if (storedHashes?.idHash) {
      idHash = storedHashes.idHash;
    } else {
      // If not in our map, calculate it
      try {
        const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
        idHash = await calculateIdHashOfObj(model);
        
        // Store for future use
        if (!storedHashes) {
          const { calculateHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
          const hash = await calculateHashOfObj(model);
          this.objectHashes.set(model.name, { hash, idHash });
        }
      } catch (err) {
        console.warn(`[LLMManager] Could not calculate ID hash for model:`, err);
      }
    }
    
    console.log(`\n======= LLM DIAGNOSTIC LOG =======`);
    console.log(`LLM: ${model.name}`);
    console.log(`  - LLM ID: ${idHash}`);
    console.log(`  - Person ID: ${model.personId || '<none>'}`);
    
    // Log channel state
    try {
      await this.traceChannelState('FINAL');
    } catch (err) {
      console.log(`  - Error tracing channel state: ${err}`);
    }
    
    console.log(`======= END LLM DIAGNOSTIC LOG =======\n`);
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
   * Extract metadata from a GGUF model file
   * @param modelPath Path to the GGUF file
   */
  private async extractModelMetadata(modelPath: string): Promise<Partial<LLM>> {
    debug(`[LLMManager.extractModelMetadata] Extracting metadata from ${modelPath}`);
    
    try {
      // Use LlamaModel to extract model info
      const { LlamaModel } = await import('./LlamaModel');
      
      const model = new LlamaModel(modelPath);
      const modelInfo = await model.getModelInfo();
      
      debug(`[LLMManager.extractModelMetadata] Model info extracted:`, modelInfo);
      
      // Convert to LLM format - ensure no undefined values
      return {
        $type$: 'LLM', // Add type explicitly to ensure it's always defined
        size: modelInfo.size || 0,
        architecture: modelInfo.architecture || 'unknown',
        contextLength: modelInfo.contextLength || 2048,
        quantization: modelInfo.quantization || 'unknown',
        parameters: {
          contextSize: modelInfo.contextLength || 2048,
          maxTokens: Math.min(2048, modelInfo.contextLength || 2048),
          temperature: 0.7,
          threads: 4 // Default value
        },
        capabilities: ['chat', 'inference'] // Default capabilities
      };
    } catch (error) {
      debug(`[LLMManager.extractModelMetadata] Error extracting metadata: ${error}`);
      // Return minimal valid metadata rather than empty object
      return {
        $type$: 'LLM',
        architecture: 'unknown',
        contextLength: 2048,
        quantization: 'unknown',
        parameters: {
          contextSize: 2048,
          maxTokens: 2048,
          temperature: 0.7,
          threads: 4
        },
        capabilities: ['chat', 'inference']
      };
    }
  }

  /**
   * Import a model from a file
   */
  async importFromFile(
    uri: string,
    metadata: Partial<LLM>
  ): Promise<LLM> {
    console.log(`[LLMManager] Importing model from ${uri}`);
    
    try {
      // Get the filename from the URI
      const filename = getFilename(uri);
      console.log(`[LLMManager] Filename: ${filename}`);
      
      // Get the destination path
      const modelStoragePath = await this.getModelStoragePath(filename);
      console.log(`[LLMManager] Model storage path: ${modelStoragePath}`);
      
      // Copy the file to the model storage path
      console.log(`[LLMManager] Copying file from ${uri} to ${modelStoragePath}`);
      
      try {
        await FileSystem.copyAsync({
          from: uri,
          to: modelStoragePath
        });
        
        console.log(`[LLMManager] File copied successfully`);
      } catch (copyError) {
        console.error(`[LLMManager] Error copying file: ${copyError}`);
        throw new Error(`Failed to copy model file: ${copyError}`);
      }
      
      // Extract metadata from the file if possible
      const extractedMetadata = await this.extractModelMetadata(modelStoragePath);
      console.log(`[LLMManager] Extracted metadata:`, extractedMetadata);
      
      // Create timestamp for model
      const importTimestamp = this.getSafeTimestamp();
      const importTimestampISO = new Date(importTimestamp).toISOString();
      
      // Create the model metadata object with all required fields
      const modelMetadata: Partial<LLM> = {
        $type$: 'LLM', // Required field
        ...extractedMetadata,
        ...metadata,
        name: metadata.name || extractedMetadata.name || `Model-${importTimestamp}`,
        filename: filename || 'unknown.gguf',
        modelPath: modelStoragePath,
        modelType: 'local',
        active: metadata.active !== undefined ? metadata.active : false,
        deleted: metadata.deleted !== undefined ? metadata.deleted : false,
        creator: metadata.creator || 'user',
        created: importTimestamp,
        modified: importTimestamp,
        createdAt: importTimestampISO,
        lastUsed: importTimestampISO,
        size: metadata.size || extractedMetadata.size || 0,
        architecture: metadata.architecture || extractedMetadata.architecture || 'unknown',
        contextLength: metadata.contextLength || extractedMetadata.contextLength || 2048,
        quantization: metadata.quantization || extractedMetadata.quantization || 'unknown',
        capabilities: metadata.capabilities || extractedMetadata.capabilities || ['chat', 'inference'],
        parameters: {
          ...(extractedMetadata.parameters || {}),
          ...(metadata.parameters || {}),
          contextSize: (metadata.parameters?.contextSize || extractedMetadata.parameters?.contextSize || 2048),
          maxTokens: (metadata.parameters?.maxTokens || extractedMetadata.parameters?.maxTokens || 2048),
          temperature: (metadata.parameters?.temperature || extractedMetadata.parameters?.temperature || 0.7),
          threads: (metadata.parameters?.threads || extractedMetadata.parameters?.threads || 4)
        }
      };
      
      // Import the calculateIdHashOfObj function
      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate content hash before creating the LLM object
      const contentHash = await calculateIdHashOfObj(modelMetadata);
      console.log(`[LLMManager] Calculated content hash for import: ${contentHash}`);
      
      // Check if we already have this model with the same content hash
      const existingModels = await this.listModels();
      const alreadyExists = existingModels.some(model => {
        // Check if we have hash for this model name
        const storedHashes = this.objectHashes.get(model.name);
        return storedHashes?.idHash === contentHash || 
              (model.name === modelMetadata.name && model.filename === filename);
      });
      
      if (alreadyExists) {
        console.log(`[LLMManager] Model with identical content already exists, skipping duplicate import`);
        // Find and return the existing model
        const existingModel = existingModels.find(model => {
          const storedHashes = this.objectHashes.get(model.name);
          return storedHashes?.idHash === contentHash || 
                (model.name === modelMetadata.name && model.filename === filename);
        });
        
        if (existingModel) {
          console.log(`[LLMManager] Using existing model with matching content: ${existingModel.name}`);
          return existingModel;
        }
      }
      
      // Validate that all required fields are present before creating the LLM
      if (!this.isCompleteLLM(modelMetadata as LLM)) {
        console.error(`[LLMManager] Model metadata is missing required fields:`, modelMetadata);
        console.log(`[LLMManager] Adding missing required fields...`);
        
        // Ensure all required fields have values
        if (!modelMetadata.$type$) modelMetadata.$type$ = 'LLM';
        if (!modelMetadata.name) modelMetadata.name = `Model-${importTimestamp}`;
        if (!modelMetadata.filename) modelMetadata.filename = filename || 'unknown.gguf';
        if (!modelMetadata.modelType) modelMetadata.modelType = 'local';
        if (!modelMetadata.capabilities) modelMetadata.capabilities = ['chat', 'inference'];
      }
      
      // Create LLM object - ensure modelType is 'local' for imported models
      const llm = await this.createLLM(modelMetadata);
      
      // Get the stored hashes for logging
      const storedHashes = this.objectHashes.get(llm.name);
      console.log(`[LLMManager] Created LLM object:`, {
        ...llm,
        hash: storedHashes?.hash || '<unknown>',
        idHash: storedHashes?.idHash || '<unknown>'
      });
      
      // Set up personId and identity for the LLM
      const setupSuccess = await this.setupLLMWithIdentity(llm);
      console.log(`[LLMManager] Identity setup success: ${setupSuccess}`);
      
      // One final check to ensure personId is set
      if (!llm.personId) {
        console.warn(`[LLMManager] Model missing personId after setup. Attempting recovery...`);
        const personId = await getPersonIdForLLM(llm.name);
        llm.personId = personId;
        console.log(`[LLMManager] Recovery - setting personId: ${personId}`);
      }
      
      // Activate the model and store once
      llm.active = true;
      await this.storeModel(llm);
      console.log(`[LLMManager] Model stored and activated`);
      
      // Emit events
      this.onModelImported.emit(llm);
      LLMManager._modelImportedEvent.emit(llm);
      this.onModelUpdated.emit(llm);
      
      return llm;
    } catch (error) {
      console.error(`[LLMManager] Error importing model: ${error}`);
      throw error;
    }
  }

  /**
   * Get a safe timestamp that's not in the future
   * @returns number Milliseconds since epoch
   */
  private getSafeTimestamp(): number {
    const now = Date.now();
    const maxAllowedTime = new Date('2024-12-31').getTime(); // Safety boundary
    return now > maxAllowedTime ? maxAllowedTime : now;
  }

  /**
   * Sanitize capabilities to ensure they're properly formatted as a string array
   * This helps avoid ONE validation errors with complex objects
   */
  private sanitizeCapabilities(capabilities: any): Array<string> {
    // If undefined or null, use default capabilities
    if (capabilities === undefined || capabilities === null) {
      console.log('[LLMManager.sanitizeCapabilities] Using default capabilities');
      return ['chat', 'inference'];
    }
    
    // If already an array, ensure all elements are strings
    if (Array.isArray(capabilities)) {
      console.log('[LLMManager.sanitizeCapabilities] Converting array items to strings');
      return capabilities.map(item => String(item));
    }
    
    // If a string, convert to single-item array
    if (typeof capabilities === 'string') {
      console.log('[LLMManager.sanitizeCapabilities] Converting string to array');
      return [capabilities];
    }
    
    // For any other type, use default
    console.log('[LLMManager.sanitizeCapabilities] Unknown capabilities format, using default');
    return ['chat', 'inference'];
  }

  /**
   * Create an LLM model
   */
  public async createLLM(metadata: Partial<LLM>): Promise<LLM> {
    debugLog('[LLMManager.createLLM] Creating LLM model:', metadata);
    
    // Use number timestamps for created/modified to satisfy ONE validation
    const now = Date.now();
    const nowISOString = new Date(now).toISOString();
    
    // Create model name from metadata or use a placeholder
    const modelName = metadata.name || `Model-${now}`;
    
    // Create the LLM object with only the properties defined in the recipe
    const llm: LLM = {
      $type$: 'LLM',
      name: modelName,
      filename: metadata.filename || '',
      modelType: metadata.modelType || 'local',
      active: metadata.active !== undefined ? metadata.active : true,
      deleted: metadata.deleted !== undefined ? metadata.deleted : false,
      creator: metadata.creator || 'system',
      created: typeof metadata.created === 'number' ? metadata.created : now,
      modified: typeof metadata.modified === 'number' ? metadata.modified : now,
      createdAt: typeof metadata.createdAt === 'string' ? metadata.createdAt : nowISOString,
      lastUsed: typeof metadata.lastUsed === 'string' ? metadata.lastUsed : nowISOString,
      usageCount: metadata.usageCount || 0,
      size: metadata.size || 0,
      capabilities: metadata.capabilities || ['chat', 'inference'],
      lastInitialized: now,
      modelPath: metadata.modelPath || '',
      // Optional properties - only include if provided
      ...(metadata.personId ? { personId: metadata.personId } : {}),
      ...(metadata.architecture ? { architecture: metadata.architecture } : {}),
      ...(metadata.contextLength ? { contextLength: metadata.contextLength } : {}),
      ...(metadata.quantization ? { quantization: metadata.quantization } : {}),
      ...(metadata.provider ? { provider: metadata.provider } : {}),
      ...(metadata.modelLoaded !== undefined ? { modelLoaded: metadata.modelLoaded } : {}),
      ...(metadata.temperature !== undefined ? { temperature: metadata.temperature } : {}),
      ...(metadata.maxTokens !== undefined ? { maxTokens: metadata.maxTokens } : {}),
      ...(metadata.contextSize !== undefined ? { contextSize: metadata.contextSize } : {}),
      ...(metadata.batchSize !== undefined ? { batchSize: metadata.batchSize } : {}),
      ...(metadata.threads !== undefined ? { threads: metadata.threads } : {}),
      ...(metadata.mirostat !== undefined ? { mirostat: metadata.mirostat } : {}),
      ...(metadata.topK !== undefined ? { topK: metadata.topK } : {}),
      ...(metadata.topP !== undefined ? { topP: metadata.topP } : {})
    };
    
    // Calculate hashes for the LLM object, but do not add them to the object itself
    // as they are not part of the LLM schema and would cause validation errors
    let objectHash = '';
    let objectIdHash = '';
    
    try {
      const { calculateHashOfObj, calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate hashes but don't assign to object
      objectHash = await calculateHashOfObj(llm);
      objectIdHash = await calculateIdHashOfObj(llm);
      
      debugLog(`[LLMManager.createLLM] Calculated hashes for ${modelName}:`);
      debugLog(`[LLMManager.createLLM] Hash: ${objectHash}`);
      debugLog(`[LLMManager.createLLM] ID Hash: ${objectIdHash}`);
      
      // Store hashes separately in our hash map
      this.objectHashes.set(modelName, { hash: objectHash, idHash: objectIdHash });
      
      // Store in internal map using name as key
      this.models.set(modelName, llm);
      
      // Note: we keep the hashes in our logging but don't add them to the object
    } catch (error: any) {
      console.error(`[LLMManager.createLLM] Failed to calculate hashes for ${modelName}: ${error.message}`);
      throw new Error(`Failed to calculate proper hash for LLM: ${error.message}`);
    }
    
    // Emit events
    this.onModelsUpdated.emit();
    this.onModelUpdated.emit(llm);
    
    return llm;
  }

  /**
   * Set up an LLM with identity (Person and Someone objects)
   */
  private async setupLLMWithIdentity(llm: LLM): Promise<boolean> {
    try {
      debugLog(`Setting up identity for LLM: ${llm.name}`);

      // Get required models
      const leuteModel = ModelService.getLeuteModel();
      if (!leuteModel) {
        debugError('LeuteModel not available');
        return false;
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
        return false;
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
        return false;
      }

      const profileId = ensureIdHash(profile.idHash);
      if (!profileId) {
        debugError('Invalid profile ID hash');
        return false;
      }

      // Create Someone
      const someone = await SomeoneModel.constructWithNewSomeone(
        personId,
        profileId
      );

      if (!someone?.idHash) {
        debugError('Failed to create Someone');
        return false;
      }

      const someoneId = ensureIdHash(someone.idHash);
      if (!someoneId) {
        debugError('Invalid someone ID hash');
        return false;
      }

      // Add to contacts - wrapped in try-catch to handle potential errors
      try {
        await leuteModel.addSomeoneElse(someoneId);
        
        // Verify contact was added - also wrapped in try-catch
        try {
          const others = await leuteModel.others();
          const added = others.some(contact => contact.idHash === someoneId);

          if (!added) {
            debugError(`Warning: Contact verification failed for ${llm.name}, but continuing`);
            // Not returning false here, just log the warning
          }
        } catch (verifyError) {
          debugError(`Error verifying contact addition for ${llm.name}, but continuing:`, verifyError);
          // Not returning false here, just log the error
        }
      } catch (addError: any) {
        debugError(`Error adding ${llm.name} to contacts, but continuing:`, addError);
        // Not returning false here, just log the error
      }

      debugLog(`Successfully set up identity for LLM: ${llm.name}`);
      return true;
    } catch (error) {
      debugError('Error setting up LLM identity:', error);
      return false;
    }
  }

  /**
   * Get the model file path for a given version hash
   * @param versionHash Version hash of the model
   * @returns Promise resolving to the model file path
   */
  public async getModelPath(modelName: string): Promise<string> {
    const path = this.modelPaths.get(modelName);
    if (!path) {
      throw new Error(`Model path not found for model: ${modelName}`);
    }
    return path;
  }

  public isModelLoaded(modelName: string): boolean {
    return this.modelLoadState.get(modelName) || false;
  }

  public setModelLoaded(modelName: string, loaded: boolean): void {
    console.log(`[LLMManager.setModelLoaded] Setting model ${modelName} loaded state to: ${loaded}`);
    
    const model = this.models.get(modelName);
    if (!model) {
      console.warn(`[LLMManager.setModelLoaded] Model ${modelName} not found`);
      return;
    }
    
    // Update loaded state
    model.loaded = loaded;
    
    if (loaded) {
      // If model is being loaded, ensure it has a personId
      if (!model.personId) {
        console.warn(`[LLMManager.setModelLoaded] Model ${modelName} missing personId`);
        return;
      }
      
      // Store the updated model
      const modelToStore = { ...model };
      this.storeModel(modelToStore).catch(error => {
        console.error(`[LLMManager.setModelLoaded] Error storing updated model: ${error}`);
      });
      
      // Emit model updated event - AIAssistantModel will handle topic creation
      this.onModelUpdated.emit(model);
      console.log(`[LLMManager.setModelLoaded] Emitted onModelUpdated event for ${modelName}`);
    } else {
      // Not loaded, just store the model with updated state
      const modelToStore = { ...model };
      this.storeModel(modelToStore).catch(error => {
        console.error(`[LLMManager.setModelLoaded] Error storing updated model: ${error}`);
      });
    }
  }

  /**
   * Get the storage path for a model file
   */
  private async getModelStoragePath(filename: string): Promise<string> {
    const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    return `${modelDir}/${filename}`;
  }

  /**
   * Helper method to get all LLM objects from a channel
   */
  private async getChannelObjects(channelId: string): Promise<ObjectData<LLM>[]> {
    console.log(`[LLMManager.getChannelObjects] Getting LLM objects from channel: ${channelId}`);
    
    try {
      // Create query params with type parameter for consistency
      const queryParams: QueryOptions = {
        channelId: channelId,
        orderBy: Order.Descending,
        type: 'LLM' as OneObjectTypeNames
      };
      
      // Use getObjects with type parameter
      const objects = await this.channelManager.getObjects(queryParams);
      
      // Filter objects to ensure they are LLMs (though the type parameter should handle this)
      return objects.filter(obj => obj.data && obj.data.$type$ === 'LLM') as ObjectData<LLM>[];
    } catch (error) {
      console.error(`[LLMManager.getChannelObjects] Error getting objects from channel:`, error);
      return [];
    }
  }

  /**
   * Diagnose model-contact relationships and fix any broken associations
   * This is useful for debugging and troubleshooting
   */
  public async diagnoseContactRelationships(): Promise<{
    models: number;
    contacts: number;
    fixedAssociations: number;
    errors: string[];
  }> {
    console.log('[LLMManager] Diagnosing contact relationships');
    
    const result = {
      models: 0,
      contacts: 0,
      fixedAssociations: 0,
      errors: [] as string[]
    };
    
    try {
      if (!this.leuteModel) {
        result.errors.push('LeuteModel not available');
        return result;
      }
      
      // Get all models
      const models = await this.listModels();
      result.models = models.length;
      
      // Get all contacts
      const leuteModelAny = this.leuteModel as any;
      const contacts = await (leuteModelAny.getAllSomeoneElse ? 
                             leuteModelAny.getAllSomeoneElse() : 
                             leuteModelAny.getContacts ? 
                             leuteModelAny.getContacts() : []);
      
      result.contacts = contacts.length;
      
      // Check each model for proper contact association
      for (const model of models) {
        try {
          console.log(`[LLMManager.diagnoseContactRelationships] Checking model ${model.name}`);
          
          // Skip deleted models
          if (model.deleted) {
            console.log(`[LLMManager.diagnoseContactRelationships] Skipping deleted model ${model.name}`);
            continue;
          }
          
          // Check if model has a personId
          if (!model.personId) {
            console.log(`[LLMManager.diagnoseContactRelationships] Model ${model.name} has no personId, setting up identity`);
            
            // Set up identity for this model
            const updatedModel = await this.setupLLMWithIdentity(model);
            
            // Update in-memory model
            this.models.set(updatedModel.name, updatedModel);
            
            // Store model to channel
            await this.storeModel(updatedModel);
            
            result.fixedAssociations++;
            continue;
          }
          
          // Check if the personId is already in contacts
          let isInContacts = false;
          try {
            const someone = await this.leuteModel.getSomeone(model.personId as SHA256IdHash<Person>);
            if (someone && someone.idHash) {
              // Check if the Someone is in contacts using the same technique as before
              const leuteModelAny = this.leuteModel as any;
              const contacts = await (leuteModelAny.getAllSomeoneElse ? 
                                    leuteModelAny.getAllSomeoneElse() : 
                                    leuteModelAny.getContacts ? 
                                    leuteModelAny.getContacts() : []);
              
              isInContacts = contacts.some((contactSomeone: any) => contactSomeone && contactSomeone.idHash === someone.idHash);
            }
          } catch (e) {
            // Someone doesn't exist or error occurred
            console.log(`[LLMManager.diagnoseContactRelationships] Error checking Someone for model ${model.name}:`, e);
          }
          
          if (!isInContacts) {
            console.log(`[LLMManager.diagnoseContactRelationships] Model ${model.name} has personId ${model.personId} but it's not in contacts, creating contact`);
            
            // Set up identity for this model
            const updatedModel = await this.setupLLMWithIdentity(model);
            
            // Update in-memory model
            this.models.set(updatedModel.name, updatedModel);
            
            // Store model to channel
            await this.storeModel(updatedModel);
            
            result.fixedAssociations++;
          } else {
            console.log(`[LLMManager.diagnoseContactRelationships] Model ${model.name} has proper contact association`);
          }
        } catch (error) {
          console.error(`[LLMManager.diagnoseContactRelationships] Error processing model ${model.name}:`, error);
          result.errors.push(`Error processing model ${model.name}: ${error}`);
        }
      }
      
      console.log(`[LLMManager.diagnoseContactRelationships] Diagnosis complete: ${result.models} models, ${result.contacts} contacts, ${result.fixedAssociations} fixed associations, ${result.errors.length} errors`);
      return result;
    } catch (error) {
      console.error(`[LLMManager.diagnoseContactRelationships] Error during diagnosis:`, error);
      result.errors.push(`Error during diagnosis: ${error}`);
      return result;
    }
  }

  /**
   * Ensure a model is loaded and ready
   * If the model is not loaded, it will be loaded into memory
   * 
   * @param modelId The ID of the model to load
   * @returns The loaded model
   * @throws Error if the model is not found or cannot be loaded
   */
  public async ensureModelLoaded(modelId: string): Promise<LLM> {
    // Get model from the list
    const model = await this.getModelById(modelId);
    if (!model) {
      throw new Error(`Model ${modelId} not found`);
    }
    
    console.log(`[LLMManager.ensureModelLoaded] Checking if model ${model.name} is loaded`);
    
    // Check if already loaded and return early
    if (this.isModelLoaded(model.id)) {
      console.log(`[LLMManager.ensureModelLoaded] Model ${model.name} is already loaded`);
      return model;
    }
    
    try {
      // Get the model path
      const modelPath = await this.getModelPath(model.id);
      if (!modelPath) {
        throw new Error(`Model path not found for ${model.name}`);
      }
      
      console.log(`[LLMManager.ensureModelLoaded] Loading model ${model.name} from ${modelPath}`);
      
      // Load the model
      // Note: This assumes the model loading is handled elsewhere
      // and we just need to mark it as loaded
      this.setModelLoaded(model.id, true);
      
      // Mark model as active
      model.active = true;
      await this.storeModel(model);
      
      // Emit model refreshed event
      this.onModelRefreshed.emit(model);
      
      return model;
    } catch (error) {
      console.error(`[LLMManager.ensureModelLoaded] Failed to load model ${model.name}:`, error);
      throw error;
    }
  }

  /**
   * Get a model by ID
   * 
   * @param modelId The ID of the model to get
   * @returns The model or undefined if not found
   */
  public async getModelById(modelId: string): Promise<LLM | undefined> {
    const models = await this.listModels();
    return models.find(model => model.id === modelId);
  }

  /**
   * Verify contact setup for a specific LLM
   * @param modelName Name of the LLM to verify
   */
  public async verifyLLMContact(modelName: string): Promise<{
    personExists: boolean;
    someoneExists: boolean;
    inContacts: boolean;
    personId?: string;
  }> {
    debug('[LLMManager.verifyLLMContact] Verifying contact for model:', modelName);
    
    // Get the model if it exists
    const model = this.models.get(modelName);
    if (!model) {
      debug('[LLMManager.verifyLLMContact] Model not found:', modelName);
      return {
        personExists: false,
        someoneExists: false,
        inContacts: false
      };
    }
    
    // Get the personId for this model
    const personId = model.personId || await getPersonIdForLLM(modelName);
    if (!personId) {
      debug('[LLMManager.verifyLLMContact] No personId for model:', modelName);
      return {
        personExists: false,
        someoneExists: false,
        inContacts: false
      };
    }
    
    // Check if Person exists
    let personExists = false;
    try {
      const personObj = await getCurrentVersion<Person>(personId);
      if (personObj) {
        personExists = true;
        debug('[LLMManager.verifyLLMContact] Person exists for model:', modelName);
      }
    } catch (e) {
      debug('[LLMManager.verifyLLMContact] Person does not exist for model:', modelName);
    }
    
    // Check if Someone exists
    let someoneExists = false;
    let inContacts = false;
    
    if (this.leuteModel) {
      try {
        const someone = await this.leuteModel.getSomeone(personId);
        if (someone) {
          someoneExists = true;
          debug('[LLMManager.verifyLLMContact] Someone exists for model:', modelName);
          
          // Check if in contacts
          if (someone.idHash) {
            const leuteModelAny = this.leuteModel as any;
            const contacts = await (leuteModelAny.getAllSomeoneElse ? 
                                    leuteModelAny.getAllSomeoneElse() : 
                                    leuteModelAny.getContacts ? 
                                    leuteModelAny.getContacts() : []);
            
            inContacts = contacts.some((contactSomeone: any) => contactSomeone && contactSomeone.idHash === someone.idHash);
            debug('[LLMManager.verifyLLMContact] Model in contacts:', inContacts);
          }
        }
      } catch (e) {
        debug('[LLMManager.verifyLLMContact] Someone does not exist for model:', modelName);
      }
    }
    
    return {
      personExists,
      someoneExists,
      inContacts,
      personId
    };
  }
}

/**
 * Manages LLM contacts in the system
 * Handles all the complexity of creating and managing LLM identities
 */
export class LLMContactManager {
  /**
   * Create a contact for an LLM model
   */
  async setupLLMWithIdentity(llm: LLM): Promise<boolean> {
    try {
      debugLog(`Setting up identity for LLM: ${llm.name}`);

      // Get required models
      const leuteModel = ModelService.getLeuteModel();
      if (!leuteModel) {
        debugError('LeuteModel not available');
        return false;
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
        return false;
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
        return false;
      }

      const profileId = ensureIdHash(profile.idHash);
      if (!profileId) {
        debugError('Invalid profile ID hash');
        return false;
      }

      // Create Someone
      const someone = await SomeoneModel.constructWithNewSomeone(
        personId,
        profileId
      );

      if (!someone?.idHash) {
        debugError('Failed to create Someone');
        return false;
      }

      const someoneId = ensureIdHash(someone.idHash);
      if (!someoneId) {
        debugError('Invalid someone ID hash');
        return false;
      }

      // Add to contacts - wrapped in try-catch to handle potential errors
      try {
        await leuteModel.addSomeoneElse(someoneId);
        
        // Verify contact was added - also wrapped in try-catch
        try {
          const others = await leuteModel.others();
          const added = others.some(contact => contact.idHash === someoneId);

          if (!added) {
            debugError(`Warning: Contact verification failed for ${llm.name}, but continuing`);
            // Not returning false here, just log the warning
          }
        } catch (verifyError) {
          debugError(`Error verifying contact addition for ${llm.name}, but continuing:`, verifyError);
          // Not returning false here, just log the error
        }
      } catch (addError: any) {
        debugError(`Error adding ${llm.name} to contacts, but continuing:`, addError);
        // Not returning false here, just log the error
      }

      debugLog(`Successfully set up identity for LLM: ${llm.name}`);
      return true;
    } catch (error) {
      debugError('Error setting up LLM identity:', error);
      return false;
    }
  }

  /**
   * Verify if an LLM has a contact set up
   */
  async verifyLLMContact(llm: LLM): Promise<boolean> {
    try {
      const leuteModel = ModelService.getLeuteModel();
      if (!leuteModel) {
        return false;
      }

      const email = normalizeModelNameToEmail(llm.name);
      const person = {
        $type$: 'Person' as const,
        email,
        name: llm.name
      };

      const personIdHash = await calculateIdHashOfObj(person);
      const personId = ensureIdHash<Person>(personIdHash);
      if (!personId) {
        return false;
      }

      const someone = await leuteModel.getSomeone(personId);
      return !!someone;
    } catch (error) {
      debugError('Error verifying LLM contact:', error);
      return false;
    }
  }
}

// Export singleton instance
export const llmContactManager = new LLMContactManager();
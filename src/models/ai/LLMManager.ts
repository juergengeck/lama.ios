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
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';

// Model imports
import type { LLM } from '../../@OneObjectInterfaces';
import type { LLMSettings } from '../../types/ai';

// File system utilities
import * as FileSystem from 'expo-file-system';

// Debug imports
import { startLogger } from '@refinio/one.core/lib/logger.js';
import Debug from 'debug';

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
   * Ensures that a channel for LLM models exists
   * Creates one if it doesn't exist and configures it properly
   * @returns Promise resolving to the channel ID hash
   */
  private async ensureLLMChannelExists(): Promise<SHA256IdHash<ChannelInfo>> {
    // List all channels to check for existing LLM channel
    const channels = await this.channelManager.channels();
    debug('[LLMManager.ensureLLMChannelExists] All channels:', channels.map(c => ({ 
      id: c.id, 
      owner: c.owner,
      channelInfo: c
    })));
    
    const llmChannel = channels.find((channel: Channel) => channel.id === this._llmChannelId);
    
    if (llmChannel) {
      debug(`[LLMManager.ensureLLMChannelExists] Found existing LLM channel with ID ${this._llmChannelId}:`, {
        id: llmChannel.id,
        owner: llmChannel.owner,
        channelInfo: llmChannel
      });
      
      // Get the channel info hash by using createChannel which returns the hash for existing channels
      const channelInfoIdHash = await this.channelManager.createChannel(this._llmChannelId);
      debug(`[LLMManager.ensureLLMChannelExists] Using existing channel hash for ID ${this._llmChannelId}:`, channelInfoIdHash);
      return channelInfoIdHash;
    }

    debug(`[LLMManager.ensureLLMChannelExists] Creating new LLM channel with ID ${this._llmChannelId}`);
    const channelInfoIdHash = await this.channelManager.createChannel(this._llmChannelId);
    debug(`[LLMManager.ensureLLMChannelExists] Created new channel with ID ${this._llmChannelId}, hash:`, channelInfoIdHash);

    // Configure channel settings using the hash
    debug('[LLMManager.ensureLLMChannelExists] Configuring channel settings');
    await this.channelManager.setChannelSettingsMaxSize(ensureIdHash(channelInfoIdHash), 1024 * 1024 * 100); // 100MB
    await this.channelManager.setChannelSettingsAppendSenderProfile(ensureIdHash(channelInfoIdHash), true);
    await this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(ensureIdHash(channelInfoIdHash), true);

    return channelInfoIdHash;
  }
  
  /**
   * Helper to extract channel IDs from a JSON string
   */
  private extractChannelIds(jsonStr: string): string[] {
    const channelIds: string[] = [];
    const channelIdRegex = /"channelId"\s*:\s*"([^"]+)"/g;
    let match;
    
    while ((match = channelIdRegex.exec(jsonStr)) !== null) {
      channelIds.push(match[1]);
    }
    
    return channelIds;
  }
  
  /**
   * Recover LLM models from channel storage
   */
  private async recoverModelsFromStorage(): Promise<LLM[]> {
    const channelInfoIdHash = await this.ensureLLMChannelExists();
    console.log(`[LLMManager.recoverModelsFromStorage] Channel ${this._llmChannelId} hash:`, channelInfoIdHash);
    
    // Debug: Show the query we're about to execute
    const queryParams: QueryOptions = { 
      channelId: this._llmChannelId,
      orderBy: Order.Descending,
      type: 'LLM' as OneObjectTypeNames  // Cast to correct type
    };
    console.log('[LLMManager.recoverModelsFromStorage] Executing query:', queryParams);
    
    try {
      // Get all objects from the channel
      const objects = await this.channelManager.getObjects(queryParams);
      
      // Debug: Inspect structure of returned objects
      console.log('[LLMManager.recoverModelsFromStorage] Got response:', {
        isArray: Array.isArray(objects),
        length: objects?.length || 0,
        objectType: objects ? typeof objects : 'null'
      });
      
      if (!objects || objects.length === 0) {
        console.log('[LLMManager.recoverModelsFromStorage] No LLM objects found in channel');
        
        // Debug: check all channels to see what's available
        const channels = await this.channelManager.channels();
        console.log('[LLMManager.recoverModelsFromStorage] Available channels:', 
          channels.map(c => ({ id: c.id, owner: c.owner })));
          
        // Try both 'llm' and our channel ID if they're different - but only try once
        const channelsToCheck = [this._llmChannelId];
        if (this._llmChannelId !== 'llm') {
          channelsToCheck.push('llm');
        }
        
        let foundInAlternateChannel = false;
        
        for (const channelId of channelsToCheck) {
          try {
            const allChannelObjects = await this.channelManager.getObjects({ 
              channelId: channelId,
              orderBy: Order.Descending 
            });
            console.log(`[LLMManager.recoverModelsFromStorage] All objects in channel ${channelId}:`, {
              count: allChannelObjects?.length || 0,
              types: allChannelObjects?.map(obj => obj.data?.$type$)
            });
            
            // If we find objects in a different channel, switch to it
            if (allChannelObjects && allChannelObjects.length > 0 && channelId !== this._llmChannelId) {
              console.log(`[LLMManager.recoverModelsFromStorage] Found objects in channel ${channelId}, switching to it`);
              this._llmChannelId = channelId;
              foundInAlternateChannel = true;
              break;
            }
          } catch (err) {
            console.error(`[LLMManager.recoverModelsFromStorage] Error getting objects from channel ${channelId}:`, err);
          }
        }
        
        // If we found objects in an alternate channel, retry once with that channel
        if (foundInAlternateChannel) {
          return this.recoverModelsFromStorage(); // Retry with new channel ID
        }

        // If we didn't find any objects in any channel, just return an empty array
        return [];
      }

      const recoveredModels: LLM[] = [];

      // Process each object - ensure we correctly handle the data property
      for (const obj of objects) {
        // The data is where the actual object is stored
        const modelData = obj.data;
        
        console.log('[LLMManager.recoverModelsFromStorage] Processing object:', {
          objectType: typeof obj,
          hasData: 'data' in obj,
          modelDataType: typeof modelData,
          has$type$: modelData && '$type$' in modelData,
          $type$Value: modelData?.$type$
        });
        
        if (modelData && modelData.$type$ === 'LLM' && !modelData.deleted) {
          const model = modelData as LLM;
          recoveredModels.push(model);
          
          // Also add to in-memory map
          this.models.set(model.name, model);
          
          console.log('[LLMManager.recoverModelsFromStorage] Recovered model:', {
            name: model.name,
            id: model.name,
            type: model.$type$
          });
          await this._notifyLLMModelChanged(model);
        }
      }

      console.log('[LLMManager.recoverModelsFromStorage] Total recovered models:', recoveredModels.length);
      
      // Set up channel update listener for our specific channel ID - only do this once
      const setupListener = !this._channelListenerSetup;
      if (setupListener) {
        this._channelListenerSetup = true;
        this.channelManager.onUpdated.listen((updatedChannelInfoIdHash, channelId) => {
          // Check both our current channel ID and the default 'llm' channel
          if (channelId === this._llmChannelId || (channelId === 'llm' && this._llmChannelId !== 'llm')) {
            console.log(`[LLMManager] Channel update detected for ${channelId}, refreshing models...`);
            this.recoverModelsFromStorage().catch(console.error);
          }
        });
      }
      
      return recoveredModels;
    } catch (error) {
      console.error('[LLMManager.recoverModelsFromStorage] Error retrieving objects:', error);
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
      // Validate the model
      if (!this.validateLLMObject(model)) {
        console.error('[LLMManager] Invalid LLM object');
        return;
      }
      
      // Check if this model already exists in the channel
      const queryParams: QueryOptions = {
        channelId: this._llmChannelId,
        type: 'LLM' as OneObjectTypeNames
      };
      
      const existingObjects = await this.channelManager.getObjects(queryParams);
      const existingModel = existingObjects.find(obj => 
        obj.data && 
        obj.data.$type$ === 'LLM' && 
        obj.data.name === model.name && 
        !obj.data.deleted
      );
      
      if (existingModel) {
        console.log(`[LLMManager] Model ${model.name} already exists in channel, skipping storage`);
        
        // Still store in our internal map and emit events
        this.models.set(model.name, model);
        this.onModelUpdated.emit(model);
        await this._notifyModelChanged();
        await this._notifyLLMModelChanged(model);
        return;
      }
      
      // Store this model in our maps for internal tracking
      this.models.set(model.name, model);
      
      // Store the model in the channel
      await this.channelManager.postToChannel(this._llmChannelId, model);
      
      // Emit the model updated event
      this.onModelUpdated.emit(model);
      
      // Emit change events
      await this._notifyModelChanged();
      await this._notifyLLMModelChanged(model);
    } catch (error) {
      console.error('[LLMManager] Error storing model:', error);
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
    // Check if we already have the hash for this model in our models Map
    const storedModel = this.models.get(model.name);
    let idHash = storedModel && '_idHash' in storedModel ? 
      (storedModel as any)._idHash : '<unknown>';
    
    // If we don't have a stored hash, calculate it now
    if (idHash === '<unknown>') {
      try {
        const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
        idHash = await calculateIdHashOfObj(model);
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
      
      // Convert to LLM format
      return {
        size: modelInfo.size || 0,
        architecture: modelInfo.architecture,
        contextLength: modelInfo.contextLength || 2048,
        quantization: modelInfo.quantization,
        parameters: {
          contextSize: modelInfo.contextLength || 2048,
          maxTokens: Math.min(2048, modelInfo.contextLength || 2048),
          temperature: 0.7
        }
      };
    } catch (error) {
      debug(`[LLMManager.extractModelMetadata] Error extracting metadata: ${error}`);
      return {}; // Return empty object on error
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
      
      // Create LLM object - ensure modelType is 'local' for imported models
      const llm = this.createLLM({
        ...extractedMetadata,
        ...metadata,
        filename,
        path: modelStoragePath,
        modelType: 'local', // Explicitly set to 'local' to avoid validation errors
        isLocal: true,
        isImported: true,
        importTimestamp,
        createdAt: importTimestampISO,
        lastUsed: importTimestampISO // Ensure lastUsed is a string
      });
      
      console.log(`[LLMManager] Created LLM object:`, llm);
      
      // Set up personId and identity for the LLM
      const setupLLM = await this.setupLLMWithIdentity(llm);
      
      // Store in the channel
      await this.storeModel(setupLLM);
      
      // Emit modelImported event
      this.onModelImported.emit(setupLLM);
      LLMManager._modelImportedEvent.emit(setupLLM);
      
      // Emit modelUpdated event
      this.onModelUpdated.emit(setupLLM);
      
      return setupLLM;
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
  public createLLM(metadata: Partial<LLM>): LLM {
    debugLog('[LLMManager.createLLM] Creating LLM model:', metadata);
    
    // Sanitize capabilities to ensure they are valid
    const sanitizedCapabilities = this.sanitizeCapabilities(metadata.capabilities);
    console.log('[LLMManager.createLLM] Sanitized capabilities:', sanitizedCapabilities);
    
    // Ensure modelType is either 'local' or 'cloud' to match validation
    let modelType = metadata.modelType || 'local';
    if (modelType !== 'local' && modelType !== 'cloud') {
      console.log(`[LLMManager.createLLM] Invalid modelType "${modelType}", defaulting to "local"`);
      modelType = 'local';
    }
    
    // Use number timestamps for created/modified to satisfy ONE validation
    const now = Date.now();
    // Format timestamp as ISO string for createdAt field
    const nowISOString = new Date(now).toISOString();
    
    // Create model name from metadata or use a placeholder
    const modelName = metadata.name || `Model-${now}`;
    
    // Create the LLM object with only the properties defined in the recipe
    const llm: LLM = {
      $type$: 'LLM',
      name: modelName,
      filename: metadata.filename || '',
      modelType: modelType,
      active: metadata.active !== undefined ? metadata.active : true,
      deleted: metadata.deleted !== undefined ? metadata.deleted : false,
      creator: metadata.creator || 'system',
      created: typeof metadata.created === 'number' ? metadata.created : now,
      modified: typeof metadata.modified === 'number' ? metadata.modified : now,
      createdAt: typeof metadata.createdAt === 'string' ? metadata.createdAt : nowISOString,
      lastUsed: typeof metadata.lastUsed === 'string' ? metadata.lastUsed : nowISOString,
      usageCount: metadata.usageCount || 0,
      size: metadata.size || 0,
      capabilities: sanitizedCapabilities,
      lastInitialized: now, // Always use current timestamp for lastInitialized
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
    
    // Store internal tracking copy with ID for mapping
    const internalCopy = {
      ...llm,
      id: metadata.id || `llm-${this.getSafeTimestamp()}`
    };
    
    // Store in internal map using name as key
    this.models.set(modelName, internalCopy as LLM);
    
    // Emit events
    this.onModelsUpdated.emit();
    this.onModelUpdated.emit(internalCopy as LLM);
    
    return llm;
  }

  /**
   * Set up an LLM with identity (Person and Someone objects)
   */
  private async setupLLMWithIdentity(llm: LLM): Promise<LLM> {
    if (!llm) {
      throw new Error('LLM object is required');
    }
    
    if (!llm.name) {
      console.warn('[LLMManager] LLM name is missing, using ID instead');
      llm.name = llm.id;
    }
    
    try {
      const modelName = llm.name;
      
      // Get personId for the LLM
      const personId = await getPersonIdForLLM(modelName);
      
      // Store the personId on the LLM object for future reference
      llm.personId = personId;
      
      // Check if we have the LeuteModel to manage contacts
      if (this.leuteModel) {
        // Check if the person is already in contacts
        const isInContacts = await this.isPersonInContacts(personId);
        
        if (!isInContacts) {
          console.log(`[LLMManager] Creating contact for ${modelName}`);
          
          try {
            // Create a Person object for the LLM if it doesn't already exist
            const person = {
              $type$: 'Person',
              email: normalizeModelNameToEmail(modelName),
              name: modelName
            };
            
            // Check if Person already exists
            let personExists = false;
            try {
              const personObj = await getObjectByIdHash(personId, 'Person');
              if (personObj) {
                personExists = true;
                console.log(`[LLMManager] Person already exists for ${modelName}`);
              }
            } catch (e) {
              // This is expected if the person doesn't exist yet
              console.log(`[LLMManager] Person doesn't exist yet for ${modelName} - creating`);
            }
            
            if (!personExists) {
              // Store the Person object (will use the precomputed idHash)
              await storeVersionedObject(person as any, { 
                idHash: personId 
              } as any);
            }
            
            // Create Profile for the Person
            const profile = await ProfileModel.constructWithNewProfile(
              personId, 
              personId,
              'default',
              [],
              [{ $type$: 'PersonName', name: modelName }]
            );
            
            // Create Someone for the Person (linking to the Profile)
            const someone = await SomeoneModel.constructWithNewSomeone(
              personId,
              profile.idHash
            );
            
            // Add the Someone to contacts
            await this.leuteModel.addSomeoneElse(someone.idHash);
            
            // Verify the someone was added correctly
            const verifiedSomeone = await this.leuteModel.getSomeone(personId);
            if (!verifiedSomeone) {
              throw new Error(`Failed to add ${modelName} to contacts after creation`);
            }
          } catch (err) {
            console.error(`[LLMManager] Error creating contact for ${modelName}:`, err);
            throw err;
          }
        } else {
          console.log(`[LLMManager] ${modelName} already in contacts`);
        }
      } else {
        console.warn('[LLMManager] LeuteModel not available, skipping contact creation');
      }
      
      // Update model with personId
      llm.personId = personId;
      await this.storeModel(llm);
      
      // Update listeners
      this.onModelRefreshed.emit(llm);
      this.onModelUpdated.emit(llm); // Emit event to notify AIAssistantModel
      
      return llm;
    } catch (error) {
      console.error('[LLMManager] Error setting up LLM with identity:', error);
      throw error;
    }
  }

  /**
   * Check if a person is already in contacts
   * @param personId The ID of the person to check
   * @returns True if the person is in contacts, false otherwise
   */
  private async isPersonInContacts(personId: SHA256IdHash<Person>): Promise<boolean> {
    console.log(`[LLMManager.isPersonInContacts] Checking if person ${personId} is in contacts`);
    
    try {
      // Try to get the someone object for this person
      const someone = await this.leuteModel?.getSomeone(personId);
      const isInContacts = !!someone;
      console.log(`[LLMManager.isPersonInContacts] Person ${personId} in contacts: ${isInContacts}`);
      return isInContacts;
    } catch (error) {
      console.log(`[LLMManager.isPersonInContacts] Error checking if person ${personId} is in contacts:`, error);
      return false; // Assume not in contacts if there's an error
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
    
    // Update the load state in the map
    this.modelLoadState.set(modelName, loaded);
    
    // Also update the in-memory model object if it exists
    const model = this.models.get(modelName);
    if (model) {
      // If the model is being loaded, also mark it as active to ensure topic creation
      if (loaded) {
        model.active = true;
        console.log(`[LLMManager.setModelLoaded] Also marked model ${modelName} as active`);
      }
      
      // Store the updated model
      const modelToStore = { ...model };
      if (modelToStore.personId) {
        delete modelToStore.personId;
      }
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
    const result = {
      models: 0,
      contacts: 0,
      fixedAssociations: 0,
      errors: [] as string[]
    };
    
    console.log(`[LLMManager.diagnoseContactRelationships] Starting relationship diagnosis`);
    
    try {
      // Step 1: Load all models
      const models = await this.listModels();
      result.models = models.length;
      console.log(`[LLMManager.diagnoseContactRelationships] Found ${models.length} models`);
      
      // Skip diagnosis if no leuteModel is available
      if (!this.leuteModel) {
        console.warn(`[LLMManager.diagnoseContactRelationships] LeuteModel not available, skipping identity setup`);
        result.errors.push('LeuteModel not available');
        return result;
      }
      
      // Step 2: Get all contacts
      const contacts = await this.leuteModel.others();
      result.contacts = contacts.length;
      console.log(`[LLMManager.diagnoseContactRelationships] Found ${contacts.length} contacts`);
      
      // Step 3: Check each model for proper contact association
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
          const isInContacts = await this.isPersonInContacts(model.personId as SHA256IdHash<Person>);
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
}
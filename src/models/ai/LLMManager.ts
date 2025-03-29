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

// Model imports
import type { LLM } from '../../@OneObjectInterfaces';
import type { LLMSettings } from '../../types/ai';

// File system utilities
import * as FileSystem from 'expo-file-system';

// Debug imports
import { startLogger } from '@refinio/one.core/lib/logger.js';
import Debug from 'debug';

// Initialize debug but don't enable it - controlled by message bus
const debug = Debug('one:llm:manager');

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
   * Event emitted when an AIAssistantModel is registered
   */
  public readonly onAIAssistantModelRegistered = new OEvent<(aiModel: any) => void>();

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
    fs: StorageStreams
  ) {
    this.channelManager = channelManager;
    this.fs = fs;
    
    // Enable debug for OEvent instances
    LLMManager._modelChangedEvent.setEventName('LLMManager.modelChanged');
    LLMManager._modelChangedEvent.enableDebug(true);
    
    LLMManager._modelImportedEvent.setEventName('LLMManager.modelImported');
    LLMManager._modelImportedEvent.enableDebug(true);
    
    this._llmModelChangedEvent.setEventName('LLMManager.llmModelChanged');
    this._llmModelChangedEvent.enableDebug(true);
    
    this.onModelImported.setEventName('LLMManager.onModelImported');
    this.onModelImported.enableDebug(true);
    
    this.onModelsUpdated.setEventName('LLMManager.onModelsUpdated');
    this.onModelsUpdated.enableDebug(true);
    
    this.onModelStateChanged.setEventName('LLMManager.onModelStateChanged');
    this.onModelStateChanged.enableDebug(true);
    
    this.onModelRemoved.setEventName('LLMManager.onModelRemoved');
    this.onModelRemoved.enableDebug(true);
    
    this.onAIAssistantModelRegistered.setEventName('LLMManager.onAIAssistantModelRegistered');
    this.onAIAssistantModelRegistered.enableDebug(true);

    // Enable message bus debugging for LLMManager
    const messageBus = createMessageBus('LLMManager');
    (messageBus as any).debug = true;
    console.log('[LLMManager] Created message bus with debug enabled');

    // Subscribe to ALL channel events from ONE model message bus
    messageBus.on('CHANNEL', (source: string, message: any) => {
      console.log('[LLMManager] Received CHANNEL message:', {
        source,
        type: message.type,
        channelId: message.channelId,
        matchesCurrentChannel: message.channelId === this._llmChannelId,
        time: message.time,
        dataLength: message.data?.length || 0,
        data: message.data ? `${JSON.stringify(message.data).substring(0, 100)}...` : 'null'
      });
      
      if (message.type === 'update' && message.channelId === this._llmChannelId) {
        console.log(`[LLMManager] Channel update for our LLM channel ${this._llmChannelId}, reloading models`);
        this.recoverModelsFromStorage().catch(console.error);
      } else if (message.type === 'update' && message.channelId === 'llm' && this._llmChannelId !== 'llm') {
        console.log(`[LLMManager] Channel update for default LLM channel 'llm', but we're using ${this._llmChannelId}. Checking if we should update.`);
        // Let's check if we have any objects in our channel before deciding to switch back
        this.channelManager.getObjects({ channelId: this._llmChannelId })
          .then(objects => {
            const objectCount = objects?.length || 0;
            console.log(`[LLMManager] Current channel ${this._llmChannelId} has ${objectCount} objects`);
            
            if (objectCount === 0) {
              console.log(`[LLMManager] Current channel is empty, checking if default channel 'llm' has objects`);
              // Check if default channel has objects
              return this.channelManager.getObjects({ channelId: 'llm' });
            }
            return null;
          })
          .then(defaultObjects => {
            if (defaultObjects) {
              const defaultObjectCount = defaultObjects.length || 0;
              console.log(`[LLMManager] Default channel 'llm' has ${defaultObjectCount} objects`);
              
              if (defaultObjectCount > 0) {
                console.log(`[LLMManager] Switching back to default channel 'llm' which has objects`);
                this._llmChannelId = 'llm';
                this.recoverModelsFromStorage().catch(console.error);
              }
            }
          })
          .catch(error => {
            console.error(`[LLMManager] Error checking object counts:`, error);
          });
      }
    });
    
    // Subscribe to STORAGE events to track where objects are saved
    messageBus.on('STORAGE', (source: string, message: any) => {
      console.log('[LLMManager] Received STORAGE message:', {
        source,
        operation: message.operation,
        key: message.key,
        channelRelated: message.key?.includes('channel'),
        llmRelated: message.key?.includes('llm') || (message.data && JSON.stringify(message.data).includes('LLM')),
        dataType: message.data ? typeof message.data : 'null',
        dataPreview: message.data ? `${JSON.stringify(message.data).substring(0, 100)}...` : 'null'
      });
      
      // Try to parse the data to detect channel or LLM-related objects
      if (message.data && typeof message.data === 'object') {
        try {
          const dataStr = JSON.stringify(message.data);
          if (dataStr.includes('channelId') || dataStr.includes('Channel')) {
            console.log('[LLMManager] ⚠️ Channel-related STORAGE operation detected:', {
              operation: message.operation,
              key: message.key,
              channelIds: this.extractChannelIds(dataStr)
            });
          }
          
          if (dataStr.includes('LLM') || dataStr.includes('$type$')) {
            console.log('[LLMManager] 🔍 LLM-related STORAGE operation detected:', {
              operation: message.operation,
              key: message.key
            });
          }
        } catch (error) {
          // Just ignore parsing errors
        }
      }
    });
    
    // Subscribe to SERIALIZE events to track object serialization issues
    messageBus.on('SERIALIZE', (source: string, message: any) => {
      if (message.error) {
        console.error('[LLMManager] ❌ Serialization error:', {
          source,
          operation: message.operation,
          error: message.error
        });
      } else if (message.operation === 'serialize' || message.operation === 'deserialize') {
        // Only log serialization of LLM-related objects
        const dataStr = message.data ? JSON.stringify(message.data).substring(0, 200) : '';
        if (dataStr.includes('LLM') || (message.objectType && message.objectType === 'LLM')) {
          console.log(`[LLMManager] ${message.operation === 'serialize' ? '📦' : '📭'} ${message.operation}:`, {
            source, 
            objectType: message.objectType,
            dataPreview: dataStr + '...'
          });
        }
      }
    });
    
    // Subscribe to RECIPE events to track recipe validation
    messageBus.on('RECIPE', (source: string, message: any) => {
      // Always log recipe errors
      if (message.error) {
        console.error('[LLMManager] ❌ Recipe validation error:', {
          source,
          operation: message.operation,
          recipe: message.recipe,
          objectType: message.objectType,
          error: message.error
        });
      } 
      // Only log successful operations if they're related to LLM
      else if (message.objectType === 'LLM' || (message.recipe && message.recipe.includes('LLM'))) {
        console.log('[LLMManager] ✅ Recipe operation:', {
          source,
          operation: message.operation,
          recipe: message.recipe,
          objectType: message.objectType,
          result: message.result
        });
      }
    });
    
    console.log('[LLMManager] Subscribed to multiple message bus events for debugging');

    // Enable channel manager debug output
    if ('enableDebug' in this.channelManager) {
      (this.channelManager as any).enableDebug(true);
    }
    if ('setDebugPrefix' in this.channelManager) {
      (this.channelManager as any).setDebugPrefix('[LLMManager ChannelManager]');
    }
  }

  /**
   * Get instance of LLMManager
   */
  public static async getInstance({
    channelManager,
    fs,
  }: {
    channelManager: ChannelManager;
    fs: StorageStreams;
  }): Promise<LLMManager> {
    console.log("[LLMManager.getInstance] Creating LLMManager");

    // Create a new instance if none exists
    if (!LLMManager._instance) {
      // Enable debug settings via environment variables
      process.env.ONE_CORE_DEBUG = 'true';
      process.env.ONE_CORE_PROMISE_DEBUG = 'true';
      process.env.ONE_CORE_SERIALIZE_DEBUG = 'true';
      process.env.ONE_MODELS_DEBUG = 'true';
      process.env.ONE_CORE_LOCK_DEBUG = 'true';
      process.env.ONE_CORE_VERSION_DEBUG = 'true';
      process.env.ONE_CORE_STORAGE_DEBUG = 'true';
      process.env.ONE_CORE_PLATFORM_DEBUG = 'true';
      process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
      process.env.ONE_CORE_NETWORK_DEBUG = 'true';
      process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'true';
      process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'true';
      process.env.DEBUG = '*';  // Enable all debug output
      console.log("[LLMManager.getInstance] Enabled debug settings via environment variables");

      // Wait for ChannelManager to be initialized by checking if we can list channels
      try {
        console.log("[LLMManager.getInstance] Checking if ChannelManager is initialized");
        await channelManager.channels();
      } catch (error) {
        console.log("[LLMManager.getInstance] ChannelManager not initialized, waiting...");
        await new Promise<void>((resolve) => {
          const checkInit = async () => {
            try {
              await channelManager.channels();
              resolve();
            } catch {
              setTimeout(checkInit, 100);
            }
          };
          checkInit();
        });
      }

      LLMManager._instance = new LLMManager(channelManager, fs);

      // Ensure the LLM channel exists
      try {
        await LLMManager._instance.ensureLLMChannelExists();
        console.log(`[LLMManager.getInstance] Ensured LLM channel exists`);
      } catch (error) {
        console.error(`[LLMManager.getInstance] Failed to ensure LLM channel exists: ${error}`);
        throw error;
      }

      // Load existing models
      try {
        await LLMManager._instance.recoverModelsFromStorage();
      } catch (error) {
        console.error(`[LLMManager.getInstance] Failed to recover models from storage: ${error}`);
      }
    }

    // Return the singleton instance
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
   * List all available LLM models
   */
  public async listModels(): Promise<LLM[]> {
    console.log('[LLMManager.listModels] Fetching available LLM models');
    
    try {
      // Get models from storage, using in-memory cache if storage is failing
      const models = await this.recoverModelsFromStorage();
      console.log(`[LLMManager.listModels] Found ${models.length} models`);

      // Add any in-memory models that didn't come from storage
      const inMemoryModels = Array.from(this.models.values());
      for (const model of inMemoryModels) {
        if (!models.some(m => m.name === model.name)) {
          console.log(`[LLMManager.listModels] Adding in-memory model not found in storage: ${model.name}`);
          models.push(model);
        }
      }

      // For each model, verify the model file still exists
      for (const model of models) {
        if (model.modelPath) {
          try {
            const modelFileExists = await FileSystem.getInfoAsync(model.modelPath);
            if (!modelFileExists.exists) {
              console.warn(`[LLMManager.listModels] Model file not found for ${model.name}: ${model.modelPath}`);
              // Mark model as not loaded since file is missing
              model.modelLoaded = false;
              // Update in-memory model
              this.models.set(model.name, model);
              
              // Always update storage
              await this.storeModel(model);
            }
          } catch (err) {
            console.warn(`[LLMManager.listModels] Error checking model file for ${model.name}:`, err);
          }
        }
      }
      
      return models;
    } catch (error) {
      console.error('[LLMManager.listModels] Error listing models:', error);
      return Array.from(this.models.values());
    }
  }

  /**
   * Store a model in the channel.
   * This method is private because models should be created through importFromFile or other public methods.
   * 
   * @param model The model to store
   * @returns A promise that resolves when the model is stored
   */
  private async storeModel(model: LLM): Promise<void> {
    if (!model) {
      throw new Error('Model is null or undefined');
    }
    
    if (!model.$type$ || model.$type$ !== 'LLM') {
      throw new Error('Model is not of type LLM');
    }
    
    // Ensure required fields are present
    this.validateLLMObject(model);
    
    console.log(`[LLMManager] Starting channel storage for model: ${model.name}`);
    
    // Check if this model already exists in the channel
    const existingModels = await this.listModels();
    const existingModel = existingModels.find(m => m.name === model.name && m.filename === model.filename);
    
    if (existingModel) {
      console.log(`[LLMManager] Model already exists in channel, updating: ${model.name}`);
      // Update in-memory maps
      this.models.set(model.name, model);
      if (model.modelPath) {
        this.modelPaths.set(model.name, model.modelPath);
      }
      
      // Emit model change event but don't actually store again
      await this._notifyLLMModelChanged(model);
      console.log(`[LLMManager] Existing model updated: ${model.name}`);
      
      // Create a diagnostic log entry
      await this.createDiagnosticLog(model);
      return;
    }
    
    // Trace the exact hashes and channel state before the operation
    console.log(`[LLMManager] HASH DIAGNOSTIC - Before store:`, {
      modelName: model.name,
      modelType: model.modelType,
      channelId: this._llmChannelId
    });
    
    this.traceChannelState('PRE_STORE');
    
    try {
      // Import calculateIdHashOfObj for proper hash generation
      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate proper ID hash for the model to ensure correct identity
      try {
        const idHash = await calculateIdHashOfObj(model);
        console.log(`[LLMManager] Calculated ID hash for model ${model.name}: ${idHash}`);
        // Add the hash to diagnostic logs but don't modify model
        // ONE Core will use this hash implicitly when storing in channel
      } catch (hashError) {
        console.warn(`[LLMManager] Could not calculate ID hash for model:`, hashError);
        // Continue without explicit hash - ONE Core will handle it
      }
      
      // Get the channel info hash by using createChannel which returns the hash for existing channels
      const channelInfoIdHash = await this.channelManager.createChannel(this._llmChannelId);
      
      console.log(`[LLMManager] Channel info hash:`, channelInfoIdHash);
      
      // Trace channel state after createChannel
      this.traceChannelState('POST_CREATE');
      
      // Post the model to the channel
      await this.channelManager.postToChannel(this._llmChannelId, model);
      
      // Trace channel state after post
      this.traceChannelState('POST_STORE');
      
      // Log success
      console.log(`[LLMManager] Successfully stored model in channel: ${model.name}`);
      
      // Add the model to our in-memory cache
      this.models.set(model.name, model);
      
      // Create a diagnostic log entry
      await this.createDiagnosticLog(model);
      
    } catch (error) {
      console.error(`[LLMManager] Error storing model in channel:`, error);
      throw error;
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
    console.log(`\n======= LLM DIAGNOSTIC LOG =======`);
    console.log(`LLM: ${model.name}`);
    console.log(`  - LLM ID: ${model.id || '<unknown>'}`);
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
   * Import a model from a file
   * @param fileUri URI of the file to import
   * @param metadata Metadata for the model
   */
  public async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM> {
    console.log(`[LLMManager.importFromFile] Starting import of file: ${fileUri}`);
    console.log(`[LLMManager.importFromFile] Metadata provided:`, JSON.stringify(metadata, null, 2));

    // Get target path
    const targetPath = await this.getModelStoragePath(metadata.filename || fileUri.split('/').pop() || 'unknown.bin');
    console.log(`[LLMManager.importFromFile] Copying file to: ${targetPath}`);
    
    try {
      // Copy file to models directory
      await FileSystem.copyAsync({
        from: fileUri,
        to: targetPath
      });
      console.log(`[LLMManager.importFromFile] File copied successfully`);

      // Create LLM object
      console.log(`[LLMManager.importFromFile] Creating LLM object from metadata`);
      const llm = this.createLLM(metadata);
      
      // Set model path in LLM object
      llm.modelPath = targetPath;
      console.log(`[LLMManager.importFromFile] Set modelPath to: ${targetPath}`);
      
      // Store model path mapping
      this.modelPaths.set(llm.name, targetPath);
      this.modelLoadState.set(llm.name, false);
      console.log(`[LLMManager.importFromFile] Added model to internal maps`);
      
      // Add to in-memory models map
      this.models.set(llm.name, llm);
      
      // Debug: Validate object structure manually before storing
      console.log(`[LLMManager.importFromFile] Validating LLM object before storage:`);
      console.log(`[LLMManager.importFromFile] - Type: ${llm.$type$}`);
      console.log(`[LLMManager.importFromFile] - Name: ${llm.name}`);
      console.log(`[LLMManager.importFromFile] - ModelType: ${llm.modelType}`);
      console.log(`[LLMManager.importFromFile] - Filename: ${llm.filename}`);
      console.log(`[LLMManager.importFromFile] - ModelPath: ${llm.modelPath}`);
      console.log(`[LLMManager.importFromFile] - Capabilities:`, JSON.stringify(llm.capabilities));
      
      // Check if capabilities is an array
      if (!Array.isArray(llm.capabilities)) {
        console.error(`[LLMManager.importFromFile] ERROR: capabilities is not an array:`, typeof llm.capabilities);
        
        // Fix if needed - convert to array
        if (typeof llm.capabilities === 'string') {
          console.log(`[LLMManager.importFromFile] Converting capabilities from string to array`);
          llm.capabilities = [llm.capabilities];
        } else if (!llm.capabilities) {
          console.log(`[LLMManager.importFromFile] Setting default capabilities`);
          llm.capabilities = ['chat', 'inference'];
        }
      }
      
      // Verify array contains only strings
      if (Array.isArray(llm.capabilities)) {
        console.log(`[LLMManager.importFromFile] Capabilities is array with ${llm.capabilities.length} items`);
        for (let i = 0; i < llm.capabilities.length; i++) {
          const item = llm.capabilities[i];
          console.log(`[LLMManager.importFromFile] - Capability[${i}] type: ${typeof item}, value: ${item}`);
          if (typeof item !== 'string') {
            console.warn(`[LLMManager.importFromFile] Converting non-string capability to string`);
            llm.capabilities[i] = String(item);
          }
        }
      }
      
      // Log the full object
      console.log(`[LLMManager.importFromFile] Final LLM object to be stored:`, JSON.stringify(llm, null, 2));
      
      // Store model in channel - fail fast if this fails
      console.log(`[LLMManager.importFromFile] Starting channel storage for model: ${llm.name}`);
      await this.storeModel(llm);
      console.log(`[LLMManager.importFromFile] Successfully stored model in channel: ${llm.name}`);
      
      // Only notify listeners and emit events after successful channel storage
      console.log(`[LLMManager.importFromFile] File imported, emitting model change event for: ${llm.name}`);
      await this._notifyLLMModelChanged(llm);
      
      // Emit imported event to signal completion
      console.log(`[LLMManager.importFromFile] Import process complete, emitting import event for: ${llm.name}`);
      this.onModelImported.emit(llm);
      
      return llm;
    } catch (error) {
      console.error(`[LLMManager.importFromFile] ERROR importing file:`, error);
      
      // Document exact error details
      if (error instanceof Error) {
        console.error(`[LLMManager.importFromFile] Error details:`, {
          name: error.name,
          message: error.message,
          stack: error.stack
        });
      }
      
      // Clean up any data that was created before the error
      try {
        // Remove from in-memory maps
        if (metadata.name) {
          this.models.delete(metadata.name);
          this.modelPaths.delete(metadata.name);
          this.modelLoadState.delete(metadata.name);
        }
        
        // Clean up the file copy
        console.log(`[LLMManager.importFromFile] Cleaning up file after error: ${targetPath}`);
        await FileSystem.deleteAsync(targetPath, { idempotent: true });
      } catch (cleanupError) {
        console.error(`[LLMManager.importFromFile] Failed to clean up after import error:`, cleanupError);
      }
      
      // Always rethrow the original error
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
   * Creates a new LLM object with the given parameters
   */
  public createLLM(metadata: Partial<LLM>): LLM {
    const now = new Date();
    const timestamp = now.getTime();
    
    // Sanitize capabilities to ensure proper format
    const sanitizedCapabilities = this.sanitizeCapabilities(metadata.capabilities);
    console.log('[LLMManager.createLLM] Sanitized capabilities:', sanitizedCapabilities);
    
    return {
      $type$: 'LLM',
      name: metadata.name || 'Unknown Model',
      filename: metadata.filename || 'unknown.bin',
      modelType: metadata.modelType || 'local',
      active: metadata.active !== undefined ? metadata.active : false,
      deleted: metadata.deleted !== undefined ? metadata.deleted : false,
      creator: metadata.creator || 'user',
      created: metadata.created || timestamp,
      modified: metadata.modified || timestamp,
      createdAt: metadata.createdAt || now.toISOString(),
      lastUsed: metadata.lastUsed || now.toISOString(),
      usageCount: metadata.usageCount || 0,
      size: metadata.size || 0,
      capabilities: sanitizedCapabilities,
      lastInitialized: metadata.lastInitialized || timestamp,
      modelPath: metadata.modelPath || ''
    };
  }

  /**
   * Sets up identity for an LLM model by creating necessary Person and Profile objects
   */
  private async setupLLMWithIdentity(llm: LLM): Promise<LLM> {
    // For now, we'll just return the LLM as is
    // In the future, we can add proper identity setup here
    return llm;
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
    this.modelLoadState.set(modelName, loaded);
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
}
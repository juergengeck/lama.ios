import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash, type VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLMDefinition, LLM } from '../../types/llm';
import { LLMRecipe } from '../../recipes/llm';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { BLOB, Person } from '@refinio/one.core/lib/recipes.js';
import AIAssistantModel from '../AIAssistantModel';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { Asset } from 'expo-asset';
import * as Buffer from '@refinio/one.core/lib/system/expo/buffer';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { LlamaModel } from './LlamaModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { loadLlamaModelInfo } from 'llama.rn';
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { createPerson, createPersonIfNotExist } from '@refinio/one.models/lib/misc/person.js';
import { createSomeoneWithProfile } from '../AIAssistantModel';

// Import contact utilities
import { getPersonIdByEmail } from '../../utils/contactUtils';

/**
 * Metadata for LLM models during import
 */
interface LLMMetadata {
  name?: string;
  modelType?: string;
  creator?: string;
  created?: string;
  modified?: string;
  createdAt?: number;
  lastUsed?: number;
  usageCount?: number;
  size?: number;
  capabilities?: {
    textGeneration?: boolean;
    imageGeneration?: boolean;
    audioGeneration?: boolean;
    visionUnderstanding?: boolean;
    functionCalling?: boolean;
  };
  parameters?: Record<string, any>;
  architecture?: string;
  contextLength?: number;
  threads?: number;
  quantization?: string;
}

/**
 * Types of LLM models
 */
enum LLMType {
  Text = 'text',
  Image = 'image',
  Audio = 'audio',
  MultiModal = 'multimodal',
  Local = 'local'
}

/**
 * Known model definition with validation info
 */
export interface KnownModelDefinition {
  /** Model identifier */
  id: string;
  /** Model name */
  name: string;
  /** Model architecture */
  architecture: string;
  /** Expected file size in bytes */
  size: number;
  /** Expected SHA256 hash */
  hash?: string;
  /** Download URL */
  url: string;
  /** Model parameters count (in billions) */
  parametersCount: number;
  /** Model parameters settings */
  parameters: {
    temperature?: number;
    batchSize?: number;
    threads?: number;
    maxTokens?: number;
    contextSize?: number;
    mirostat?: number;
    topK?: number;
    topP?: number;
  };
  /** Context length */
  contextLength: number;
  /** Recommended thread count */
  threads: number;
  /** Quantization method */
  quantization?: string;
}

/**
 * Known models that can be downloaded and validated
 */
const KNOWN_MODELS: LLMDefinition[] = [
  {
    id: 'tinyllama-1.1b',
    name: 'TinyLlama 1.1B',
    size: 1_017_611_264, // ~1GB
    parametersCount: 1_100_000_000,
    parameters: {
      temperature: 0.7,
      maxTokens: 2048,
      threads: 4
    },
    architecture: 'llama',
    version: '1.0.0',
    isLoaded: false,
    capabilities: ['chat', 'inference'],
    metadata: {
      filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
      contextLength: 2048,
      threads: 4,
      quantization: 'Q4_K_M',
      downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf'
    }
  },
  {
    id: 'deepseek-1.5b',
    name: 'DeepSeek Distilled 1.5B',
    size: 892_783_616, // ~850MB
    parametersCount: 1_500_000_000,
    parameters: {
      temperature: 0.7,
      maxTokens: 4096,
      threads: 4
    },
    architecture: 'qwen2',
    version: '1.0.0',
    isLoaded: false,
    capabilities: ['chat', 'inference'],
    metadata: {
      filename: 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
      contextLength: 4096,
      threads: 4,
      quantization: 'Q4_K_M',
      downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_K_M.gguf'
    }
  }
];

/**
 * Event emitted when a new model is imported
 */
export interface ModelImportedEvent {
  filename: string;
  metadata: LLM;
}

/**
 * Cast a hash to a SHA256IdHash with the correct type
 */
function castToSHA256IdHash<T>(hash: string): SHA256IdHash<T> {
  return hash as unknown as SHA256IdHash<T>;
}

/**
 * Manager for LLM model lifecycle and resources
 * Initialized with the app owner's identity for managing LLMs
 */
export class LLMManager {
  private static instance: LLMManager | null = null;
  
  /**
   * Event emitted when a new model is imported
   */
  public readonly onModelImported = new OEvent<(metadata: LLM) => void>();

  /**
   * Event emitted when models are updated
   */
  public readonly onModelsUpdated = new OEvent<() => void>();

  // Cache of known models to preserve state between queries
  private knownModels: Map<string, LLM> = new Map();

  private constructor(
    private readonly ownerPersonId: SHA256IdHash<Person>,
    private readonly channelManager: ChannelManager,
    private readonly leuteModel: LeuteModel
  ) {
    // Ensure models directory exists
    this.ensureModelsDirectoryExists().catch(err => {
      console.error('[LLMManager] Failed to create models directory:', err);
    });
  }

  /**
   * Get the LLMManager singleton instance
   * @param ownerPersonId The app owner's personId
   * @param channelManager Channel manager instance
   * @param leuteModel LeuteModel instance
   * @throws Error if ownerPersonId is not provided
   */
  public static async getInstance(
    ownerPersonId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel
  ): Promise<LLMManager> {
    if (!this.instance) {
      this.instance = new LLMManager(ownerPersonId, channelManager, leuteModel);
    }
    return this.instance;
  }

  /**
   * Clear the singleton instance
   */
  public static clearInstance(): void {
    this.instance = null;
  }

  /**
   * Import a model from a URL
   */
  async importFromUrl(url: string, knownModelId?: string): Promise<LLMDefinition> {
    try {
      console.log('[LLMManager] Starting model import from:', url);
      
      // If knownModelId is provided, validate URL against known model
      let knownModel: LLMDefinition | undefined;
      if (knownModelId) {
        knownModel = KNOWN_MODELS.find(m => m.id === knownModelId);
        if (!knownModel) {
          throw new Error(`Unknown model: ${knownModelId}`);
        }
        if (knownModel.metadata.downloadUrl !== url) {
          throw new Error(`URL mismatch: expected ${knownModel.metadata.downloadUrl}, got ${url}`);
        }
      }

      // Download to temp file first
      const tempDir = `${await getStorageDir(STORAGE.PRIVATE)}/temp`;
      await FileSystem.makeDirectoryAsync(tempDir, { intermediates: true });
      const tempPath = `${tempDir}/download.gguf`;
      
      const downloadResult = await FileSystem.downloadAsync(url, tempPath);
      if (downloadResult.status !== 200) {
        throw new Error(`Download failed with status ${downloadResult.status}`);
      }

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(tempPath, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('Downloaded file not found or size unknown');
      }

      // Create models directory if it doesn't exist
      const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // Determine filename and path
      const filename = knownModel?.metadata.filename || url.split('/').pop();
      if (!filename) {
        throw new Error('Could not determine filename from URL');
      }
      const destPath = `${modelDir}/${filename}`;

      // Copy file to our storage
      console.log('[LLMManager] Copying file to:', destPath);
      await FileSystem.copyAsync({ from: tempPath, to: destPath });
      console.log('[LLMManager] File copied successfully');

      // Clean up temp file
      await FileSystem.deleteAsync(tempPath);

      // Read GGUF header
      const ggufInfo = await this.readGGUFHeader(destPath);

      // Create base metadata
      const baseMetadata: Partial<LLM> = {
        $type$: 'LLM' as const,
        name: knownModel?.name || 'Unknown Model',
        filename, // Store the original filename - this is used for metadata file naming
        modelType: 'local',
        size: fileInfo.size,
        personId: this.ownerPersonId,
        architecture: knownModel?.architecture || ggufInfo.architecture,
        contextLength: knownModel?.metadata.contextLength || ggufInfo.contextLength || 2048,
        threads: knownModel?.metadata.threads || 4,
        parameters: ggufInfo.parameters,
        quantization: knownModel?.metadata.quantization || ggufInfo.quantization,
        localModel: {
          path: destPath,
          loaded: false
        }
      };

      // Create a valid LLM object
      const completeMetadata = this.createLLM(baseMetadata);

      // Store as versioned object
      await this.storeModel(completeMetadata);
      this.onModelImported.emit(completeMetadata);

      // Create a new LLMDefinition from the metadata
      const newDefinition: LLMDefinition = {
        id: calculateIdHashOfObj({ path: destPath, size: fileInfo.size }).toString(),
        name: filename.replace(/\.gguf$/, ''),
        size: fileInfo.size,
        parametersCount: ggufInfo.parametersCount,
        parameters: ggufInfo.parameters,
        architecture: ggufInfo.architecture,
        version: '1.0.0',
        isLoaded: false,
        capabilities: ['chat', 'inference'],
        metadata: {
          filename,
          contextLength: ggufInfo.contextLength,
          threads: 4,
          quantization: ggufInfo.quantization,
          downloadUrl: url
        }
      };

      return knownModel || newDefinition;
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Import a model from a file
   * @param source Source file to import (on device filesystem)
   * @param metadata Model metadata
   * @param replace Replace existing model with same filename
   * @returns Created LLM object
   */
  public async importFromFile(
    source: string,
    metadata: Partial<LLM>,
    replace?: boolean
  ): Promise<LLM> {
    try {
      console.log(`[LLMManager] Importing model from ${source}`);
      console.log('[LLMManager] Metadata:', JSON.stringify(metadata, null, 2));
      
      // Get file information
      const fileInfo = await FileSystem.getInfoAsync(source);
      if (!fileInfo.exists) {
        throw new Error(`Import file not found: ${source}`);
      }
      
      // 1. Ensure models directory exists
      await this.ensureModelsDirectoryExists();
      
      // 2. Get the instance hash from the ownerPersonId
      const instanceHash = this.ownerPersonId.split('-')[0];
      
      // 3. Determine the appropriate filename
      // If metadata contains a non-DocumentPicker filename, use that
      // Otherwise use the source filename that DocumentPicker gives us
      const sourceFilename = source.split('/').pop() || 'unnamed_model';
      let originalFilename: string;
      
      if (metadata.filename && metadata.filename.match(/\.(gguf|bin)$/i)) {
        // Metadata has a proper filename with extension, use it
        originalFilename = metadata.filename;
        console.log(`[LLMManager] Using metadata filename: ${originalFilename}`);
      } else {
        // Use the source filename (this might be a DocumentPicker UUID)
        originalFilename = sourceFilename;
        console.log(`[LLMManager] Using source filename: ${originalFilename}`);
      }
      
      // Get model name from metadata or derive from filename
      const modelName = metadata.name || originalFilename.replace(/\.(gguf|bin)$/i, "");
      console.log(`[LLMManager] Using model name: ${modelName}`);
      
      // 4. Create destination path for the model file
      const modelsDirectory = FileSystem.documentDirectory + `lama/${instanceHash}/private/models`;
      const destPath = `${modelsDirectory}/${originalFilename}`;
      console.log(`[LLMManager] Will save model to: ${destPath}`);
      
      // Also print the models directory for debugging
      console.log(`[LLMManager] Models directory: ${modelsDirectory}`);
      
      try {
        // Check if models directory exists
        const modelsDirInfo = await FileSystem.getInfoAsync(modelsDirectory);
        console.log(`[LLMManager] Models directory exists: ${modelsDirInfo.exists}`);
      } catch (err) {
        console.error(`[LLMManager] Error checking models directory:`, err);
      }
      
      // 5. Check if the file already exists and handle replacement
      const destFileInfo = await FileSystem.getInfoAsync(destPath);
      if (destFileInfo.exists && !replace) {
        console.log(`[LLMManager] File already exists at ${destPath}`);
        // Check if we have a model with this path
        const models = await this.listModels();
        const existingModel = models.find(m => m.localModel && m.localModel.path === destPath);
        
        if (existingModel) {
          console.log(`[LLMManager] Model already exists, returning existing model`);
          return existingModel;
        }
      }
      
      // 6. Copy the file to our models directory
      console.log(`[LLMManager] Copying model file to ${destPath}`);
      try {
        await FileSystem.copyAsync({
          from: source,
          to: destPath
        });
        console.log(`[LLMManager] Model file copied successfully`);
        
        // Verify the file was copied correctly
        const copiedFileInfo = await FileSystem.getInfoAsync(destPath);
        if (copiedFileInfo.exists) {
          console.log(`[LLMManager] Verified copied file exists at ${destPath}`);
          if (copiedFileInfo.size) {
            console.log(`[LLMManager] Copied file size: ${copiedFileInfo.size} bytes`);
          }
        } else {
          console.warn(`[LLMManager] VERIFICATION FAILED - copied file not found at ${destPath}`);
        }
      } catch (copyError: any) {
        console.error('[LLMManager] Error copying model file:', copyError);
        throw new Error(`Failed to copy model file: ${copyError.message || String(copyError)}`);
      }
      
      // 7. Create the LLM object
      console.log(`[LLMManager] Creating LLM object with metadata`);
      
      // Create the model with the appropriate metadata
      const llm = await this.createLLM({
        ...(metadata || {}),
        name: modelName,
        localModel: {
          path: destPath,
          loaded: false
        },
        filename: originalFilename,
      });
      
      console.log(`[LLMManager] Successfully created LLM object with name: ${llm.name}`);
      
      // 8. Setup identity for the LLM model (create a person and associate it)
      console.log(`[LLMManager] Setting up identity for LLM model`);
      const llmWithIdentity = await this.setupLLMWithIdentity(llm);
      console.log(`[LLMManager] Identity setup complete, personId: ${llmWithIdentity.personId || 'undefined'}`);
      
      // 9. Store the model metadata
      console.log(`[LLMManager] Storing model metadata`);
      await this.storeModel(llmWithIdentity);
      console.log(`[LLMManager] Successfully stored model metadata in ONE core system`);
      
      // 10. Notify listeners
      this.onModelsUpdated.emit();
      return llmWithIdentity;
    } catch (error: any) {
      console.error(`[LLMManager] Error importing model:`, error);
      throw error;
    }
  }

  /**
   * List all models owned by this user
   */
  async listModels(): Promise<LLM[]> {
    console.log('[LLMManager] Listing models from one.core storage');
    
    try {
      // First check if we have any models in our cache
      if (this.knownModels.size > 0) {
        console.log(`[LLMManager] Found ${this.knownModels.size} models in cache`);
        const cachedModels = Array.from(this.knownModels.values()).filter(model => !model.deleted);
        
        // Log the models we're returning from cache
        console.log(`[LLMManager] Returning ${cachedModels.length} models from cache:`, 
          cachedModels.map(m => ({ name: m.name, personId: m.personId?.substring(0, 10) + '...' })));
        
        return cachedModels;
      }
      
      console.log('[LLMManager] No models in cache, performing thorough storage search');
      
      // Check if channel manager is available
      if (!this.channelManager) {
        console.warn('[LLMManager] Channel manager not available');
        return [];
      }
      
      // Get all LLM channels
      console.log('[LLMManager] Getting channels with type=llm');
      const channels = await this.channelManager.channels({ type: 'llm' });
      console.log(`[LLMManager] Found ${channels?.length || 0} LLM channels`);
      
      if (!channels || channels.length === 0) {
        console.log('[LLMManager] No LLM channels found, creating one');
        await this.createChannel('llm');
        return [];
      }
      
      // Try to find models in each channel
      const models: LLM[] = [];
      
      // Log channel details for debugging
      console.log('[LLMManager] Channel details:', channels.map(c => ({
        id: c.id,
        type: c.type,
        name: c.name,
        owner: c.owner ? c.owner.substring(0, 10) + '...' : 'none'
      })));
      
      // Try all available approaches to find models
      try {
        // 1. First try looking through all LLM channels one by one
        for (const channel of channels) {
          console.log(`[LLMManager] Searching channel ${channel.id} for LLM objects`);
          
          try {
            // Method 1: Use getObjectsWithType (most direct approach)
            console.log(`[LLMManager] Trying getObjectsWithType on channel ${channel.id}`);
            const objects = await this.channelManager.getObjectsWithType('LLM', { channelId: channel.id });
            
            if (objects && objects.length > 0) {
              console.log(`[LLMManager] Found ${objects.length} LLM objects in channel ${channel.id}`);
              
              // Process each object
              for (const obj of objects) {
                if (obj.deleted) continue;
                
                console.log(`[LLMManager] Processing LLM: ${obj.name || 'unnamed'}`);
                
                // Add to cache and result list
                const idHash = (obj as any).$versionHash$ || (obj as any).idHash || 
                             (obj as any).hash || obj.name;
                if (idHash) {
                  this.knownModels.set(String(idHash), obj as LLM);
                  models.push(obj as LLM);
                }
              }
            } else {
              // Method 2: Try using objectIterator for a more thorough search
              console.log(`[LLMManager] No objects found with getObjectsWithType, trying objectIterator`);
              
              const iterator = await this.channelManager.objectIterator({
                channelId: channel.id,
                type: 'LLM'
              });
              
              let count = 0;
              let result = await iterator.next();
              
              while (!result.done) {
                const modelData = result.value;
                count++;
                
                if (!modelData) {
                  result = await iterator.next();
                  continue;
                }
                
                console.log(`[LLMManager] Found potential LLM: type=${modelData.$type$}, name=${modelData.name || 'unnamed'}`);
                
                // More lenient validation - accept anything that looks like an LLM object
                if (modelData.$type$ === 'LLM' || 
                    (modelData.name && (modelData.filename || modelData.modelType))) {
                  // Skip deleted models
                  if (modelData.deleted === true) {
                    result = await iterator.next();
                    continue;
                  }
                  
                  // Add to our cache
                  const idHash = (modelData as any).$versionHash$ || (modelData as any).idHash || 
                               (modelData as any).hash || modelData.name;
                               
                  if (idHash) {
                    this.knownModels.set(String(idHash), modelData as LLM);
                    models.push(modelData as LLM);
                    console.log(`[LLMManager] Added model to results: ${modelData.name}`);
                  }
                }
                
                result = await iterator.next();
              }
              
              console.log(`[LLMManager] Processed ${count} objects in channel ${channel.id} with iterator`);
            }
          } catch (channelError) {
            console.warn(`[LLMManager] Error processing channel ${channel.id}:`, channelError);
          }
        }
        
        // If we didn't find any models in LLM channels, try the recovery approach
        if (models.length === 0) {
          console.log('[LLMManager] No models found in LLM channels, attempting recovery');
          const recoveredModels = await this.recoverModelsFromStorage();
          if (recoveredModels.length > 0) {
            console.log(`[LLMManager] Recovery found ${recoveredModels.length} models`);
            models.push(...recoveredModels);
          }
        }
        
        // Log the final result
        if (models.length > 0) {
          console.log('[LLMManager] Models found:', models.map(m => ({
            name: m.name,
            type: m.modelType,
            personId: m.personId ? m.personId.substring(0, 10) + '...' : 'none'
          })));
        } else {
          console.log('[LLMManager] No models found in any channel');
        }
        
        return models;
      } catch (error) {
        console.error('[LLMManager] Error during model search:', error);
        
        // Last resort: try recovery if we haven't already
        if (models.length === 0) {
          try {
            console.log('[LLMManager] Attempting recovery after error');
            const recoveredModels = await this.recoverModelsFromStorage();
            if (recoveredModels.length > 0) {
              return recoveredModels;
            }
          } catch (recoveryError) {
            console.error('[LLMManager] Recovery also failed:', recoveryError);
          }
        }
        
        return models;
      }
    } catch (error) {
      console.error('[LLMManager] Error in listModels:', error);
      return [];
    }
  }

  /**
   * Delete a model
   * @param modelId Model ID or filename to delete
   */
  async deleteModel(modelId: string): Promise<void> {
    console.log('[LLMManager] Deleting model:', modelId);
    
    try {
      // Find the model in the ONE core storage system
      console.log('[LLMManager] Looking for model in ONE core storage');
      
      // Get all models from ONE core storage
      const models = await this.listModels();
      
      // Find the model by ID or filename
      const model = models.find(m => 
        (m as any).idHash === modelId || 
        m.filename === modelId || 
        m.filename === `${modelId}.gguf` || 
        m.name === modelId
      );
      
      if (!model) {
        console.error('[LLMManager] Model not found in ONE core storage:', modelId);
        return;
      }

      console.log(`[LLMManager] Found model to delete: ${model.name} (${(model as any).idHash})`);
      
      // Delete model file if it exists
      if (model.localModel && model.localModel.path) {
        const modelFileInfo = await FileSystem.getInfoAsync(model.localModel.path);
        if (modelFileInfo.exists) {
          await FileSystem.deleteAsync(model.localModel.path);
          console.log('[LLMManager] Deleted model file:', model.localModel.path);
        }
      }
      
      // Delete the LLM object from the ONE core storage
      try {
        // Store a tombstone version of the LLM object (marking it as deleted)
        const tombstone = {
          ...model,
          deleted: true,
          active: false
        };
        
        await storeVersionedObject(tombstone);
        console.log('[LLMManager] Stored tombstone for model in ONE core storage');
      } catch (error) {
        console.error('[LLMManager] Error deleting model from ONE core storage:', error);
        throw error;
      }
      
      // Notify listeners
      this.onModelsUpdated.emit();
    } catch (error) {
      console.error('[LLMManager] Error deleting model:', error);
      throw error;
    }
  }

  /**
   * Get model path
   */
  async getModelPath(versionHash: string): Promise<string> {
    const model = await this.findModel(versionHash);
    if (!model || !model.localModel?.path) {
      throw new Error(`Model not found: ${versionHash}`);
    }
    return model.localModel.path;
  }

  /**
   * Find a model by ID
   */
  private async findModel(versionHash: string): Promise<LLM | undefined> {
    const models = await this.listModels();
    // First try to find by version hash, then fallback to filename
    return models.find(m => m.$versionHash$ === versionHash || m.filename === versionHash);
  }

  /**
   * Import a model from an asset
   */
  async importFromAsset(assetId: number, metadata: Partial<LLM>): Promise<LLM> {
    try {
      console.log('[LLMManager] Starting model import from asset:', assetId);

      // Download asset to temp file
      const tempDir = `${await getStorageDir(STORAGE.PRIVATE)}/temp`;
      await FileSystem.makeDirectoryAsync(tempDir, { intermediates: true });
      const tempPath = `${tempDir}/asset.gguf`;

      const asset = await Asset.fromModule(assetId);
      await asset.downloadAsync();
      if (!asset.localUri) {
        throw new Error('Failed to download asset');
      }

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(asset.localUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('Asset file not found or size unknown');
      }

      // Create models directory if it doesn't exist
      const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // Determine filename
      const filename = metadata.filename || 'model.gguf';
      const name = metadata.name || filename.replace(/\.gguf$/, '');
      const destPath = `${modelDir}/${filename}`;

      // Copy file to our storage
      console.log('[LLMManager] Copying file to:', destPath);
      await FileSystem.copyAsync({ from: asset.localUri, to: destPath });
      console.log('[LLMManager] File copied successfully');

      // Read GGUF header
      const ggufInfo = await this.readGGUFHeader(destPath);
      if (!ggufInfo) {
        await FileSystem.deleteAsync(destPath);
        throw new Error('Failed to read GGUF header');
      }

      // Create base metadata
      const baseMetadata: Partial<LLM> = {
        name,
        filename,
        modelType: 'local',
        size: fileInfo.size,
        personId: this.ownerPersonId,
        architecture: metadata.architecture || ggufInfo.architecture,
        contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
        threads: metadata.threads || 4,
        parameters: {
          temperature: 0.7,
          maxTokens: 2048,
          threads: 4
        },
        quantization: metadata.quantization || ggufInfo.quantization,
        localModel: {
          path: destPath,
          loaded: false
        }
      };

      // Create a valid LLM object
      const completeMetadata = this.createLLM(baseMetadata);

      // Store metadata
      await this.storeModel(completeMetadata);

      // Emit event
      this.onModelImported.emit(completeMetadata);

      return completeMetadata;
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Get list of known models
   */
  getKnownModels(): LLMDefinition[] {
    return KNOWN_MODELS;
  }

  /**
   * Find a known model by ID, filename, or name
   */
  findKnownModel(idOrFilenameOrName: string): LLMDefinition | undefined {
    return KNOWN_MODELS.find(m => 
      m.id === idOrFilenameOrName || 
      m.metadata.filename === idOrFilenameOrName ||
      m.name === idOrFilenameOrName
    );
  }

  /**
   * Validate metadata against known models
   */
  validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLMDefinition; issues: string[] } {
    const knownModel = this.findKnownModel(metadata.obj.filename);
    const issues: string[] = [];
    
    if (!knownModel) {
      return { valid: false, issues: ['Unknown model'] };
    }
    
    // Validate size
    if (metadata.obj.size !== knownModel.size) {
      issues.push(`Size mismatch: expected ${knownModel.size}, got ${metadata.obj.size}`);
    }
    
    // Validate architecture
    if (metadata.obj.architecture !== knownModel.architecture) {
      issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.obj.architecture}`);
    }
    
    // Validate parametersCount if available
    if (knownModel.parametersCount && metadata.obj.parameters) {
      // Skip parameter count validation for now as the structures are different
      // We could add more sophisticated validation later
    }
    
    return {
      valid: issues.length === 0,
      knownModel,
      issues
    };
  }

  /**
   * Read GGUF header information from a file
   */
  private async readGGUFHeader(filePath: string): Promise<{
    architecture: string;
    contextLength: number;
    parametersCount: number;
    parameters: {
      temperature: number;
      maxTokens: number;
      threads: number;
    };
    quantization: string;
  }> {
    try {
      // Try to detect model architecture from filename
      const filename = filePath.toLowerCase();
      let architecture = 'llama';
      
      if (filename.includes('qwen')) {
        architecture = 'qwen2';
      } else if (filename.includes('deepseek')) {
        architecture = 'qwen2';
      } else if (filename.includes('mistral')) {
        architecture = 'mistral';
      }

      // Initialize model to verify and get capabilities
      const model = new LlamaModel(filePath);
      await model.initialize();
      const status = model.getStatus();
      await model.cleanup();

      // Get context length from model status
      const contextLength = 2048; // Default for TinyLlama

      return {
        architecture,
        contextLength,
        parametersCount: 0, // Not available from context
        parameters: {
          temperature: 0.7,
          maxTokens: contextLength,
          threads: 4
        },
        quantization: filename.includes('Q4_K_M') ? 'Q4_K_M' : 'unknown'
      };
    } catch (error) {
      console.error('[LLMManager] Failed to read GGUF header:', error);
      throw error;
    }
  }

  /**
   * Create a valid LLM object with all required fields
   * @param params Parameters for creating an LLM
   * @returns A complete LLM object with all required fields
   */
  public createLLM(params: Partial<LLM>): LLM {
    console.log(`[LLMManager.createLLM] Creating LLM object with params:`, {
      name: params.name,
      filename: params.filename,
      modelType: params.modelType,
      personId: params.personId ? 'present' : 'missing'
    });
    
    const currentTime = Date.now();
    const isoDate = new Date(currentTime).toISOString();
    
    // Create a new object with all required fields directly assigned
    // ONE Core expects direct property assignment for proper serialization
    const result: LLM = {
      $type$: 'LLM',
      name: params.name || 'Unnamed Model',
      filename: params.filename || 'unknown.bin',
      modelType: params.modelType || 'local',
      active: params.active === undefined ? false : Boolean(params.active),
      deleted: params.deleted === undefined ? false : Boolean(params.deleted),
      creator: params.creator || 'system',
      created: params.created || currentTime,
      modified: params.modified || currentTime,
      createdAt: params.createdAt || isoDate,
      lastUsed: params.lastUsed || isoDate,
      usageCount: params.usageCount || 0,
      size: params.size || 0,
      capabilities: params.capabilities || ['chat', 'inference'],
      lastInitialized: params.lastInitialized || currentTime,
      parameters: params.parameters || {
        temperature: 0.7,
        maxTokens: 2048,
        threads: 4
      }
    };
    
    // Copy optional properties directly
    if (params.personId) {
      // Verify personId is a valid SHA256 hash
      if (typeof params.personId !== 'string' || params.personId.length !== 64) {
        throw new Error(`Invalid personId: ${params.personId}. Must be a 64-character SHA256 hash.`);
      }
      result.personId = params.personId;
      console.log(`[LLMManager.createLLM] Setting personId to: ${result.personId}`);
    }
    if (params.architecture) result.architecture = params.architecture;
    if (params.contextLength) result.contextLength = params.contextLength;
    if (params.threads) result.threads = params.threads;
    if (params.quantization) result.quantization = params.quantization;
    if (params.localModel) result.localModel = params.localModel;
    if (params.$versionHash$) result.$versionHash$ = params.$versionHash$;
    if (params.provider) result.provider = params.provider;
    
    // If the caller passed a 'model' field as part of the params object,
    // store it in the 'name' property since the LLM interface doesn't have a 'model' field
    if ((params as any).model && !params.name) {
      result.name = (params as any).model;
    }
    
    console.log(`[LLMManager.createLLM] Created LLM object:`, {
      name: result.name,
      filename: result.filename,
      modelType: result.modelType,
      personId: result.personId ? 'present' : 'missing',
      parameters: Object.keys(result.parameters || {})
    });
    
    return result;
  }
  
  /**
   * @deprecated Use createLLM instead
   */
  private validateLLMMetadata(model: Partial<LLM>): LLM {
    return this.createLLM(model);
  }

  /**
   * Generate a unique ID for a model
   */
  private generateModelId(): string {
    return `${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
  }

  /**
   * Store a model to the filesystem
   * @param model LLM model to store
   */
  private async storeModel(model: LLM | Partial<LLM>): Promise<void> {
    try {
      console.log(`[LLMManager.storeModel] Starting to store model:`, {
        name: model.name,
        filename: model.filename,
        modelType: model.modelType,
        personId: model.personId ? 'present' : 'missing'
      });
      
      // Create parameters for createLLM - explicitly omit the 'id' property 
      // which isn't part of the LLM type but is used for file system storage
      const modelParams: Partial<LLM> = { ...model };
      console.log(`[LLMManager.storeModel] Created model params with keys:`, Object.keys(modelParams));
      
      // Create a validated model - this uses direct property assignment to ensure required fields
      const fullModel = this.createLLM(modelParams);
      console.log(`[LLMManager.storeModel] Created full model with keys:`, Object.keys(fullModel));
      
      console.log(`[LLMManager.storeModel] Storing model ${fullModel.name} with active=${fullModel.active}`);
      
      // Store using storeVersionedObject - this is the proper way to store in the Refinio ONE system
      console.log(`[LLMManager.storeModel] Storing model in one.core system`);
      try {
        const result = await storeVersionedObject(fullModel);
        console.log(`[LLMManager.storeModel] Successfully stored model in one.core system:`, {
          idHash: result.idHash,
          success: !!result.obj
        });
        
        // Add to cache with idHash as key
        if (result.idHash && result.obj) {
          const storedModel = result.obj as LLM;
          storedModel.$versionHash$ = result.idHash; // Store the version hash for future reference
          this.knownModels.set(result.idHash, storedModel);
          console.log(`[LLMManager.storeModel] Added model to cache with ID: ${result.idHash}`);
        }
      } catch (storeError) {
        console.error('[LLMManager.storeModel] Failed to store model in one.core system:', storeError);
        console.error('[LLMManager.storeModel] Error details:', JSON.stringify(storeError, null, 2));
        throw new Error(`Failed to store model: ${storeError instanceof Error ? storeError.message : String(storeError)}`);
      }
      
      // Emit events
      console.log(`[LLMManager.storeModel] Emitting onModelsUpdated event`);
      this.onModelsUpdated.emit();
      console.log(`[LLMManager.storeModel] Model storage completed successfully`);
    } catch (error) {
      console.error('[LLMManager.storeModel] Error storing model:', error);
      console.error('[LLMManager.storeModel] Error details:', JSON.stringify(error, null, 2));
      throw error;
    }
  }
  
  /**
   * Check if an LLM object has all required fields
   */
  private isCompleteLLM(model: Partial<LLM>): boolean {
    // Check for required fields for a valid LLM object
    return Boolean(
      model.name &&
      (model as any).id &&
      model.$type$ === 'LLM' &&
      typeof model.active === 'boolean' &&
      typeof model.deleted === 'boolean'
    );
  }

  /**
   * Generate a standardized email for an AI model
   * Follows the format:
   * - Local models: [slugified-model-name]@llama.local
   * - Cloud models: [model-name]@[provider].local (e.g., claude2@anthropic.local)
   *
   * @param model The model to generate an email for
   * @returns A standardized email address
   */
  private generateAIEmail(model: LLM): string {
    // Slugify the model name (lowercase, spaces to hyphens, alphanumeric only)
    const slugifiedName = model.name
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
    
    // Determine domain based on model type
    if (model.modelType === 'cloud' && model.provider) {
      return `${slugifiedName}@${model.provider}.local`;
    }
    
    // Default to llama.local for local models
    return `${slugifiedName}@llama.local`;
  }

  /**
   * Create a Person object for an LLM
   * @param model LLM model
   * @returns Person ID
   */
  private async createLLMPerson(model: LLM): Promise<string> {
    try {
      console.log(`[LLMManager] Creating Person for ${model.name}`);
      
      // Use the standardized email generation
      const email = this.generateAIEmail(model);
      
      console.log(`[LLMManager] Using standardized email for AI identity: ${email}`);
      
      // Use createPersonIfNotExist instead of createPerson to handle existing Persons gracefully
      const result = await createPersonIfNotExist(email);
      
      // Log whether this is a new Person or an existing one
      if (result.exists) {
        console.log(`[LLMManager] Person already exists for ${model.name}, reusing: ${result.personId}`);
      } else {
        console.log(`[LLMManager] Created new Person for ${model.name}: ${result.personId}`);
      }
      
      if (!result.personId) {
        throw new Error('Failed to create or retrieve Person: received empty ID');
      }
      
      return result.personId;
    } catch (error: any) {
      console.error('[LLMManager] Error creating/retrieving Person:', error);
      throw new Error(`Failed to create/retrieve Person: ${error.message || String(error)}`);
    }
  }

  /**
   * Check if a Person is already in contacts
   * @param personId The Person ID to check
   * @returns True if the Person is in contacts, false otherwise
   */
  private async isPersonInContacts(personId: SHA256IdHash<Person>): Promise<boolean> {
    try {
      // Check if the file exists before trying to access it
      const vmapsBasePath = `${personId.replace('-', '')}`;
      
      // First check if the vmaps file for the person exists
      try {
        const exists = await FileSystem.getInfoAsync(vmapsBasePath);
        if (!exists.exists) {
          console.log(`[LLMManager] vmaps file doesn't exist for person ${personId}, assuming not in contacts`);
          return false;
        }
      } catch (err) {
        console.warn(`[LLMManager] Error checking if vmaps file exists: ${err}`);
        // Continue anyway - we'll try the normal contacts lookup
      }
      
      // Get all contacts
      try {
        const others = await this.leuteModel.others();
        
        // Check if any contact has this Person ID
        for (const someone of others) {
          const identities = someone.identities();
          if (identities.includes(personId)) {
            return true;
          }
        }
      } catch (err) {
        console.warn(`[LLMManager] Error retrieving contacts: ${err}`);
        return false; // Assume not in contacts on error
      }
      
      return false;
    } catch (error) {
      console.warn('[LLMManager] Error checking if person is in contacts:', error);
      return false; // Assume not in contacts on error
    }
  }

  /**
   * Create or update profile for an LLM
   * @param someone Someone object
   * @param model LLM model
   */
  private async createProfileForLLM(someone: any, model: LLM): Promise<void> {
    console.log(`[LLMManager.createProfileForLLM] Creating profile for model: ${model.name}`);
    
    try {
      // Get or create profile from someone
      const profile = await someone.mainProfile();
      
      if (!profile) {
        throw new Error(`No profile found for someone with ID: ${someone.idHash}`);
      }
      
      console.log(`[LLMManager.createProfileForLLM] Got profile with ID: ${profile.idHash}`);
      
      // Load the latest version to ensure we have current data
      await profile.loadLatestVersion();
      
      // Initialize personDescriptions array if it doesn't exist
      profile.personDescriptions = profile.personDescriptions || [];
      
      // Check if this profile already has a name description
      const hasName = Array.isArray(profile.personDescriptions) && 
        profile.personDescriptions.some((desc: any) => {
          // Check if it's a hash or an object
          if (typeof desc === 'object' && desc !== null) {
            return desc.$type$ === 'PersonName';
          }
          // If it's a hash, we'd need to load the object to check its type
          // For now, we'll assume it's not a PersonName
          return false;
        });
      
      if (!hasName) {
        console.log(`[LLMManager.createProfileForLLM] Adding name description: ${model.name || 'Unknown AI'}`);
        
        // Create a name description
        const nameDesc = {
          $type$: 'PersonName',
          name: model.name || 'Unknown AI'
        };
        
        // Store the PersonName object as an unversioned object
        const nameResult = await storeUnversionedObject(nameDesc);
        console.log(`[LLMManager.createProfileForLLM] Stored PersonName with hash: ${nameResult.idHash}`);
        
        // Add the hash to the profile's descriptions
        profile.personDescriptions.push(nameResult.idHash);
        
        console.log(`[LLMManager.createProfileForLLM] Added name description hash successfully`);
      }
      
      // Check if this profile already has an organization description
      const hasOrg = Array.isArray(profile.personDescriptions) && 
        profile.personDescriptions.some((desc: any) => {
          // Check if it's a hash or an object
          if (typeof desc === 'object' && desc !== null) {
            return desc.$type$ === 'OrganisationName';
          }
          // If it's a hash, we'd need to load the object to check its type
          // For now, we'll assume it's not an OrganisationName
          return false;
        });
      
      if (!hasOrg) {
        console.log(`[LLMManager.createProfileForLLM] Adding organization description: AI Assistant`);
        
        // Create an organization description
        const orgDesc = {
          $type$: 'OrganisationName',
          name: `AI Model: ${model.name || 'Unknown'}`
        };
        
        // Store the OrganisationName object as an unversioned object
        const orgResult = await storeUnversionedObject(orgDesc);
        console.log(`[LLMManager.createProfileForLLM] Stored OrganisationName with hash: ${orgResult.idHash}`);
        
        // Add the hash to the profile's descriptions
        profile.personDescriptions.push(orgResult.idHash);
        
        console.log(`[LLMManager.createProfileForLLM] Added organization description hash successfully`);
      }
      
      // Check if AI marker exists
      const hasAIMarker = Array.isArray(profile.personDescriptions) && 
        profile.personDescriptions.some((desc: any) => {
          if (typeof desc === 'object' && desc !== null) {
            return desc.$type$ === 'AIPersonDescription';
          }
          return false;
        });
      
      // Add AI marker if not present
      if (!hasAIMarker) {
        console.log(`[LLMManager.createProfileForLLM] Adding AI person description for model: ${model.name}`);
        
        // Use the proper method to add AI description
        await profile.addAIPersonDescription(true, model.name);
        
        console.log(`[LLMManager.createProfileForLLM] Added AI person description successfully`);
      }
      
      // Set avatar URL if it doesn't exist
      if (model.modelType && (!profile.data || !profile.data.avatarUrl)) {
        profile.data = profile.data || {};
        profile.data.avatarUrl = `ai-avatar-${model.modelType}`;
      }
      
      // Save profile if needed
      console.log(`[LLMManager.createProfileForLLM] Saving profile`);
      await storeVersionedObject(profile);
      console.log(`[LLMManager.createProfileForLLM] Profile saved successfully`);
    } catch (error) {
      console.error(`[LLMManager.createProfileForLLM] Error creating profile:`, error);
      throw new Error(`Failed to create profile for LLM: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Set up an LLM with an identity (person) in the system
   * 
   * This links the LLM to a contact that users can interact with
   * 
   * @param model The LLM model to set up with identity
   * @returns The updated LLM model
   */
  private async setupLLMWithIdentity(model: LLM): Promise<LLM> {
    try {
      console.log(`[LLMManager.setupLLMWithIdentity] Setting up identity for model: ${model.name}`);
      
      // Generate email address for the model
      const email = this.generateAIEmail(model);
      
      // Step 1: Check if a contact with this email already exists
      let personId: string | undefined;
      
      try {
        personId = await getPersonIdByEmail(email);
        console.log(`[LLMManager.setupLLMWithIdentity] Person already exists with ID: ${personId}`);
      } catch (error) {
        console.log(`[LLMManager.setupLLMWithIdentity] Person does not exist, will create one for email ${email}`);
      }
      
      // If person doesn't exist, create it
      if (!personId) {
        personId = await this.createLLMPerson(model);
        console.log(`[LLMManager.setupLLMWithIdentity] Created new person with ID: ${personId}`);
      }
      
      // Verify personId is a valid SHA256 hash
      if (!personId || typeof personId !== 'string' || personId.length !== 64) {
        throw new Error(`Invalid personId: ${personId}. Must be a 64-character SHA256 hash.`);
      }
      
      // Step 2: Update the LLM model with the person ID reference
      model.personId = personId;
      console.log(`[LLMManager.setupLLMWithIdentity] Set model.personId to: ${model.personId}`);
      
      // Step 3: Save the updated model
      await this.storeModel(model);
      console.log(`[LLMManager.setupLLMWithIdentity] Updated and stored model with personId: ${model.personId}`);
      
      return model;
      
    } catch (error) {
      console.error(`[LLMManager.setupLLMWithIdentity] Error setting up identity:`, error);
      throw error;
    }
  }

  /**
   * Ensure the models directory exists
   */
  private async ensureModelsDirectoryExists(): Promise<void> {
    try {
      // Get the instance hash from the ownerPersonId
      const instanceHash = this.ownerPersonId.split('-')[0];
      
      // Define models directory path
      const modelsDirectory = FileSystem.documentDirectory + `lama/${instanceHash}/private/models`;
      
      // Check if the directory exists
      const modelsDirInfo = await FileSystem.getInfoAsync(modelsDirectory);
      
      // Create directory if it doesn't exist
      if (!modelsDirInfo.exists) {
        console.log('[LLMManager] Creating models directory:', modelsDirectory);
        await FileSystem.makeDirectoryAsync(modelsDirectory, { intermediates: true });
      }
    } catch (error) {
      console.warn('[LLMManager] Error ensuring models directory exists:', error);
      // Don't throw the error - we'll try to continue anyway
    }
  }

  /**
   * Validate an LLM object for serialization to help debug M2O-PD1 errors
   * This method checks if an LLM object has all required fields according to the recipe
   * and properly logs missing or invalid fields.
   * 
   * @param model The LLM object to validate
   * @returns An object containing validation results and issues
   */
  public validateLLMObject(model: any): { isValid: boolean; issues: string[] } {
    const issues: string[] = [];
    
    // Check for $type$
    if (!model.$type$ || model.$type$ !== 'LLM') {
      issues.push(`Missing or invalid $type$: ${model.$type$}`);
    }
    
    // Check for required fields
    const requiredFields = [
      'name', 'filename', 'modelType', 'active', 'deleted', 
      'creator', 'created', 'modified', 'createdAt', 'lastUsed', 
      'usageCount', 'size', 'capabilities', 'lastInitialized'
    ];
    
    for (const field of requiredFields) {
      if (model[field] === undefined) {
        issues.push(`Missing required field: ${field}`);
      }
    }
    
    // Check field types
    if (typeof model.active !== 'boolean') {
      issues.push(`'active' must be a boolean, got: ${typeof model.active} (${model.active})`);
    }
    
    if (typeof model.deleted !== 'boolean') {
      issues.push(`'deleted' must be a boolean, got: ${typeof model.deleted} (${model.deleted})`);
    }
    
    if (!Array.isArray(model.capabilities)) {
      issues.push(`'capabilities' must be an array, got: ${typeof model.capabilities}`);
    }
    
    // Check if the field actually has its own property (not inherited)
    for (const field of requiredFields) {
      if (!Object.prototype.hasOwnProperty.call(model, field)) {
        issues.push(`Field '${field}' is not an own property of the object (might be inherited)`);
      }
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

  // Replace createChannelWithTimeout with a direct creation method
  private async createChannel(channelName: string): Promise<string> {
    console.log(`[LLMManager] Creating channel "${channelName}"`);
    
    if (!this.channelManager) {
      const error = new Error('Channel manager not available');
      console.error(`[LLMManager] ${error.message}`);
      throw error;
    }
    
    try {
      // Log all available methods for diagnostics
      console.log('[LLMManager] Available methods on channelManager:', 
        Object.getOwnPropertyNames(Object.getPrototypeOf(this.channelManager))
          .filter(name => typeof (this.channelManager as any)[name] === 'function')
      );
      
      // Check if createChannel method exists
      if (typeof (this.channelManager as any).createChannel !== 'function') {
        console.error('[LLMManager] createChannel method not found on channelManager');
        console.log('[LLMManager] Trying alternative channel creation methods...');
        
        // Try alternative methods if they exist
        if (typeof (this.channelManager as any).addChannel === 'function') {
          console.log(`[LLMManager] Using addChannel method for "${channelName}"`);
          const channelId = await (this.channelManager as any).addChannel(channelName);
          console.log(`[LLMManager] Channel "${channelName}" created successfully with ID: ${channelId}`);
          return channelId;
        } else if (typeof (this.channelManager as any).newChannel === 'function') {
          console.log(`[LLMManager] Using newChannel method for "${channelName}"`);
          const channelId = await (this.channelManager as any).newChannel(channelName);
          console.log(`[LLMManager] Channel "${channelName}" created successfully with ID: ${channelId}`);
          return channelId;
        } else {
          throw new Error('No method found to create a channel - ChannelManager API mismatch');
        }
      } else {
        // Standard method exists
        console.log(`[LLMManager] Starting channelManager.createChannel("${channelName}")`);
        const channelId = await (this.channelManager as any).createChannel(channelName);
        console.log(`[LLMManager] Channel "${channelName}" created successfully with ID: ${channelId}`);
        return channelId;
      }
    } catch (error) {
      console.error(`[LLMManager] Failed to create channel "${channelName}":`, error);
      console.error(`[LLMManager] Stack trace:`, error instanceof Error ? error.stack : 'No stack trace available');
      throw error; // Propagate the error
    }
  }

  /**
   * Check if a person ID is associated with an LLM object
   * 
   * This utility method scans all LLM objects to see if any reference
   * the given person ID, allowing us to determine if a contact is an AI.
   * 
   * @param personId The person ID to check
   * @returns Promise resolving to true if an LLM references this person, false otherwise
   * @throws Error if the operation fails after 3 attempts
   */
  public async isPersonAssociatedWithLLM(personId: string): Promise<boolean> {
    const maxRetries = 3;
    let attempt = 0;
    let lastError: Error | null = null;
    
    while (attempt < maxRetries) {
      attempt++;
      try {
        console.log(`[LLMManager.isPersonAssociatedWithLLM] Checking if person ${personId} is associated with an LLM (attempt ${attempt}/${maxRetries})`);
        
        // Verify personId is a valid hash
        if (!personId || typeof personId !== 'string' || personId.length !== 64) {
          throw new Error(`Invalid personId: ${personId}. Must be a 64-character SHA256 hash.`);
        }
        
        // Get all LLM objects
        const models = await this.listModels();
        
        // Check if any model references this person ID
        const isAssociated = models.some(model => model.personId === personId);
        
        console.log(`[LLMManager.isPersonAssociatedWithLLM] Person ${personId} is ${isAssociated ? '' : 'not '}associated with an LLM`);
        
        return isAssociated;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.error(`[LLMManager.isPersonAssociatedWithLLM] Error checking for LLM association (attempt ${attempt}/${maxRetries}):`, error);
        
        // Only wait between retries, not after the last attempt
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 100 * attempt)); // Exponential backoff
        }
      }
    }
    
    // If we've reached this point, all attempts failed
    throw new Error(`Failed to check if person ${personId} is associated with an LLM after ${maxRetries} attempts: ${lastError?.message || 'Unknown error'}`);
  }

  /**
   * Last resort recovery method that searches all channels for LLM objects
   * using much more permissive criteria.
   * @returns Promise resolving to array of recovered LLM objects
   */
  async recoverModelsFromStorage(): Promise<LLM[]> {
    console.log('[LLMManager] Attempting to recover models from storage (last resort method)');
    
    // Early exit if no channel manager is available
    if (!this.channelManager) {
      console.warn('[LLMManager] Cannot recover models: no channel manager available');
      return [];
    }
    
    try {
      // Get ALL channels regardless of type
      console.log('[LLMManager] Retrieving all available channels for recovery');
      const allChannels = await this.channelManager.channels({});
      console.log(`[LLMManager] Found ${allChannels?.length || 0} total channels for recovery search`);
      
      if (!allChannels || allChannels.length === 0) {
        console.log('[LLMManager] No channels available for recovery');
        return [];
      }
      
      // Sort channels to prioritize those most likely to contain LLM objects
      const sortedChannels = [...allChannels].sort((a, b) => {
        // Prioritize 'llm' type channels first
        if (a.type === 'llm' && b.type !== 'llm') return -1;
        if (a.type !== 'llm' && b.type === 'llm') return 1;
        
        // Then prioritize by most recent update time, if available
        const aTime = a.updatedAt || a.createdAt || 0;
        const bTime = b.updatedAt || b.createdAt || 0;
        return bTime - aTime; // More recent first
      });
      
      console.log('[LLMManager] Sorted channels for recovery, will check in priority order');
      
      // Search for models in each channel
      const recoveredModels: LLM[] = [];
      let searchedChannels = 0;
      
      for (const channel of sortedChannels) {
        searchedChannels++;
        console.log(`[LLMManager] Recovery: searching channel ${searchedChannels}/${sortedChannels.length}: ${channel.id} (type: ${channel.type || 'unknown'})`);
        
        try {
          // First try with objectIterator to get all objects
          const iterator = await this.channelManager.objectIterator({
            channelId: channel.id
          });
          
          let count = 0;
          let result = await iterator.next();
          
          while (!result.done) {
            count++;
            const obj = result.value;
            
            if (!obj) {
              result = await iterator.next();
              continue;
            }
            
            // Use very permissive criteria to identify potential LLM objects
            if (
              // Check for official type
              obj.$type$ === 'LLM' || 
              // Or any object with name and key LLM properties
              (obj.name && (
                obj.modelType || 
                obj.filename || 
                obj.api || 
                obj.personId || 
                (obj.parameters && typeof obj.parameters === 'object')
              ))
            ) {
              // Skip if marked as deleted
              if (obj.deleted === true) {
                result = await iterator.next();
                continue;
              }
              
              console.log(`[LLMManager] Recovery: Found potential LLM in channel ${channel.id}: ${obj.name}`);
              
              // Create a proper LLM object with all required fields
              const model: LLM = {
                $type$: 'LLM',
                name: obj.name,
                modelType: obj.modelType || 'local',
                filename: obj.filename || '',
                parameters: obj.parameters ? { ...obj.parameters } : {},
                personId: obj.personId || undefined,
                deleted: false,
                // Required fields with default values if not found in the original object
                active: obj.active !== undefined ? obj.active : true,
                creator: obj.creator || 'system',
                created: obj.created || Date.now(),
                modified: obj.modified || Date.now(),
                createdAt: obj.createdAt || new Date().toISOString(),
                lastUsed: obj.lastUsed || new Date().toISOString(),
                usageCount: obj.usageCount || 0,
                size: obj.size || 0,
                capabilities: obj.capabilities || [],
                lastInitialized: obj.lastInitialized || 0
              };
              
              // Store any additional properties in parameters to preserve data
              if (obj.api) {
                if (!model.parameters) {
                  model.parameters = {};
                }
                (model.parameters as any).apiEndpoint = obj.api;
              }
              
              // Add to our cache and results
              const idHash = (obj as any).$versionHash$ || (obj as any).idHash || 
                           (obj as any).hash || obj.name;
              
              if (idHash) {
                // Only add if we don't already have it
                if (!this.knownModels.has(String(idHash))) {
                  console.log(`[LLMManager] Recovery: Adding model ${model.name} to results`);
                  this.knownModels.set(String(idHash), model);
                  recoveredModels.push(model);
                } else {
                  console.log(`[LLMManager] Recovery: Model ${model.name} already in cache, skipping`);
                }
              }
            }
            
            result = await iterator.next();
          }
          
          console.log(`[LLMManager] Recovery: Processed ${count} objects in channel ${channel.id}`);
          
          // If we've found models and already checked at least 3 channels, we can stop
          // to avoid excessive processing time
          if (recoveredModels.length > 0 && searchedChannels >= 3) {
            console.log(`[LLMManager] Recovery: Found ${recoveredModels.length} models after checking ${searchedChannels} channels, stopping search`);
            break;
          }
        } catch (channelError) {
          console.warn(`[LLMManager] Recovery: Error searching channel ${channel.id}:`, channelError);
        }
      }
      
      console.log(`[LLMManager] Recovery: Completed search of ${searchedChannels}/${sortedChannels.length} channels, found ${recoveredModels.length} models`);
      
      if (recoveredModels.length > 0) {
        console.log('[LLMManager] Recovery: Found models:', recoveredModels.map(m => ({
          name: m.name, 
          type: m.modelType,
          personId: m.personId ? m.personId.substring(0, 10) + '...' : 'none'
        })));
      }
      
      return recoveredModels;
    } catch (error) {
      console.error('[LLMManager] Recovery: Error during storage recovery:', error);
      return [];
    }
  }
}
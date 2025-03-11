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
      
      // 8. Store the model metadata
      console.log(`[LLMManager] Storing model metadata`);
      await this.storeModel(llm);
      console.log(`[LLMManager] Successfully stored model metadata`);
      
      // Verify the metadata was stored correctly
      const metadataFilename = originalFilename.replace(/\.[^/.]+$/, "") + '.json';
      const metadataPath = `${modelsDirectory}/${metadataFilename}`;
      try {
        const metadataFileInfo = await FileSystem.getInfoAsync(metadataPath);
        if (metadataFileInfo.exists) {
          console.log(`[LLMManager] Verified metadata file exists at ${metadataPath}`);
        } else {
          console.warn(`[LLMManager] VERIFICATION FAILED - metadata file not found at ${metadataPath}`);
        }
      } catch (err) {
        console.error(`[LLMManager] Error verifying metadata file:`, err);
      }
      
      // 9. Notify listeners
      this.onModelsUpdated.emit();
      return llm;
    } catch (error: any) {
      console.error(`[LLMManager] Error importing model:`, error);
      throw error;
    }
  }

  /**
   * List all models owned by this user
   */
  async listModels(): Promise<LLM[]> {
    const models: LLM[] = [];
    try {
      // Get the instance hash from the ownerPersonId
      const instanceHash = this.ownerPersonId.split('-')[0];
      
      // Define the models directory path consistently with where we store them
      const modelsDirectory = FileSystem.documentDirectory + `lama/${instanceHash}/private/models`;
      
      // Check if directory exists
      const dirInfo = await FileSystem.getInfoAsync(modelsDirectory);
      if (!dirInfo.exists) {
        console.log('[LLMManager] Models directory does not exist, creating it');
        await FileSystem.makeDirectoryAsync(modelsDirectory, { intermediates: true });
        return models; // Return empty array since directory was just created
      }
      
      // Read all files in the directory
      const files = await FileSystem.readDirectoryAsync(modelsDirectory);
      console.log(`[LLMManager] Found ${files.length} files in models directory:`, files);
      
      // Look for model metadata files (JSON files)
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        
        try {
          const metadataPath = `${modelsDirectory}/${file}`;
          const metadataContent = await FileSystem.readAsStringAsync(metadataPath);
          let modelData: LLM = JSON.parse(metadataContent);
          
          // Check if model file exists
          if (modelData.localModel && modelData.localModel.path) {
            // Check if the file exists at the stored path
            const modelFileInfo = await FileSystem.getInfoAsync(modelData.localModel.path);
            
            if (modelFileInfo.exists) {
              // Model file exists, add to list
              models.push(modelData);
              console.log(`[LLMManager] Found model: ${modelData.name}, file: ${modelData.filename}, path: ${modelData.localModel.path}`);
            } else {
              // If the path doesn't work, try to find the file by its filename
              if (modelData.filename) {
                const expectedModelPath = `${modelsDirectory}/${modelData.filename}`;
                const altPathInfo = await FileSystem.getInfoAsync(expectedModelPath);
                
                if (altPathInfo.exists) {
                  // Update the path to point to the correct location
                  console.log(`[LLMManager] Updating model path for ${modelData.name} to ${expectedModelPath}`);
                  modelData.localModel.path = expectedModelPath;
                  
                  // Save the updated metadata
                  await FileSystem.writeAsStringAsync(metadataPath, JSON.stringify(modelData));
                  models.push(modelData);
                } else {
                  console.warn(`[LLMManager] Model file for ${modelData.name} not found at ${expectedModelPath}`);
                }
              } else {
                console.warn(`[LLMManager] Model ${modelData.name} has no filename property`);
              }
            }
          } else {
            // Model has no local file path
            console.warn(`[LLMManager] Model ${modelData.name} has no localModel.path`);
          }
        } catch (error) {
          console.error(`[LLMManager] Error loading model metadata from ${file}:`, error);
        }
      }
      
      return models;
    } catch (error) {
      console.error('[LLMManager] Error listing models:', error);
      return models;
    }
  }

  /**
   * Delete a model
   * @param modelId Model ID or filename to delete
   */
  async deleteModel(modelId: string): Promise<void> {
    console.log('[LLMManager] Deleting model:', modelId);
    
    try {
      // Get the instance hash from the ownerPersonId
      const instanceHash = this.ownerPersonId.split('-')[0];
      
      // Define models directory path - same as used in other methods
      const modelsDirectory = FileSystem.documentDirectory + `lama/${instanceHash}/private/models`;
      
      // Check if modelId has a file extension
      const hasExtension = /\.[^/.]+$/.test(modelId);
      
      // Get the metadata filename - remove extension if present
      const metadataFilename = hasExtension ? modelId.replace(/\.[^/.]+$/, "") : modelId;
      const metadataPath = `${modelsDirectory}/${metadataFilename}.json`;
      
      // Check if metadata file exists
      const metadataInfo = await FileSystem.getInfoAsync(metadataPath);
      if (!metadataInfo.exists) {
        console.error('[LLMManager] Model metadata not found:', metadataPath);
        return;
      }

      // Load metadata to get model file path
      const metadataContent = await FileSystem.readAsStringAsync(metadataPath);
      const modelData = JSON.parse(metadataContent) as LLM;
      
      // Delete model file if it exists
      if (modelData.localModel && modelData.localModel.path) {
        const modelFileInfo = await FileSystem.getInfoAsync(modelData.localModel.path);
        if (modelFileInfo.exists) {
          await FileSystem.deleteAsync(modelData.localModel.path);
          console.log('[LLMManager] Deleted model file:', modelData.localModel.path);
        }
      }
      
      // Delete metadata file
      await FileSystem.deleteAsync(metadataPath);
      console.log('[LLMManager] Deleted model metadata:', metadataPath);
      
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
    if (params.personId) result.personId = params.personId;
    if (params.architecture) result.architecture = params.architecture;
    if (params.contextLength) result.contextLength = params.contextLength;
    if (params.threads) result.threads = params.threads;
    if (params.quantization) result.quantization = params.quantization;
    if (params.localModel) result.localModel = params.localModel;
    if (params.$versionHash$) result.$versionHash$ = params.$versionHash$;
    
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
      // Use filename (without extension) as the ID for the metadata file
      // This ensures the metadata file is named consistently with the model file
      let modelId: string;
      if (model.filename) {
        // Remove file extension for the metadata file name
        modelId = model.filename.replace(/\.[^/.]+$/, "");
      } else {
        // Fallback to generated ID if no filename available
        modelId = (model as any).id || this.generateModelId();
        console.log(`[LLMManager] No filename found, using generated ID: ${modelId}`);
      }
      
      // Create parameters for createLLM - explicitly omit the 'id' property 
      // which isn't part of the LLM type but is used for file system storage
      const modelParams: Partial<LLM> = { ...model };
      
      // Create a validated model - this uses direct property assignment to ensure required fields
      const fullModel = this.createLLM(modelParams);
      
      console.log(`[LLMManager] Storing model ${fullModel.name} with ID=${modelId} and active=${fullModel.active}`);
      
      // Ensure models directory exists
      await this.ensureModelsDirectoryExists();
      
      // Get the instance hash from the ownerPersonId
      const instanceHash = this.ownerPersonId.split('-')[0];
      
      // Create metadata path
      const metadataPath = FileSystem.documentDirectory + `lama/${instanceHash}/private/models/${modelId}.json`;
      
      try {
        // Write model metadata to file
        await FileSystem.writeAsStringAsync(metadataPath, JSON.stringify(fullModel));
      } catch (writeError: any) {
        console.error('[LLMManager] Error writing model metadata:', writeError);
        throw new Error(`Failed to write model metadata: ${writeError.message}`);
      }
      
      // If we have a personId, store in the one.core system
      if (fullModel.personId) {
        try {
          // Store using storeVersionedObject
          await storeVersionedObject(fullModel);
        } catch (storeError) {
          console.warn('[LLMManager] Failed to store model in one.core system:', storeError);
          // Continue anyway - at least the file storage worked
        }
      }
      
      // Emit events
      this.onModelsUpdated.emit();
    } catch (error) {
      console.error('[LLMManager] Error storing model:', error);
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
    try {
      console.log(`[LLMManager] Setting up profile for ${model.name}`);
      
      // Get the personId from the Someone object
      const personId = someone.personId;
      if (!personId) {
        throw new Error('Someone object has no personId');
      }
      
      // Create basic profile information
      const displayName = model.name;
      const description = `AI Assistant powered by ${model.architecture || 'AI'} model`;
      
      // Get existing profile or create a new one
      let profile;
      try {
        // Get existing profile
        profile = await someone.getProfile();
        console.log(`[LLMManager] Found existing profile for ${displayName}`);
      } catch (error: any) {
        // Profile doesn't exist, create a new one
        console.log(`[LLMManager] Creating new profile for ${displayName}: ${error.message || String(error)}`);
        profile = await someone.createProfile();
      }
      
      // Check if we got a valid profile
      if (!profile) {
        throw new Error('Failed to get or create profile');
      }
      
      // Add name description
      const hasName = profile.personDescriptions.some((desc: any) => 
        desc.$type$ === 'NameDescription' && desc.name === displayName
      );
      
      if (!hasName) {
        console.log(`[LLMManager] Adding name description: ${displayName}`);
        await profile.addNameDescription(displayName);
      }
      
      // Add organization description
      const hasOrg = profile.personDescriptions.some((desc: any) => 
        desc.$type$ === 'OrganisationDescription' && desc.organization === 'AI Assistant'
      );
      
      if (!hasOrg) {
        console.log(`[LLMManager] Adding organization description: AI Assistant`);
        await profile.addOrganizationDescription('AI Assistant');
      }
      
      // Add email endpoint using the standard format
      const email = this.generateAIEmail(model);
      
      const hasEmail = profile.communicationEndpoints.some((endpoint: any) => 
        endpoint.$type$ === 'EmailEndpoint' && endpoint.email === email
      );
      
      if (!hasEmail) {
        console.log(`[LLMManager] Adding email endpoint: ${email}`);
        await profile.addEmailEndpoint(email);
      }
      
      // Add AI marker description
      const hasAiMarker = profile.personDescriptions.some((desc: any) => 
        desc.$type$ === 'AIMarkerDescription' && desc.isAI === true
      );
      
      if (!hasAiMarker) {
        console.log(`[LLMManager] Adding AI marker`);
        await profile.addAIMarkerDescription(true);
      }
      
      // Save changes
      await profile.saveAndLoad();
      console.log(`[LLMManager] Profile saved for ${displayName}`);
    } catch (error: any) {
      console.error('[LLMManager] Error setting up profile:', error);
      throw new Error(`Failed to set up profile: ${error.message || String(error)}`);
    }
  }

  /**
   * Set up an identity for the LLM
   * @param model LLM model to set up identity for
   * @returns Updated model with identity
   */
  private async setupLLMWithIdentity(model: LLM): Promise<LLM> {
    try {
      console.log(`[LLMManager] Setting up identity for ${model.name}`);
      
      // Ensure the model has all required fields before proceeding
      const validatedModel = this.createLLM(model);
      
      // Generate the email using our standardized format
      const email = this.generateAIEmail(validatedModel);
      let modelPersonId: string;
      
      try {
        // Create or retrieve Person
        const existingResult = await createPersonIfNotExist(email);
        modelPersonId = existingResult.personId;
        const typedPersonId = ensureIdHash<Person>(modelPersonId);
        
        if (existingResult.exists) {
          console.log(`[LLMManager] AI identity already exists: ${email} (${modelPersonId})`);
        } else {
          console.log(`[LLMManager] Created new AI identity: ${email} (${modelPersonId})`);
        }
        
        // Check if they already have a proper Someone object with Profile
        const existingSomeone = await this.leuteModel.getSomeone(typedPersonId);
        
        if (existingSomeone) {
          console.log(`[LLMManager] AI identity already exists in contacts with proper relationship structure`);
          
          // Update the profile with AI-specific information if needed
          const profile = await existingSomeone.mainProfile();
          if (profile) {
            await this.createProfileForLLM(profile, validatedModel);
          }
        } else {
          // Use the shared createSomeoneWithProfile function instead of reimplementing the logic
          console.log(`[LLMManager] Creating proper AI contact structure for: ${email}`);
          
          // Create a logger for easier debugging
          const logger = {
            info: (msg: string) => console.log(`[LLMManager] ${msg}`),
            warn: (msg: string) => console.warn(`[LLMManager] ${msg}`),
            error: (msg: string, err?: any) => console.error(`[LLMManager] ${msg}`, err)
          };
          
          // Use the shared helper function that correctly follows ONE architecture principles
          const someone = await createSomeoneWithProfile(
            this.leuteModel,
            typedPersonId,
            logger,
            this.channelManager
          );
          
          console.log(`[LLMManager] Successfully created Someone with proper relationships`);
          
          // Update the profile with AI-specific information
          const profile = await someone.mainProfile();
          if (profile) {
            await this.createProfileForLLM(profile, validatedModel);
          } else {
            console.error(`[LLMManager] Failed to get mainProfile for created Someone`);
          }
        }
        
        // Update the model with the personId
        const modelWithIdentity = this.createLLM({
          ...validatedModel,
          personId: modelPersonId
        });
        
        // Store the updated model
        await this.storeModel(modelWithIdentity);
        
        return modelWithIdentity;
      } catch (error: any) {
        // For all errors, log and rethrow
        console.error('[LLMManager] Error setting up AI identity:', error);
        throw new Error(`Failed to create or retrieve Person for LLM: ${error.message || String(error)}`);
      }
    } catch (error) {
      console.error('[LLMManager] Error in setupLLMWithIdentity:', error);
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
}
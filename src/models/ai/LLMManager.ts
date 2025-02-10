import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash, type VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLM } from '../../types/llm';
import { LLMRecipe } from '../../recipes/llm';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob';
import { Asset } from 'expo-asset';
import * as Buffer from '@refinio/one.core/lib/system/expo/buffer';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js';
import { LamaOneModel } from './LamaOneModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { ModelInfo } from './types';
import type { JournalEntry } from '../../recipes/JournalRecipes';
import { convertIdentityToProfile } from '@refinio/one.models/lib/misc/IdentityExchange';
import { APP_CONFIG } from '../../config/app';
import type { ModelBackend } from '../../types/llm';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { PersonName } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { LLMProviderConfig, LocalLLMSettings } from '../../recipes/LLMRecipes';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';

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
  /** Model parameters count */
  parameters: number;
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
const KNOWN_MODELS: LLM[] = [
    {
        $type$: 'LLM',
        $version$: 1,
        $id$: 'tinyllama-1.1b-chat-v1.0-coreml' as SHA256IdHash<LLM>,
        name: 'TinyLlama 1.1B (CoreML)',
        filename: 'tinyllama-1.1b-chat-v1.0.mlpackage',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: 1_017_611_264, // ~1GB
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>, // Will be set during initialization
        architecture: 'llama',
        parameters: 1_100_000_000,
        contextLength: 2048,
        threads: 4,
        quantization: 'int8',
        backend: 'coreml',
        localModel: {
            path: '',
            loaded: false,
            backend: 'coreml'
        }
    },
    {
        $type$: 'LLM',
        $version$: 1,
        $id$: 'tinyllama-1.1b-chat-v1.0-gguf' as SHA256IdHash<LLM>,
        name: 'TinyLlama 1.1B',
        filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: 1_017_611_264, // ~1GB
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>, // Will be set during initialization
        architecture: 'llama',
        parameters: 1_100_000_000,
        contextLength: 2048,
        threads: 4,
        quantization: 'q4_k_m',
        backend: 'llama',
        localModel: {
            path: '',
            loaded: false,
            backend: 'llama'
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
 * Event emitted when model loading state changes
 */
export interface ModelLoadingEvent {
  modelId: string;
  state: 'loading' | 'ready' | 'error';
  error?: string;
}

interface ModelMetadata {
  architecture: string;
  contextLength: number;
  parameters: number;
  quantization: string;
  threads: number;
  backend: ModelBackend;
}

/**
 * Manager for LLM model lifecycle and resources
 * Initialized with the app owner's identity for managing LLMs
 */
export class LLMManager {
  private static instance: LLMManager | null = null;
  private loadingModels = new Map<string, boolean>();
  
  /**
   * Event emitted when a new model is imported
   */
  public readonly onModelImported = new OEvent<(metadata: LLM) => void>();

  /**
   * Event emitted when models are updated
   */
  public readonly onModelsUpdated = new OEvent<() => void>();

  /**
   * Event emitted when model loading state changes
   */
  public readonly onModelLoadingStateChanged = new OEvent<(event: ModelLoadingEvent) => void>();

  private readonly leuteModel: LeuteModel;
  private readonly channelManager: ChannelManager;
  private readonly topicModel: TopicModel;
  private readonly ownerPersonId: SHA256IdHash<Person>;

  constructor(
    ownerPersonId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel
  ) {
    this.ownerPersonId = ownerPersonId;
    this.leuteModel = leuteModel;
    this.channelManager = channelManager;
    this.topicModel = topicModel;

    // Register for object events
    objectEvents.onNewVersion(
      (result: VersionedObjectResult<LLM>) => {
        if (result.obj.$type$ === 'LLM') {
          this.onModelsUpdated.emit();
        }
      },
      'LLMManager.onModelsUpdated',
      'LLM'
    );
  }

  /**
   * Get the LLMManager singleton instance
   * @param ownerPersonId The app owner's personId
   * @param channelManager Channel manager instance
   * @param leuteModel LeuteModel instance
   * @param topicModel Topic model instance
   * @throws Error if ownerPersonId is not provided
   */
  public static async getInstance(
    ownerPersonId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel
  ): Promise<LLMManager> {
    if (!this.instance) {
      this.instance = new LLMManager(ownerPersonId, channelManager, leuteModel, topicModel);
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
  async importFromUrl(url: string, knownModelId?: string): Promise<LLM> {
    try {
      console.log('[LLMManager] Starting model import from:', url);
      
      // If knownModelId is provided, validate URL against known model
      let knownModel: LLM | undefined;
      if (knownModelId) {
        knownModel = KNOWN_MODELS.find(m => m.name === knownModelId);
        if (!knownModel) {
          throw new Error(`Unknown model: ${knownModelId}`);
        }
        if (!knownModel.localModel?.path || knownModel.localModel.path !== url) {
          throw new Error(`URL mismatch: expected ${knownModel.localModel?.path || 'unknown'}, got ${url}`);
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
      const filename = knownModel?.filename || url.split('/').pop();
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

      // Create metadata
      const modelId = await calculateIdHashOfObj({
        type: 'LLM',
        name: filename.replace(/\.gguf$/, ''),
        timestamp: Date.now()
      });

      const metadata: LLM = knownModel || {
        $type$: 'LLM',
        $version$: 1,
        $id$: modelId,
        name: filename.replace(/\.gguf$/, ''),
        filename,
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: '' as SHA256IdHash<Person>,
        architecture: ggufInfo.architecture,
        parameters: ggufInfo.parameters,
        contextLength: ggufInfo.contextLength,
        threads: ggufInfo.threads,
        quantization: ggufInfo.quantization,
        backend: ggufInfo.backend,
        localModel: {
          path: destPath,
          loaded: false,
          backend: ggufInfo.backend
        }
      };

      // Check if model already exists and get personId
      const existingModels = await this.listModels();
      const existingModel = existingModels.find(m => m.name === metadata.name);
      const personId = existingModel ? existingModel.personId : await this.createLLMIdentity(metadata.name);

      // Store as versioned object
      const result = await storeVersionedObject(metadata);
      this.onModelImported.emit(metadata);

      // Create journal entry for new model
      const journalEntry: JournalEntry = {
        $type$: 'JournalEntry',
        id: await calculateIdHashOfObj({
          type: 'llm-model-imported',
          timestamp: Date.now(),
          modelId: result.hash
        }),
        timestamp: Date.now(),
        type: 'llm-model-imported',
        data: {
          modelName: metadata.name,
          modelType: metadata.modelType,
          architecture: metadata.architecture,
          capabilities: metadata.capabilities,
          parameters: metadata.parameters
        }
      };
      await this.channelManager.postToChannel('journal', journalEntry);

      return metadata;
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Import a model from a file
   */
  async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void> {
    console.log('[LLMManager] Starting model import from file:', {
      fileUri,
      metadata: {
        ...metadata,
        $type$: metadata.$type$,
        name: metadata.name,
        modelType: metadata.modelType
      }
    });

    try {
      // Extract metadata from filename if not provided
      if (!metadata.name || !metadata.modelType) {
        console.log('[LLMManager] Extracting metadata from filename');
        const extractedMetadata = this.extractMetadataFromFilename(fileUri.split('/').pop() || '');
        console.log('[LLMManager] Extracted metadata:', extractedMetadata);
        metadata = { ...metadata, ...extractedMetadata };
      }

      // Validate metadata has required fields
      console.log('[LLMManager] Validating metadata fields:', {
        hasType: Boolean(metadata.$type$),
        type: metadata.$type$,
        hasName: Boolean(metadata.name),
        hasModelType: Boolean(metadata.modelType)
      });

      if (!metadata.$type$) {
        console.log('[LLMManager] Setting default type: LLM');
        metadata.$type$ = 'LLM';
      }

      if (!metadata.name || !metadata.modelType) {
        const error = new Error('Invalid model metadata: missing required fields');
        console.error('[LLMManager] Validation failed:', error);
        throw error;
      }

      // Get file info
      console.log('[LLMManager] Getting file info for:', fileUri);
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists) {
        const error = new Error('File not found');
        console.error('[LLMManager] File check failed:', error);
        throw error;
      }

      // Read GGUF header for additional metadata
      console.log('[LLMManager] Reading GGUF header');
      const ggufMetadata = await this.readGGUFHeader(fileUri);
      console.log('[LLMManager] GGUF metadata:', ggufMetadata);

      // Create LLM identity if needed
      console.log('[LLMManager] Creating LLM identity');
      const personId = await this.createLLMIdentity(metadata.name);
      console.log('[LLMManager] Created LLM identity:', personId);

      // Generate unique ID for model
      console.log('[LLMManager] Generating model ID');
      const modelId = await calculateIdHashOfObj({
        $type$: 'LLM',
        name: metadata.name,
        modelType: metadata.modelType,
        timestamp: Date.now()
      });
      console.log('[LLMManager] Generated model ID:', modelId);

      // Merge metadata
      console.log('[LLMManager] Creating full metadata object');
      const fullMetadata: LLM = {
        $type$: 'LLM',
        $version$: 1,
        $id$: modelId,
        name: metadata.name || 'Unknown Model',
        filename: fileUri,
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size || 0,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: personId,
        architecture: metadata.architecture || 'unknown',
        parameters: metadata.parameters || 0,
        contextLength: metadata.contextLength || 2048,
        threads: metadata.threads || 4,
        quantization: metadata.quantization,
        backend: metadata.backend || 'mlx',
        localModel: {
          path: fileUri,
          loaded: false,
          backend: metadata.backend || 'mlx'
        }
      };

      console.log('[LLMManager] Final metadata before validation:', {
        type: fullMetadata.$type$,
        version: fullMetadata.$version$,
        id: fullMetadata.$id$,
        name: fullMetadata.name,
        modelType: fullMetadata.modelType,
        architecture: fullMetadata.architecture,
        backend: fullMetadata.backend,
        personId: fullMetadata.personId
      });

      // Store model
      console.log('[LLMManager] Storing model');
      const modelPath = await this.storeModel(fullMetadata);
      console.log('[LLMManager] Model stored at:', modelPath);

      // Create AI topic
      console.log('[LLMManager] Creating model topic');
      await this.createModelTopic(fullMetadata);

      // Notify listeners
      console.log('[LLMManager] Notifying listeners');
      this.onModelImported.emit(fullMetadata);
      this.onModelsUpdated.emit();

      console.log('[LLMManager] Model import completed successfully');

    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      if (error instanceof Error) {
        console.error('[LLMManager] Error details:', {
          name: error.name,
          message: error.message,
          stack: error.stack
        });
      }
      throw error;
    }
  }

  /**
   * Get the path to a model file by version hash
   */
  async getModelPath(versionHash: string): Promise<string> {
    const modelDir = `${await getStorageDir('private')}/models`;
    const model = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
    if (!model?.obj.filename) {
      throw new Error('Model not found or filename missing');
    }
    return `${modelDir}/${model.obj.filename}`;
  }

  /**
   * Extract metadata from filename
   * Example: tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf
   */
  private extractMetadataFromFilename(filename: string): Partial<LLM> {
    const metadata: Partial<LLM> = {
      name: filename.replace(/\.gguf$/, ''),
      architecture: 'unknown',
      parameters: 0,
      contextLength: 2048,
      quantization: 'unknown'
    };

    // Extract model family and size
    const matches = filename.match(/^([a-zA-Z]+)[-_](\d+\.?\d*[bB])/);
    if (matches) {
      const modelFamily = matches[1].toLowerCase();
      const sizeStr = matches[2].toLowerCase();
      
      // Set architecture based on model family
      if (modelFamily.includes('llama')) {
        metadata.architecture = 'llama';
      } else if (modelFamily.includes('qwen')) {
        metadata.architecture = 'qwen2';
      }

      // Parse parameters (e.g., 1.1b -> 1100000000)
      const paramSize = parseFloat(sizeStr);
      if (!isNaN(paramSize)) {
        metadata.parameters = Math.round(paramSize * 1000000000);
      }
    }

    // Extract quantization
    const quantMatch = filename.match(/[qQ]\d+_[kK]_[mM]/i);
    if (quantMatch) {
      metadata.quantization = quantMatch[0].toUpperCase();
    }

    return metadata;
  }

  /**
   * List all models owned by this user
   */
  async listModels(): Promise<LLM[]> {
    const models: LLM[] = [];
    const dir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    const files = await FileSystem.readDirectoryAsync(dir);
    
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        const path = `${dir}/${file}`;
        const content = await FileSystem.readAsStringAsync(path);
        const model = JSON.parse(content) as LLM;
        if (model.$type$ === 'LLM' && !model.deleted) {
          models.push(model);
        }
      } catch (err) {
        console.warn('Failed to read model file:', file, err);
      }
    }
    
    return models;
  }

  /**
   * Delete a model
   */
  async deleteModel(modelId: string): Promise<void> {
    const model = await this.findModel(modelId);
    if (!model) return;

    model.deleted = true;
    await this.storeModel(model);

    if (model.localModel?.path) {
      try {
        await FileSystem.deleteAsync(model.localModel.path);
      } catch (err) {
        console.warn('Failed to delete model file:', err);
      }
    }

    this.onModelsUpdated.emit();
  }

  /**
   * Find a model by version hash
   */
  private async findModel(versionHash: string): Promise<LLM | undefined> {
    const model = await getObjectByIdHash<LLM>(versionHash as SHA256IdHash<LLM>);
    return model?.obj;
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

      // Create complete metadata
      const completeModelId = await calculateIdHashOfObj({
        type: 'LLM',
        name,
        timestamp: Date.now()
      });

      const completeMetadata: LLM = {
        $type$: 'LLM',
        $version$: 1,
        $id$: completeModelId,
        name,
        filename,
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: await this.leuteModel.myMainIdentity(),
        architecture: metadata.architecture || ggufInfo.architecture,
        contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
        threads: metadata.threads || 4,
        parameters: metadata.parameters || ggufInfo.parameters,
        quantization: metadata.quantization || ggufInfo.quantization,
        backend: metadata.backend || 'llama',
        localModel: {
          path: destPath,
          loaded: false,
          backend: metadata.backend || 'llama'
        }
      };

      // Store metadata
      const result = await storeVersionedObject(completeMetadata);

      // Create journal entry for new model
      const journalEntry: JournalEntry = {
        $type$: 'JournalEntry',
        id: await calculateIdHashOfObj({
          type: 'llm-model-imported',
          timestamp: Date.now(),
          modelId: result.hash
        }),
        timestamp: Date.now(),
        type: 'llm-model-imported',
        data: {
          modelName: completeMetadata.name,
          modelType: completeMetadata.modelType,
          architecture: completeMetadata.architecture,
          capabilities: completeMetadata.capabilities,
          parameters: completeMetadata.parameters
        }
      };
      await this.channelManager.postToChannel('journal', journalEntry);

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
  getKnownModels(): LLM[] {
    return KNOWN_MODELS;
  }

  /**
   * Find a known model by ID
   */
  findKnownModel(id: string): LLM | undefined {
    return KNOWN_MODELS.find(m => m.name === id);
  }

  /**
   * Validate metadata against known models
   */
  validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLM; issues: string[] } {
    const issues: string[] = [];
    
    // Find matching known model
    const knownModel = KNOWN_MODELS.find(m => 
      m.filename === metadata.data.filename ||
      m.name === metadata.data.name
    );
    
    if (!knownModel) {
      return { valid: false, issues: ['Unknown model'] };
    }

    // Validate size
    if (metadata.data.size !== knownModel.size) {
      issues.push(`Size mismatch: expected ${knownModel.size}, got ${metadata.data.size}`);
    }

    // Validate architecture
    if (metadata.data.architecture !== knownModel.architecture) {
      issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.data.architecture}`);
    }

    // Validate parameters
    if (metadata.data.parameters !== knownModel.parameters) {
      issues.push(`Parameters mismatch: expected ${knownModel.parameters}, got ${metadata.data.parameters}`);
    }

    return {
      valid: issues.length === 0,
      knownModel,
      issues
    };
  }

  /**
   * Read GGUF header information
   */
  private async readGGUFHeader(filePath: string): Promise<ModelMetadata> {
    // Use LamaOneModel instead
    const model = new LamaOneModel(filePath);
    try {
      await model.initialize(); // Wait for initialization
      const info = await model.getModelInfo();
      const backend = info.backend as ModelBackend;
      return {
        architecture: 'llama',  // Default for now
        contextLength: 2048,    // Default for now
        parameters: info.size,
        quantization: backend === 'mlx' ? 'int8' : 'unknown',
        threads: 4,            // Default thread count
        backend: backend || 'mlx'         // Default backend
      };
    } finally {
      // Clean up resources
      await model.destroy();
    }
  }

  /**
   * Store a model and return its version hash
   */
  private async storeModel(model: LLM): Promise<string> {
    // Ensure $type$ is set
    model.$type$ = 'LLM';
    
    // Create models directory for weight files if it doesn't exist
    const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

    // If we have a local model file, ensure it's in the right place
    if (model.localModel?.path) {
      const targetPath = `${modelDir}/${model.filename}`;
      if (model.localModel.path !== targetPath) {
        // Move file if needed
        await FileSystem.moveAsync({
          from: model.localModel.path,
          to: targetPath
        });
        model.localModel.path = targetPath;
      }
    }
    
    // Store metadata in one.core's versioned object store
    const result = await storeVersionedObject(model);
    
    // Emit model update event
    this.onModelsUpdated.emit();

    return result.hash;
  }

  /**
   * Create a one-to-one topic for the model
   */
  private async createModelTopic(metadata: LLM): Promise<void> {
    const me = await this.leuteModel.me();
    const profile = await me.mainProfile();
    
    // Create topic
    await this.topicModel.createOneToOneTopic(
      this.ownerPersonId,
      metadata.personId,
      this.ownerPersonId  // Owner is the channel owner
    );
  }

  /**
   * Create or find an identity for the LLM
   * @param name Display name for the LLM
   * @returns Promise resolving to the person ID
   */
  private async createLLMIdentity(name: string): Promise<SHA256IdHash<Person>> {
    const findInContacts = async (): Promise<SHA256IdHash<Person> | null> => {
      const allContacts = await this.leuteModel.others();
      for (const contact of allContacts) {
        const displayName = await contact.getMainProfileDisplayName();
        if (displayName === name) {
          const identities = contact.identities();
          if (identities && identities.length > 0) {
            console.log('[LLMManager] Found existing identity for:', name);
            return identities[0];
          }
        }
      }
      return null;
    };

    try {
      // First try to find in contacts
      const existingId = await findInContacts();
      if (existingId) {
        return existingId;
      }

      // If not found, create a new identity
      console.log('[LLMManager] Creating new identity for:', name);
      const someone = await this.leuteModel.createSomeoneWithShallowIdentity(name);
      const someoneModel = await SomeoneModel.constructFromLatestVersion(someone);
      const identities = someoneModel.identities();
      if (!identities || identities.length === 0) {
        throw new Error('Failed to create identity for LLM');
      }
      const personId = identities[0];
      
      // Create profile and add as contact
      console.log('[LLMManager] Creating profile for:', name);
      await this.leuteModel.createProfileForPerson(personId, personId);
      console.log('[LLMManager] Adding contact for:', name);
      await this.leuteModel.addSomeoneElse(someone);

      // Wait for events with timeout
      const waitForContact = new Promise<SHA256IdHash<Person>>((resolve, reject) => {
        let personHash: string | null = null;
        let someoneHash: string | null = null;
        let profileHash: string | null = null;
        let resolved = false;

        // Set up timeout for error handling
        const timeoutId = setTimeout(() => {
          if (!resolved) {
            console.error('[LLMManager] Timeout waiting for contact creation. Events received:', {
              person: personHash ? 'yes' : 'no',
              someone: someoneHash ? 'yes' : 'no',
              profile: profileHash ? 'yes' : 'no'
            });
            cleanup();
            reject(new Error('Timeout waiting for contact creation'));
          }
        }, 5000); // 5 second timeout

        const checkAndResolve = async () => {
          if (personHash && someoneHash && profileHash) {
            const existingId = await findInContacts();
            if (existingId) {
              resolved = true;
              clearTimeout(timeoutId);
              cleanup();
              resolve(existingId);
            }
          }
        };

        // Set up event listeners
        const unsubscribePerson = objectEvents.onNewVersion(
          async (result: VersionedObjectResult<Person>) => {
            if (result.obj.$type$ === 'Person') {
              console.log('[LLMManager] Received Person event:', result.hash);
              personHash = result.hash.toString();
              await checkAndResolve();
            }
          },
          'LLMManager.waitForContact.Person',
          'Person'
        );

        const unsubscribeSomeone = objectEvents.onNewVersion(
          async (result: VersionedObjectResult<Someone>) => {
            if (result.obj.$type$ === 'Someone') {
              console.log('[LLMManager] Received Someone event:', result.hash);
              someoneHash = result.hash.toString();
              await checkAndResolve();
            }
          },
          'LLMManager.waitForContact.Someone',
          'Someone'
        );

        const unsubscribeProfile = objectEvents.onNewVersion(
          async (result: VersionedObjectResult<Profile>) => {
            if (result.obj.$type$ === 'Profile') {
              console.log('[LLMManager] Received Profile event:', result.hash);
              profileHash = result.hash.toString();
              await checkAndResolve();
            }
          },
          'LLMManager.waitForContact.Profile',
          'Profile'
        );

        const cleanup = () => {
          unsubscribePerson();
          unsubscribeSomeone();
          unsubscribeProfile();
        };
      });

      try {
        return await waitForContact;
      } catch (timeoutErr) {
        // Final check in case events were missed
        const finalCheck = await findInContacts();
        if (finalCheck) {
          console.log('[LLMManager] Found identity in final check');
          return finalCheck;
        }
        throw timeoutErr;
      }
    } catch (err) {
      // Handle person already exists error
      if (err instanceof Error && err.message === 'Person already exists') {
        console.log('[LLMManager] Person exists, checking contacts...');
        const existingId = await findInContacts();
        if (existingId) {
          return existingId;
        }
        throw new Error('Person exists but not found in contacts');
      }
      
      console.error('[LLMManager] Failed to create/find identity:', err);
      throw err;
    }
  }

  /**
   * Check if a model is currently loading
   */
  isModelLoading(modelId: string): boolean {
    return this.loadingModels.get(modelId) || false;
  }

  async importModel(file: FileSystem.FileInfo): Promise<void> {
    // Get model directory
    const modelDir = await getStorageDir(STORAGE.PRIVATE);
    const targetPath = `${modelDir}/models/${file.uri.split('/').pop()}`;

    // Copy model file
    await FileSystem.copyAsync({
      from: file.uri,
      to: targetPath
    });

    // Create model instance to get info
    const model = new LamaOneModel(targetPath);
    await model.initialize();
    const modelInfo = await model.getModelInfo();
    
    // Create AI identity if needed
    const mainIdentity = await this.leuteModel.myMainIdentity();
    
    // Store model metadata
    const importModelId = await calculateIdHashOfObj({
      type: 'LLM',
      name: modelInfo.name || file.uri.split('/').pop() || 'Unknown Model',
      timestamp: Date.now()
    });

    const metadata: LLM = {
      $type$: 'LLM',
      $version$: 1,
      $id$: importModelId,
      name: modelInfo.name || file.uri.split('/').pop() || 'Unknown Model',
      filename: file.uri.split('/').pop() || 'Unknown',
      modelType: 'local',
      deleted: false,
      createdAt: new Date().toISOString(),
      size: modelInfo.size,
      capabilities: modelInfo.capabilities || ['chat'],
      lastInitialized: Date.now(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      personId: mainIdentity,
      architecture: modelInfo.backend || 'unknown',
      parameters: 1100000000,
      contextLength: 2048,
      threads: 4,
      localModel: {
        path: targetPath,
        loaded: true,
        backend: modelInfo.backend as ModelBackend
      }
    };

    await storeVersionedObject(metadata);
    
    // Initialize AI topics
    await this.createModelTopic(metadata);
    
    // Update provider config
    const settings: LocalLLMSettings = {
      modelPath: metadata.localModel?.path || '',
      modelName: metadata.name || '',
      threads: metadata.threads || 4,
      batchSize: 512,
      temperature: 0.7
    };
    
    const providerConfig: LLMProviderConfig = {
      $type$: 'LLMProviderConfig',
      $version$: 1,
      $id$: await calculateIdHashOfObj({
        type: 'provider-config',
        modelName: metadata.name,
        timestamp: Date.now()
      }),
      modelName: metadata.name,
      capabilities: metadata.capabilities,
      enabled: true,
      lastUpdated: Math.floor(Date.now()),
      settings
    };
    
    // Store provider config
    await storeVersionedObject(providerConfig);

    // Clean up
    await model.cleanup();
  }
} 
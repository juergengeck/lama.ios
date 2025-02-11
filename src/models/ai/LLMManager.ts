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
      '*'  // Listen for all types since we filter in the callback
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
   * Core method to import a model from any source
   * @private
   */
  private async importModelCore(params: {
    sourcePath: string;
    targetPath: string;
    metadata: Partial<LLM>;
    fileInfo: { size: number };
  }): Promise<LLM> {
    const { sourcePath, targetPath, metadata, fileInfo } = params;

    // Copy file to our storage if needed
    if (sourcePath !== targetPath) {
      console.log('[LLMManager] Copying file to:', targetPath);
      await FileSystem.copyAsync({ from: sourcePath, to: targetPath });
      console.log('[LLMManager] File copied successfully');
    }

    // Read GGUF header
    const ggufInfo = await this.readGGUFHeader(targetPath);

    // Generate model ID
    const modelId = await calculateIdHashOfObj({
      type: 'LLM',
      name: metadata.name || 'Unknown Model',
      timestamp: Date.now()
    });

    // Check if model already exists and get personId
    const existingModels = await this.listModels();
    const existingModel = existingModels.find(m => m.name === metadata.name);
    const personId = existingModel ? existingModel.personId : 
                    await this.createLLMIdentity(metadata.name || 'Unknown Model');

    // Create complete metadata
    const completeMetadata: LLM = {
      $type$: 'LLM',
      $version$: 1,
      $id$: modelId,
      name: metadata.name || 'Unknown Model',
      filename: metadata.filename || sourcePath.split('/').pop() || 'Unknown',
      modelType: metadata.modelType || 'local',
      deleted: false,
      createdAt: new Date().toISOString(),
      size: fileInfo.size,
      capabilities: metadata.capabilities || ['chat', 'inference'],
      lastInitialized: Date.now(),
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      personId: personId,
      architecture: metadata.architecture || ggufInfo.architecture || 'unknown',
      parameters: metadata.parameters || ggufInfo.parameters || 0,
      contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
      threads: metadata.threads || 4,
      quantization: metadata.quantization || ggufInfo.quantization || 'unknown',
      backend: metadata.backend || ggufInfo.backend || 'mlx',
      localModel: {
        path: targetPath,
        loaded: false,
        backend: metadata.backend || ggufInfo.backend || 'mlx'
      }
    };

    // Store metadata
    const result = await storeVersionedObject(completeMetadata);

    // Create journal entry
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

    // Create model topic
    await this.createModelTopic(completeMetadata);

    // Emit events
    this.onModelImported.emit(completeMetadata);
    this.onModelsUpdated.emit();

    return completeMetadata;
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

      // Import using core method
      const result = await this.importModelCore({
        sourcePath: tempPath,
        targetPath: destPath,
        metadata: knownModel || {
          name: filename.replace(/\.gguf$/, ''),
          filename
        },
        fileInfo
      });

      // Clean up temp file
      await FileSystem.deleteAsync(tempPath);

      return result;
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Import a model from a file
   */
  async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<void> {
    try {
      console.log('[LLMManager] Starting model import from file:', {
        fileUri,
        metadata: {
          ...metadata,
          $type$: metadata.$type$,
          name: metadata.name,
          modelType: metadata.modelType
        }
      });

      // Extract metadata from filename if not provided
      if (!metadata.name || !metadata.modelType) {
        console.log('[LLMManager] Extracting metadata from filename');
        const extractedMetadata = this.extractMetadataFromFilename(fileUri.split('/').pop() || '');
        console.log('[LLMManager] Extracted metadata:', extractedMetadata);
        metadata = { ...metadata, ...extractedMetadata };
      }

      // Validate metadata has required fields
      if (!metadata.name || !metadata.modelType) {
        throw new Error('Invalid model metadata: missing required fields');
      }

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('File not found or size unknown');
      }

      // Create models directory if it doesn't exist
      const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // Determine target path
      const filename = fileUri.split('/').pop() || 'Unknown';
      const targetPath = `${modelDir}/${filename}`;

      // Import using core method
      await this.importModelCore({
        sourcePath: fileUri,
        targetPath,
        metadata,
        fileInfo
      });
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Import a model from an asset
   */
  async importFromAsset(assetId: number, metadata: Partial<LLM>): Promise<LLM> {
    try {
      console.log('[LLMManager] Starting model import from asset:', assetId);

      // Download asset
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

      // Determine filename and path
      const filename = metadata.filename || 'model.gguf';
      const targetPath = `${modelDir}/${filename}`;

      // Import using core method
      return await this.importModelCore({
        sourcePath: asset.localUri,
        targetPath,
        metadata: {
          ...metadata,
          name: metadata.name || filename.replace(/\.gguf$/, '')
        },
        fileInfo
      });
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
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
    try {
      const dir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      
      // Create models directory if it doesn't exist
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        return []; // Return empty array for first run
      }
      
      const models: LLM[] = [];
      const files = await FileSystem.readDirectoryAsync(dir);
      
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        try {
          const path = `${dir}/${file}`;
          const content = await FileSystem.readAsStringAsync(path);
          const model = JSON.parse(content);
          // Type guard for LLM objects
          if (model && typeof model === 'object' && '$type$' in model && 
              model.$type$ === 'LLM' && !model.deleted) {
            models.push(model as LLM);
          }
        } catch (err) {
          console.warn('Failed to read model file:', file, err);
        }
      }
      
      return models;
    } catch (err) {
      console.log('[LLMManager] Note: No models available yet:', err);
      return []; // Return empty array instead of throwing
    }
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
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Timeout waiting for contact creation events'));
        }, 10000);

        let personEvent = false;
        let someoneEvent = false;
        let profileEvent = false;

        const cleanup = () => {
          clearTimeout(timeout);
          disconnectProfile();
          disconnectObjects();
        };

        const onProfileUpdate = (profile: Profile) => {
          if (profile.personId === personId) {
            console.log('[LLMManager] Profile event received');
            profileEvent = true;
            if (personEvent && someoneEvent && profileEvent) {
              cleanup();
              resolve();
            }
          }
        };

        const onObjectCreated = (result: VersionedObjectResult) => {
          if (result.obj.$type$ === 'Person' && result.idHash === personId) {
            console.log('[LLMManager] Person event received');
            personEvent = true;
          } else if (result.obj.$type$ === 'Someone' && result.idHash === someone) {
            console.log('[LLMManager] Someone event received');
            someoneEvent = true;
          }
          if (personEvent && someoneEvent && profileEvent) {
            cleanup();
            resolve();
          }
        };

        const disconnectProfile = this.leuteModel.onProfileUpdate.listen(onProfileUpdate);
        const disconnectObjects = objectEvents.onNewVersion(onObjectCreated, 'LLMManager.waitForContact', '*');
      }).catch(async (error) => {
        console.error('[LLMManager] Error waiting for contact creation:', error);
        // Check if contact was actually created despite timeout
        const contact = await findInContacts();
        if (contact) {
          console.log('[LLMManager] Contact was created despite timeout');
          return contact;
        }
        throw error;
      });

      return personId;
    } catch (error) {
      console.error('[LLMManager] Error creating LLM identity:', error);
      throw error;
    }
  }

  /**
   * Check if a model is currently loading
   */
  isModelLoading(modelId: string): boolean {
    return this.loadingModels.get(modelId) || false;
  }

  async importModel(file: FileSystem.FileInfo): Promise<void> {
    try {
      // Get model directory
      const modelDir = await getStorageDir(STORAGE.PRIVATE);
      const targetPath = `${modelDir}/models/${file.uri.split('/').pop()}`;

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(file.uri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('File not found or size unknown');
      }

      // Create model instance to get info
      const model = new LamaOneModel(file.uri);
      await model.initialize();
      const modelInfo = await model.getModelInfo();

      // Import using core method
      await this.importModelCore({
        sourcePath: file.uri,
        targetPath,
        metadata: {
          name: modelInfo.name || file.uri.split('/').pop() || 'Unknown Model',
          modelType: 'local',
          capabilities: modelInfo.capabilities || ['chat'],
          backend: modelInfo.backend as ModelBackend
        },
        fileInfo
      });

      // Clean up
      await model.cleanup();
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }
} 
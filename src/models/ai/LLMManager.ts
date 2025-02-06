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
import { AIAssistantModel } from '../AIAssistantModel';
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
const KNOWN_MODELS: LLMDefinition[] = [
  {
    id: 'tinyllama-1.1b-coreml',
    name: 'TinyLlama 1.1B (CoreML)',
    size: 1_017_611_264, // ~1GB
    parameters: 1_100_000_000,
    architecture: 'llama',
    version: '1.0.0',
    isLoaded: false,
    capabilities: ['chat', 'inference'],
    metadata: {
      filename: 'tinyllama-1.1b-chat-v1.0.mlpackage',
      contextLength: 2048,
      threads: 4,
      quantization: 'int8',
      backend: 'coreml'  // Specify CoreML backend
    }
  },
  {
    id: 'tinyllama-1.1b',
    name: 'TinyLlama 1.1B',
    size: 1_017_611_264, // ~1GB
    parameters: 1_100_000_000,
    architecture: 'llama',
    version: '1.0.0',
    isLoaded: false,
    capabilities: ['chat', 'inference'],
    metadata: {
      filename: 'tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
      contextLength: 2048,
      threads: 4,
      quantization: 'Q4_K_M',
      downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf',
      backend: 'mlx'  // Specify MLX backend
    }
  },
  {
    id: 'deepseek-1.5b',
    name: 'DeepSeek Distilled 1.5B',
    size: 892_783_616, // ~850MB
    parameters: 1_500_000_000,
    architecture: 'qwen2',
    version: '1.0.0',
    isLoaded: false,
    capabilities: ['chat', 'inference'],
    metadata: {
      filename: 'DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf',
      contextLength: 4096,
      threads: 4,
      quantization: 'Q4_K_M',
      downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_K_M.gguf',
      backend: 'mlx'  // Specify MLX backend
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

  private constructor(
    private readonly ownerPersonId: SHA256IdHash<Person>,
    private readonly channelManager: ChannelManager,
    private readonly leuteModel: LeuteModel
  ) {
    // Subscribe to object events for LLMs
    objectEvents.onNewVersion(
      async (result: VersionedObjectResult<LLM>) => {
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

      // Create metadata
      const metadata: LLMDefinition = knownModel || {
        id: calculateIdHashOfObj({ path: destPath, size: fileInfo.size }).toString(),
        name: filename.replace(/\.gguf$/, ''),
        size: fileInfo.size,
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
          path: destPath
        }
      };

      // Store as versioned object
      const llm: LLM = {
        $type$: 'LLM',
        name: metadata.name,
        filename: metadata.metadata.filename,
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: metadata.size,
        capabilities: metadata.capabilities,
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: await this.createLLMIdentity(metadata.name),
        architecture: metadata.architecture,
        parameters: metadata.parameters,
        contextLength: metadata.metadata.contextLength,
        threads: metadata.metadata.threads,
        quantization: metadata.metadata.quantization,
        ...(metadata.metadata.path && {
          localModel: {
            path: metadata.metadata.path,
            loaded: false
          }
        })
      };

      await storeVersionedObject(llm);
      this.onModelImported.emit(llm);

      return metadata;
    } catch (error) {
      console.error('[LLMManager] Import failed:', error);
      throw error;
    }
  }

  /**
   * Import a model from a file
   */
  async importFromFile(fileUri: string, metadata: Partial<LLM>): Promise<LLM> {
    const fileInfo = await FileSystem.getInfoAsync(fileUri);
    if (!fileInfo.exists) {
      throw new Error('File not found');
    }

    // 1. Setup directories and copy file first
    const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    const targetPath = `${modelDir}/${metadata.filename || 'model.bin'}`;

    try {
      // Copy file first
      console.log('[LLMManager] Copying file to:', targetPath);
      await FileSystem.copyAsync({
        from: fileUri,
        to: targetPath
      });
      console.log('[LLMManager] File copy completed');

      // Verify the file exists and is complete
      const targetInfo = await FileSystem.getInfoAsync(targetPath, { size: true });
      if (!targetInfo.exists || targetInfo.size !== fileInfo.size) {
        throw new Error('File copy incomplete or verification failed');
      }

      // Extract metadata from filename if possible
      const filename = metadata.filename || '';
      const metadataFromName = this.extractMetadataFromFilename(filename);
      
      // Create preliminary model entry with metadata from filename
      const preliminaryModel: LLM = {
        $type$: 'LLM',
        name: metadata.name || metadataFromName.name || 'Unnamed Model',
        filename: metadata.filename || 'model.bin',
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: this.ownerPersonId,
        architecture: metadata.architecture || metadataFromName.architecture || 'unknown',
        contextLength: metadata.contextLength || metadataFromName.contextLength || 2048,
        threads: metadata.threads || 4,
        parameters: metadata.parameters || metadataFromName.parameters || 0,
        quantization: metadata.quantization || metadataFromName.quantization || 'unknown',
        localModel: {
          path: targetPath,
          loaded: false
        }
      };

      // Store the model first to register it
      await storeVersionedObject(preliminaryModel);

      // Try to get additional info from module as enhancement
      try {
        console.log('[LLMManager] Reading model info for enhancement');
        const model = new LamaOneModel(targetPath);
        
        // Initialize model first
        console.log('[LLMManager] Initializing model');
        await model.initialize();
        console.log('[LLMManager] Model initialized');
        
        // Now get model info
        const info = await model.getModelInfo();
        console.log('[LLMManager] Model info:', info);

        // Only update fields that weren't already set from filename metadata
        const updatedModel: LLM = {
          ...preliminaryModel,
          architecture: preliminaryModel.architecture === 'unknown' ? info.backend || 'unknown' : preliminaryModel.architecture,
          parameters: preliminaryModel.parameters === 0 ? info.size || 0 : preliminaryModel.parameters,
          quantization: preliminaryModel.quantization === 'unknown' ? (info.backend === 'mlx' ? 'int8' : 'unknown') : preliminaryModel.quantization,
          localModel: {
            path: targetPath,
            loaded: true,
            backend: info.backend
          }
        };

        // Store enhanced info
        await storeVersionedObject(updatedModel);
        
        // Clean up model instance
        await model.cleanup();
        
        // Emit event with final model
        this.onModelImported.emit(updatedModel);
        return updatedModel;
      } catch (error) {
        console.warn('[LLMManager] Could not read additional model info:', error);
        // If enhancement fails, still emit the preliminary model with filename metadata
        this.onModelImported.emit(preliminaryModel);
        return preliminaryModel;
      }
    } catch (error) {
      // Clean up on failure
      await FileSystem.deleteAsync(targetPath).catch(() => {});
      throw error;
    }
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
    return models.find(m => m.$versionHash$ === versionHash);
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
      const completeMetadata: LLM = {
        $type$: 'LLM',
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
        personId: this.ownerPersonId,
        architecture: metadata.architecture || ggufInfo.architecture,
        contextLength: metadata.contextLength || ggufInfo.contextLength || 2048,
        threads: metadata.threads || 4,
        parameters: metadata.parameters || ggufInfo.parameters,
        quantization: metadata.quantization || ggufInfo.quantization,
        localModel: {
          path: destPath,
          loaded: false
        }
      };

      // Store metadata
      await storeVersionedObject(completeMetadata);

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
   * Find a known model by ID
   */
  findKnownModel(id: string): LLMDefinition | undefined {
    return KNOWN_MODELS.find(m => m.id === id);
  }

  /**
   * Validate metadata against known models
   */
  validateAgainstKnown(metadata: ObjectData<LLM>): { valid: boolean; knownModel?: LLMDefinition; issues: string[] } {
    const issues: string[] = [];
    
    // Find matching known model
    const knownModel = KNOWN_MODELS.find(m => 
      m.metadata.filename === metadata.data.filename ||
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
  private async readGGUFHeader(filePath: string): Promise<{
    architecture: string;
    contextLength: number;
    parameters: number;
    quantization: string;
  }> {
    // Use LamaOneModel instead
    const model = new LamaOneModel(filePath);
    const info = await model.getModelInfo();
    return {
      architecture: info.backend || 'unknown',
      contextLength: 2048, // Default context size
      parameters: info.size,
      quantization: info.backend === 'mlx' ? 'int8' : 'unknown'
    };
  }

  private async storeModel(model: LLM): Promise<void> {
    const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    const path = `${modelDir}/${model.filename}.json`;
    await FileSystem.writeAsStringAsync(path, JSON.stringify(model, null, 2));
  }

  private async createLLMIdentity(name: string): Promise<SHA256IdHash<Person>> {
    // Create person for LLM
    const person = await (this.leuteModel as any).createPerson();
    
    // Add to contacts
    await this.leuteModel.addSomeoneElse(person.idHash);
    
    // Create and update profile
    const profile = await this.leuteModel.createProfileForPerson(person.idHash);
    await profile.setStatus('online', 'lama.ai-assistant');
    await profile.saveAndLoad();

    return person.idHash;
  }

  /**
   * Check if a model is currently loading
   */
  isModelLoading(modelId: string): boolean {
    return this.loadingModels.get(modelId) || false;
  }
} 
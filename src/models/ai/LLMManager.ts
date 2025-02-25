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
import { LlamaModel } from './LlamaModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { loadLlamaModelInfo } from 'llama.rn';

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
      downloadUrl: 'https://huggingface.co/TheBloke/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.Q4_K_M.gguf'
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

    const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    const targetPath = `${modelDir}/${metadata.filename || 'model.bin'}`;

    await FileSystem.copyAsync({
      from: fileUri,
      to: targetPath
    });

    // Get model info directly from llama.rn
    const modelInfo = await loadLlamaModelInfo(targetPath);
    console.log('[LLMManager] Model info:', modelInfo);

    const model: LLM = {
      $type$: 'LLM',
      name: metadata.name || 'Unnamed Model',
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
      architecture: modelInfo.architecture || 'llama',
      contextLength: modelInfo.contextLength || 2048,
      threads: 4, // Default value
      parameters: modelInfo.parameters || 0,
      quantization: modelInfo.quantization || 'unknown',
      localModel: {
        path: targetPath,
        loaded: false
      }
    };

    await this.storeModel(model);
    this.onModelImported.emit(model);
    this.onModelsUpdated.emit();

    return model;
  }

  /**
   * List all models owned by this user
   */
  async listModels(): Promise<LLM[]> {
    const models: LLM[] = [];
    try {
      const dir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      
      // Check if directory exists
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (!dirInfo.exists) {
        console.log('[LLMManager] Models directory does not exist, creating it');
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        return models; // Return empty array since directory was just created
      }
      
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
          console.warn('[LLMManager] Failed to read model file:', file, err);
        }
      }
    } catch (error) {
      console.error('[LLMManager] Error listing models:', error);
      // Don't throw, just return empty array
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
   * Read GGUF header information from a file
   */
  private async readGGUFHeader(filePath: string): Promise<{
    architecture: string;
    contextLength: number;
    parameters: number;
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
        parameters: 0, // Not available from context
        quantization: filename.includes('Q4_K_M') ? 'Q4_K_M' : 'unknown'
      };
    } catch (error) {
      console.error('[LLMManager] Failed to read GGUF header:', error);
      throw error;
    }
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
   * Ensure the models directory exists
   * This is called during initialization to prevent errors when accessing models
   */
  private async ensureModelsDirectoryExists(): Promise<void> {
    try {
      const modelDir = `${await getStorageDir(STORAGE.PRIVATE)}/models`;
      console.log('[LLMManager] Ensuring models directory exists:', modelDir);
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    } catch (error) {
      console.error('[LLMManager] Error creating models directory:', error);
      throw error;
    }
  }
} 
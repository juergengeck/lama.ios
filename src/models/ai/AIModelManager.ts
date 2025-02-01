import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLMDefinition, LLMManager } from '../../types/ai';
import { AIMetadataRecipe } from '../../recipes/ai-metadata';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { BLOB, OneObjectTypeNames, VersionNode } from '@refinio/one.core/lib/recipes';
import { AIAssistantModel } from '../AIAssistantModel';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { AIMetadata } from '../../@OneObjectInterfaces';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';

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
 * List of known models that can be downloaded and validated
 */
const KNOWN_MODELS: KnownModelDefinition[] = [
  {
    id: 'deepseek-1.5b',
    name: 'DeepSeek Distilled 1.5B',
    architecture: 'qwen2',
    size: 892_783_616, // ~850MB
    url: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_K_M.gguf',
    parameters: 1_500_000_000,
    contextLength: 4096,
    threads: 4,
    quantization: 'Q4_K_M'
  }
];

/**
 * Metadata for an AI model stored in the system
 */
export interface AIModelMetadata {
  $type$: 'AIMetadata';
  /** Original filename of the model */
  filename: string;
  /** Whether the model file has been deleted */
  deleted: boolean;
  /** When the model was downloaded/created */
  createdAt: string;
  /** Size in bytes */
  size: number;
  /** Model name for display */
  name?: string;
  /** Model architecture (e.g. 'llama', 'mistral') */
  architecture?: string;
  /** Number of model parameters */
  parameters?: number;
  /** Maximum context length in tokens */
  contextLength: number;
  /** Number of threads to use for inference */
  threads: number;
  /** Quantization method used */
  quantization?: string;
  /** When the model was last used */
  lastUsed: string;
  /** Number of times the model has been used */
  usageCount: number;
  /** Person ID */
  personId: string;
  /** Someone ID */
  someoneId: string;
  /** Model type */
  modelType: string;
  /** Model capabilities */
  capabilities: string[];
  /** Last initialized timestamp */
  lastInitialized: number;
}

/**
 * Event emitted when a new model is imported
 */
export interface ModelImportedEvent {
  filename: string;
  metadata: AIMetadata;
}

/**
 * Manager for AI model lifecycle and resources
 */
export class AIModelManager implements LLMManager {
  private static instance: AIModelManager | null = null;
  
  /**
   * Event emitted when a new model is imported
   */
  public readonly onModelImported = new OEvent<(event: ModelImportedEvent) => void>();

  private constructor(
    private readonly personId: SHA256IdHash<Person>,
    private readonly someoneId: SHA256IdHash<Someone>
  ) {
    // No reverse map registration here - it's handled in initialization/index.ts
  }

  /**
   * Get the AIModelManager singleton instance
   */
  public static async getInstance(personId: SHA256IdHash<Person>, someoneId: SHA256IdHash<Someone>): Promise<AIModelManager> {
    if (!AIModelManager.instance) {
      console.log('[AIModelManager] Creating new instance');
      AIModelManager.instance = new AIModelManager(personId, someoneId);
      console.log('[AIModelManager] Instance created');
    }
    return AIModelManager.instance;
  }

  /**
   * Clear the singleton instance
   */
  public static clearInstance(): void {
    console.log('[AIModelManager] Clearing instance');
    AIModelManager.instance = null;
  }

  /**
   * Get metadata ID from model name
   */
  private async getMetadataId(name: string): Promise<SHA256IdHash<AIMetadata>> {
    // Create ID object according to OneIdObjectInterfaces
    const idObj = {
      $type$: 'AIMetadata' as const,
      name // name is the ID property according to the recipe
    };
    const idHash = await calculateIdHashOfObj(idObj);
    return idHash as SHA256IdHash<AIMetadata>;
  }

  /**
   * Import a model from a URL
   * @param url URL to import from
   * @param knownModelId Optional ID of a known model to validate against
   */
  async importFromUrl(url: string, knownModelId?: string): Promise<LLMDefinition> {
    try {
      console.log('[AIModelManager] Starting model import from:', url);
      
      // If knownModelId is provided, validate URL against known model
      let knownModel: KnownModelDefinition | undefined;
      if (knownModelId) {
        knownModel = this.findKnownModel(knownModelId);
        if (!knownModel) {
          throw new Error(`Unknown model ID: ${knownModelId}`);
        }
        if (knownModel.url !== url) {
          throw new Error(`URL mismatch: expected ${knownModel.url}, got ${url}`);
        }
      }

      // Download the file
      const filename = url.split('/').pop() || 'model.gguf';
      const modelDir = getStorageDir(STORAGE.PRIVATE);
      const destPath = `${modelDir}/AIModels/${filename}`;

      // Create AIModels directory if it doesn't exist
      await FileSystem.makeDirectoryAsync(`${modelDir}/AIModels`, { intermediates: true });

      // Download file directly to destination
      const downloadResult = await FileSystem.downloadAsync(url, destPath);
      if (downloadResult.status !== 200) {
        throw new Error(`Download failed with status ${downloadResult.status}`);
      }

      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(destPath, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('Downloaded file not found or size unknown');
      }

      // If we have a known model, validate the file size
      if (knownModel && fileInfo.size !== knownModel.size) {
        // Clean up failed download
        await FileSystem.deleteAsync(destPath);
        throw new Error(`Downloaded file size (${fileInfo.size}) does not match expected size (${knownModel.size})`);
      }

      // Create metadata
      const metadata: AIMetadata = {
        $type$: 'AIMetadata',
        name: knownModel?.name || filename, // Use known model name or filename as name
        filename,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        contextLength: knownModel?.contextLength ?? 2048,
        threads: knownModel?.threads ?? 4,
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        architecture: knownModel?.architecture,
        parameters: knownModel?.parameters,
        quantization: knownModel?.quantization,
        personId: this.personId as SHA256IdHash<Person>,
        someoneId: this.someoneId as SHA256IdHash<Someone>,
        modelType: 'local',
        capabilities: ['inference'],
        lastInitialized: Date.now()
      };

      // Store metadata
      await storeVersionedObject(metadata);

      // If we have a known model, validate the stored model
      if (knownModel) {
        const validation = this.validateAgainstKnown(metadata);
        if (!validation.valid) {
          console.warn('[AIModelManager] Model validation issues:', validation.issues);
        }
      }

      // Convert to LLMDefinition format
      const definition: LLMDefinition = {
        id: metadata.name, // Use name as ID
        name: metadata.name,
        size: metadata.size,
        parameters: metadata.parameters || 0,
        architecture: metadata.architecture || 'unknown',
        version: '1.0',
        isLoaded: false,
        capabilities: ['chat', 'code'],
        metadata: {
          contextLength: metadata.contextLength,
          threads: metadata.threads,
          quantization: metadata.quantization,
          downloadUrl: url
        }
      };
      console.log('[AIModelManager] Created model definition:', definition);
      
      return definition;
    } catch (error) {
      console.error('[AIModelManager] Import failed:', error);
      if (error instanceof Error) {
        console.error('[AIModelManager] Error stack:', error.stack);
      }
      throw createError('AI-MODEL-IMPORT', { 
        error: error instanceof Error ? error.message : String(error),
        details: {
          url,
          error: error instanceof Error ? {
            name: error.name,
            message: error.message,
            stack: error.stack
          } : String(error)
        }
      });
    }
  }

  /**
   * List all models in the system
   */
  async listModels(): Promise<AIMetadata[]> {
    try {
      const models: AIMetadata[] = [];
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
      const files = await FileSystem.readDirectoryAsync(modelDir);

      for (const filename of files) {
        try {
          // Get metadata by name - we'll use the filename as name if no known model matches
          const knownModel = KNOWN_MODELS.find(m => m.name === filename);
          const name = knownModel?.name || filename;
          const metadataId = await this.getMetadataId(name);
          const result = await getObjectByIdHash<AIMetadata>(metadataId);
          if (!result.obj.deleted) {
            models.push(result.obj);
          }
        } catch (err) {
          console.warn(`[AIModelManager] Failed to get metadata for ${filename}:`, err);
        }
      }

      return models;
    } catch (err) {
      console.error('[AIModelManager] Failed to list models:', err);
      throw createError('Failed to list models', { cause: err });
    }
  }

  /**
   * Delete a model from the system
   */
  async deleteModel(name: string): Promise<void> {
    try {
      // Get metadata
      const metadataId = await this.getMetadataId(name);
      const result = await getObjectByIdHash<AIMetadata>(metadataId);
      const metadata = result.obj;

      // Mark as deleted
      metadata.deleted = true;
      await storeVersionedObject(metadata);

      // Delete file
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      const modelPath = `${modelDir}/${metadata.filename}`;
      await FileSystem.deleteAsync(modelPath);
    } catch (err) {
      console.error('[AIModelManager] Failed to delete model:', err);
      throw createError('Failed to delete model', { cause: err });
    }
  }

  /**
   * Get the path to a model file
   */
  async getModelPath(name: string): Promise<string> {
    const metadataId = await this.getMetadataId(name);
    const result = await getObjectByIdHash<AIMetadata>(metadataId);
    const metadata = result.obj;

    if (metadata.deleted) {
      throw createError('Model has been deleted');
    }

    const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
    return `${modelDir}/${metadata.filename}`;
  }

  /**
   * Import a model from a local file
   * @param fileUri Path to the model file
   * @param metadata Optional metadata about the model
   * @returns The model metadata
   */
  async importFromFile(fileUri: string, metadata: Partial<AIMetadata> = {}): Promise<AIMetadata> {
    try {
      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(fileUri);
      if (!fileInfo.exists || fileInfo.isDirectory) {
        throw new Error('Path does not point to a valid file');
      }

      // If no name provided, try to find a matching known model or use filename
      const baseFilename = fileUri.split('/').pop();
      if (!baseFilename) {
        throw new Error('Invalid file URI - could not extract filename');
      }

      // Ensure we have non-null strings for required fields
      let filename: string;
      if (metadata.filename) {
        filename = metadata.filename;
      } else {
        filename = baseFilename;
      }

      let name: string;
      if (metadata.name) {
        name = metadata.name;
      } else {
        const knownModel = KNOWN_MODELS.find(m => m.name === filename);
        name = knownModel?.name || filename;
      }

      // Create metadata
      const modelMetadata: AIMetadata = {
        $type$: 'AIMetadata',
        name,
        filename,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size || 0,
        architecture: metadata.architecture,
        parameters: metadata.parameters,
        contextLength: metadata.contextLength || 0,
        threads: metadata.threads || 0,
        quantization: metadata.quantization,
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: this.personId as SHA256IdHash<Person>,
        someoneId: this.someoneId as SHA256IdHash<Someone>,
        modelType: 'local',
        capabilities: ['inference'],
        lastInitialized: Date.now()
      };

      // Store metadata
      await storeVersionedObject(modelMetadata);

      return modelMetadata;
    } catch (error) {
      throw new Error(`Failed to import model: ${error}`);
    }
  }

  /**
   * Get list of known models
   */
  getKnownModels(): KnownModelDefinition[] {
    return KNOWN_MODELS;
  }

  /**
   * Find a known model by ID
   */
  findKnownModel(id: string): KnownModelDefinition | undefined {
    return KNOWN_MODELS.find(model => model.id === id);
  }

  /**
   * Validate a model against known models
   */
  validateAgainstKnown(metadata: AIMetadata): { 
    valid: boolean; 
    knownModel?: KnownModelDefinition;
    issues: string[];
  } {
    const issues: string[] = [];
    let knownModel: KnownModelDefinition | undefined;

    // Find matching known model
    if (metadata.name) {
      knownModel = KNOWN_MODELS.find(m => m.name === metadata.name);
    }

    if (!knownModel) {
      issues.push('Model not in known models list');
      return { valid: false, issues };
    }

    // Validate size
    if (metadata.size !== knownModel.size) {
      issues.push(`Size mismatch: expected ${knownModel.size}, got ${metadata.size}`);
    }

    // Validate architecture
    if (metadata.architecture !== knownModel.architecture) {
      issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.architecture || 'unknown'}`);
    }

    // Validate parameters
    if (metadata.parameters !== knownModel.parameters) {
      issues.push(`Parameters mismatch: expected ${knownModel.parameters}, got ${metadata.parameters || 'unknown'}`);
    }

    return {
      valid: issues.length === 0,
      knownModel,
      issues
    };
  }

  /**
   * Load a language model by hash
   */
  async loadModel(weightHash: SHA256Hash<BLOB>): Promise<{ data: ArrayBuffer; metadata: AIMetadata }> {
    const modelPath = await this.getModelPath(weightHash);
    const data = await FileSystem.readAsStringAsync(modelPath, { encoding: FileSystem.EncodingType.Base64 });
    const arrayBuffer = new Uint8Array(data.split(',').map(Number)).buffer;
    
    const metadataId = await this.getMetadataId(weightHash);
    const result = await getObjectByIdHash<AIMetadata>(metadataId);
    
    return {
      data: arrayBuffer,
      metadata: result.obj
    };
  }

  /**
   * Store a model file and return its path
   */
  async storeModel(modelBuffer: ArrayBuffer): Promise<string> {
    const filename = `model-${Date.now()}.gguf`;
    const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
    const destPath = `${modelDir}/${filename}`;

    await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });
    await FileSystem.writeAsStringAsync(destPath, modelBuffer.toString(), { encoding: FileSystem.EncodingType.Base64 });

    const fileInfo = await FileSystem.getInfoAsync(destPath, { size: true });
    if (!fileInfo.exists || !('size' in fileInfo)) {
      throw new Error('Failed to store model file');
    }

    const metadata: AIMetadata = {
      $type$: 'AIMetadata',
      name: filename.replace(/\.gguf$/, ''),
      filename,
      deleted: false,
      createdAt: new Date().toISOString(),
      size: fileInfo.size,
      contextLength: 2048,
      threads: 4,
      lastUsed: new Date().toISOString(),
      usageCount: 0,
      personId: this.personId,
      someoneId: this.someoneId,
      modelType: 'local',
      capabilities: ['inference'],
      lastInitialized: Date.now()
    };

    await storeVersionedObject(metadata);
    return filename;
  }

  /**
   * Import a model from a local file
   * @param fileUri URI of the file to import
   * @param options Import options
   */
  async importModel(fileUri: string, options: {
    name: string,
    architecture?: string,
    contextLength?: number,
    threads?: number
  }): Promise<AIMetadata> {
    try {
      console.log('[AIModelManager] Starting model import from:', fileUri);
      
      // Get file info
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('File not found or size unknown');
      }

      // Create AIModels directory if it doesn't exist
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // Copy file to our storage with proper name
      const destPath = `${modelDir}/${options.name}.gguf`;
      await FileSystem.copyAsync({ from: fileUri, to: destPath });

      // Create metadata
      const metadata: AIMetadata = {
        $type$: 'AIMetadata',
        name: options.name,
        filename: `${options.name}.gguf`,
        modelType: 'local',
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        capabilities: ['chat', 'inference'],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        architecture: options.architecture,
        contextLength: options.contextLength || 2048,
        threads: options.threads || 4,
        personId: this.personId,
        someoneId: this.someoneId,
        localModel: {
          path: destPath,
          loaded: false
        },
        modelInfo: {
          name: options.name,
          architecture: options.architecture,
          contextLength: options.contextLength || 2048,
          threads: options.threads || 4
        }
      };

      // Store metadata
      await storeVersionedObject(metadata);

      // Emit model imported event
      this.onModelImported.emit({
        filename: metadata.filename,
        metadata
      });

      return metadata;

    } catch (error) {
      console.error('[AIModelManager] Import failed:', error);
      throw createError('ImportFailed', { cause: error });
    }
  }
} 
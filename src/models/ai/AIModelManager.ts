import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { createError } from '@refinio/one.core/lib/errors';
import type { LLMDefinition, LLMManager } from '../../types/ai';
import { AIModelMetadataRecipe } from './recipes';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import * as FileSystem from 'expo-file-system';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import { AIAssistantModel } from '../AIAssistantModel';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';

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
  $type$: 'AIModelMetadata';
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
}

/**
 * Event emitted when a new model is imported
 */
export interface ModelImportedEvent {
  filename: string;
  metadata: AIModelMetadata;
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

  private constructor() {}

  /**
   * Get the AIModelManager singleton instance
   */
  public static async getInstance(): Promise<AIModelManager> {
    if (!AIModelManager.instance) {
      console.log('[AIModelManager] Creating new instance');
      AIModelManager.instance = new AIModelManager();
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
   * Get metadata ID from filename
   */
  private async getMetadataId(filename: string): Promise<SHA256IdHash<AIModelMetadata>> {
    return calculateIdHashOfObj<AIModelMetadata>({
      $type$: 'AIModelMetadata',
      filename,
      deleted: false,
      createdAt: '',
      size: 0,
      contextLength: 0,
      threads: 0,
      lastUsed: '',
      usageCount: 0
    });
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
      const metadata: AIModelMetadata = {
        $type$: 'AIModelMetadata',
        filename,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: fileInfo.size,
        contextLength: knownModel?.contextLength ?? 2048,
        threads: knownModel?.threads ?? 4,
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        name: knownModel?.name,
        architecture: knownModel?.architecture,
        parameters: knownModel?.parameters,
        quantization: knownModel?.quantization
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
        id: filename,
        name: metadata.name || 'Imported Model',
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
   * List all stored models
   */
  async listModels(): Promise<AIModelMetadata[]> {
    try {
      const models: AIModelMetadata[] = [];
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;

      // Create directory if it doesn't exist
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // List files in the models directory
      const files = await FileSystem.readDirectoryAsync(modelDir);

      if (files.length === 0) {
        console.warn('[AIModelManager] No models available. Please import a model.');
        return models;
      }

      // Get metadata for each model file
      for (const filename of files) {
        try {
          const metadataId = await this.getMetadataId(filename);
          const result = await getObjectByIdHash<AIModelMetadata>(metadataId);
          if (!result.obj.deleted) {
            models.push(result.obj);
          }
        } catch (error) {
          console.warn(`[AIModelManager] Failed to get metadata for ${filename}:`, error);
          // Continue with next file
        }
      }

      return models;
    } catch (error) {
      console.error('[AIModelManager] Error listing models:', error);
      throw createError('MODEL-LIST', { error: String(error) });
    }
  }

  /**
   * Delete a model and its associated data
   */
  async deleteModel(filename: string): Promise<void> {
    try {
      // Get metadata
      const metadataId = await this.getMetadataId(filename);
      const result = await getObjectByIdHash<AIModelMetadata>(metadataId);
      const metadata = result.obj;

      // Mark as deleted in metadata
      metadata.deleted = true;
      await storeVersionedObject(metadata);

      // Delete the actual file
      const modelPath = await this.getModelPath(filename);
      await FileSystem.deleteAsync(modelPath);
    } catch (error) {
      throw createError('MODEL-DELETE', { error: String(error) });
    }
  }

  /**
   * Get the filesystem path for a model file
   */
  async getModelPath(filename: string): Promise<string> {
    const metadataId = await this.getMetadataId(filename);
    const result = await getObjectByIdHash<AIModelMetadata>(metadataId);
    const metadata = result.obj;

    if (metadata.deleted) {
      throw new Error('Model file has been deleted');
    }

    const modelDir = getStorageDir(STORAGE.PRIVATE);
    return `${modelDir}/AIModels/${metadata.filename}`;
  }

  /**
   * Import a model from a local file
   */
  async importFromFile(
    fileUri: string, 
    metadata: Partial<Omit<AIModelMetadata, 'weightHash' | 'createdAt' | 'size' | 'lastUsed' | 'usageCount' | 'deleted' | '$type$'>>
  ): Promise<SHA256Hash<BLOB>> {
    try {
      console.log('[AIModelManager] Starting file import from:', fileUri);
      
      // Get file info for size
      const fileInfo = await FileSystem.getInfoAsync(fileUri, { size: true });
      if (!fileInfo.exists || !('size' in fileInfo)) {
        throw new Error('File does not exist or size unknown');
      }

      // Get original filename and prepare destination path
      const filename = fileUri.split('/').pop() || 'unknown';
      const modelDir = `${getStorageDir(STORAGE.PRIVATE)}/AIModels`;
      const destPath = `${modelDir}/${filename}`;

      // Create AIModels directory if it doesn't exist
      await FileSystem.makeDirectoryAsync(modelDir, { intermediates: true });

      // Copy file to AIModels directory
      await FileSystem.copyAsync({
        from: fileUri,
        to: destPath
      });

      // Verify the file was copied successfully
      const destInfo = await FileSystem.getInfoAsync(destPath, { size: true });
      if (!destInfo.exists || !('size' in destInfo)) {
        throw new Error('Failed to copy model file');
      }

      // Create metadata
      const modelMetadata: AIModelMetadata = {
        $type$: 'AIModelMetadata',
        filename,
        deleted: false,
        createdAt: new Date().toISOString(),
        size: destInfo.size,
        name: metadata.name,
        architecture: metadata.architecture,
        parameters: metadata.parameters,
        contextLength: metadata.contextLength ?? 2048,
        threads: metadata.threads ?? 4,
        quantization: metadata.quantization,
        lastUsed: new Date().toISOString(),
        usageCount: 0
      };

      // Store metadata
      await storeVersionedObject(modelMetadata);

      // Emit event for model imported
      this.onModelImported.emit({
        filename,
        metadata: modelMetadata
      });

      return filename as SHA256Hash<BLOB>;
    } catch (error) {
      console.error('[AIModelManager] Import failed:', error);
      throw createError('AI-MODEL-STORE', { error: String(error) });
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
   * Check if a model matches its known definition
   * @param metadata Model metadata to validate
   * @returns Validation result with any issues found
   */
  validateAgainstKnown(metadata: AIModelMetadata): { 
    valid: boolean; 
    knownModel?: KnownModelDefinition;
    issues: string[];
  } {
    // Find matching known model
    const knownModel = KNOWN_MODELS.find(model => 
      model.name === metadata.name || 
      (model.architecture === metadata.architecture && model.parameters === metadata.parameters)
    );

    if (!knownModel) {
      return { valid: false, issues: ['Model not found in known models list'] };
    }

    const issues: string[] = [];

    // Check size
    if (metadata.size !== knownModel.size) {
      issues.push(`Size mismatch: expected ${knownModel.size}, got ${metadata.size}`);
    }

    // Check other properties
    if (metadata.architecture !== knownModel.architecture) {
      issues.push(`Architecture mismatch: expected ${knownModel.architecture}, got ${metadata.architecture}`);
    }
    if (metadata.parameters !== knownModel.parameters) {
      issues.push(`Parameters mismatch: expected ${knownModel.parameters}, got ${metadata.parameters}`);
    }
    if (metadata.contextLength !== knownModel.contextLength) {
      issues.push(`Context length mismatch: expected ${knownModel.contextLength}, got ${metadata.contextLength}`);
    }
    if (metadata.quantization !== knownModel.quantization) {
      issues.push(`Quantization mismatch: expected ${knownModel.quantization}, got ${metadata.quantization}`);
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
  async loadModel(weightHash: SHA256Hash<BLOB>): Promise<{ data: ArrayBuffer; metadata: AIModelMetadata }> {
    const modelPath = await this.getModelPath(weightHash);
    const data = await FileSystem.readAsStringAsync(modelPath, { encoding: FileSystem.EncodingType.Base64 });
    const arrayBuffer = new Uint8Array(data.split(',').map(Number)).buffer;
    
    const metadataId = await this.getMetadataId(weightHash);
    const result = await getObjectByIdHash<AIModelMetadata>(metadataId);
    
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

    const metadata: AIModelMetadata = {
      $type$: 'AIModelMetadata',
      filename,
      deleted: false,
      createdAt: new Date().toISOString(),
      size: fileInfo.size,
      contextLength: 2048,
      threads: 4,
      lastUsed: new Date().toISOString(),
      usageCount: 0
    };

    await storeVersionedObject(metadata);
    return filename;
  }
} 
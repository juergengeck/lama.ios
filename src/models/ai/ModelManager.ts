import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob';
import { deleteFile, getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB, Recipe, VersionNode } from '@refinio/one.core/lib/recipes';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import { createError } from '@refinio/one.core/lib/errors';
import { AIModelMetadataRecipe } from './recipes';

// Register with ONE's type system
declare module '@OneObjectInterfaces' {
  export interface OneVersionedObjectInterfaces {
    AIModelMetadata: AIModelMetadata;
  }

  export interface OneIdObjectInterfaces {
    AIModelMetadata: Pick<AIModelMetadata, '$type$' | 'weightHash'>;
  }
}

/**
 * Metadata for an AI model stored in the system
 */
export interface AIModelMetadata {
  $type$: 'AIModelMetadata';
  weightHash: SHA256Hash<BLOB>;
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
 * Simple in-memory registry for tracking model metadata references
 */
export interface ModelRegistry {
  /** Map of blob hash to metadata hash */
  models: Record<string, SHA256IdHash<AIModelMetadata>>;
}

/**
 * All recipes for AI models
 */
export const ModelRecipes: Recipe[] = [
  AIModelMetadataRecipe
];

/**
 * Manages AI model storage and metadata using ONE platform patterns
 */
export class ModelManager {
  private static instance: ModelManager | null = null;
  private registry: ModelRegistry = { models: {} };
  private initialized: boolean = false;

  private constructor() {}

  /**
   * Get the ModelManager singleton instance
   */
  public static async getInstance(): Promise<ModelManager> {
    if (!ModelManager.instance) {
      ModelManager.instance = new ModelManager();
      await ModelManager.instance.loadRegistry();
    }
    return ModelManager.instance;
  }

  /**
   * Clear the singleton instance and registry
   * This should be called during logout or cleanup
   */
  public static clearInstance(): void {
    ModelManager.instance = null;
  }

  /**
   * Reset the registry to empty state
   * This is useful when needing to rebuild from storage
   */
  public async resetRegistry(): Promise<void> {
    this.registry = { models: {} };
    await this.loadRegistry();
  }

  /**
   * Load the model registry by querying ONE storage
   */
  private async loadRegistry(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Get all AIModelMetadata objects
      const modelIdHash = await calculateIdHashOfObj<AIModelMetadata>({
        $type$: 'AIModelMetadata',
        weightHash: '' as SHA256Hash<BLOB>,
        createdAt: '',
        size: 0,
        contextLength: 0,
        threads: 0,
        lastUsed: '',
        usageCount: 0
      });
      const models = await getOnlyLatestReferencingObjsHashAndId<'AIModelMetadata'>(modelIdHash, 'AIModelMetadata');

      // Build registry from results
      this.registry = { models: {} };
      for (const model of models) {
        const metadata = await getObjectByIdHash<AIModelMetadata>(model.idHash);
        this.registry.models[metadata.obj.weightHash] = model.idHash;
      }
      this.initialized = true;
    } catch (error) {
      console.warn('Failed to load model registry:', error);
      this.registry = { models: {} };
      // Don't set initialized=true on error so we can retry later
    }
  }

  /**
   * Store a new model or update an existing one
   */
  async storeModel(
    model: ArrayBuffer,
    config: Partial<Omit<AIModelMetadata, '$type$' | 'weightHash' | 'createdAt' | 'size' | 'lastUsed' | 'usageCount'>> = {}
  ): Promise<SHA256Hash<BLOB>> {
    try {
      // Store the model file as blob
      const blobResult = await storeArrayBufferAsBlob(model);
      const weightHash = blobResult.hash;

      // Create or update model metadata
      const modelObj: AIModelMetadata = {
        $type$: 'AIModelMetadata',
        weightHash,
        createdAt: new Date().toISOString(),
        size: model.byteLength,
        contextLength: config.contextLength ?? 2048,
        threads: config.threads ?? 4,
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        ...config
      };

      // Store metadata and get its ID hash
      await storeVersionedObject(modelObj);
      const idHash = await calculateIdHashOfObj(modelObj);
      
      // Update registry
      this.registry.models[weightHash] = idHash;

      return weightHash;
    } catch (error) {
      throw createError('MODEL-STORE', { error: String(error) });
    }
  }

  /**
   * Load a model's data
   */
  async loadModel(weightHash: SHA256Hash<BLOB>): Promise<{ data: ArrayBuffer; metadata: AIModelMetadata }> {
    try {
      const idHash = this.registry.models[weightHash];
      if (!idHash) {
        throw new Error('Model not found in registry');
      }

      const [data, metadata] = await Promise.all([
        readBlobAsArrayBuffer(weightHash),
        getObjectByIdHash<AIModelMetadata>(idHash)
      ]);

      // Update usage stats
      const updatedMetadata = {
        ...metadata.obj,
        lastUsed: new Date().toISOString(),
        usageCount: metadata.obj.usageCount + 1
      };
      await storeVersionedObject(updatedMetadata);

      return { data, metadata: updatedMetadata };
    } catch (error) {
      throw createError('MODEL-LOAD', { error: String(error) });
    }
  }

  /**
   * List all stored models
   */
  async listModels(): Promise<AIModelMetadata[]> {
    try {
      return Promise.all(
        Object.values(this.registry.models).map(async idHash => {
          const result = await getObjectByIdHash<AIModelMetadata>(idHash);
          return result.obj;
        })
      );
    } catch (error) {
      throw createError('MODEL-LIST', { error: String(error) });
    }
  }

  /**
   * Delete a model and its associated data
   */
  async deleteModel(weightHash: SHA256Hash<BLOB>): Promise<void> {
    try {
      // Delete the model blob
      await deleteFile(weightHash, 'objects');
      
      // Remove from registry
      delete this.registry.models[weightHash];
    } catch (error) {
      throw createError('MODEL-DELETE', { error: String(error) });
    }
  }

  /**
   * Get the filesystem path for a model file
   * This is needed for native module access
   */
  getModelPath(weightHash: SHA256Hash<BLOB>): string {
    const storageDir = getStorageDir('objects');
    return `${storageDir}/${weightHash}`;
  }
} 
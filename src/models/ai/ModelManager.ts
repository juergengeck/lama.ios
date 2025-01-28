import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob';
import { getInstanceDirectory } from '@refinio/one.core/lib/instance';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB, Recipe, VersionNode } from '@refinio/one.core/lib/recipes';
import type { Model } from '@src/models/Model';
import { storeVersionedObject, getObjectByIdHash, getObjectByIdObj } from '@refinio/one.core/lib/storage-versioned-objects';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

// Register with ONE's type system
declare module '@OneObjectInterfaces' {
  export interface OneVersionedObjectInterfaces {
    ModelMetadataStorage: ModelMetadataStorage;
    ModelRegistry: ModelRegistry;
  }

  export interface OneIdObjectInterfaces {
    ModelRegistry: Pick<ModelRegistry, 'id' | '$type$'>;
  }
}

/**
 * Model metadata domain type
 */
export interface ModelMetadata {
  /** Model name for display */
  name?: string;
  /** Model architecture (e.g. 'llama', 'mistral') */
  architecture?: string;
  /** Number of model parameters */
  parameters?: number;
  /** Maximum context length in tokens */
  contextLength?: number;
  /** Quantization method used */
  quantization?: string;
}

/**
 * Model metadata storage type
 */
export interface ModelMetadataStorage {
  $type$: 'ModelMetadataStorage';
  /** Reference to the unversioned model blob */
  blobHash: SHA256Hash<BLOB>;
  /** When the model was downloaded/created */
  createdAt: string;
  /** Size in bytes */
  size: number;
  /** Model metadata */
  metadata: ModelMetadata;
}

/**
 * Central registry for tracking all models
 */
export interface ModelRegistry {
  $type$: 'ModelRegistry';
  $versionHash$?: SHA256Hash<VersionNode>;
  id: 'ModelRegistry';
  /** Map of blob hash to metadata storage hash */
  models: Map<string, SHA256IdHash<ModelMetadataStorage>>;
}

/**
 * Recipe for ModelMetadataStorage type
 */
export const ModelMetadataStorageRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'ModelMetadataStorage',
  rule: [
    {
      itemprop: 'blobHash',
      itemtype: { type: 'referenceToBlob' },
      isId: true
    },
    {
      itemprop: 'createdAt',
      itemtype: { type: 'string' }
    },
    {
      itemprop: 'size',
      itemtype: { type: 'number' }
    },
    {
      itemprop: 'metadata',
      itemtype: { 
        type: 'object',
        rules: [
          {
            itemprop: 'name',
            itemtype: { type: 'string' },
            optional: true
          },
          {
            itemprop: 'architecture',
            itemtype: { type: 'string' },
            optional: true
          },
          {
            itemprop: 'parameters',
            itemtype: { type: 'number' },
            optional: true
          },
          {
            itemprop: 'contextLength',
            itemtype: { type: 'number' },
            optional: true
          },
          {
            itemprop: 'quantization',
            itemtype: { type: 'string' },
            optional: true
          }
        ]
      }
    }
  ]
};

/**
 * Recipe for ModelRegistry type
 */
export const ModelRegistryRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'ModelRegistry',
  rule: [
    {
      itemprop: 'id',
      isId: true,
      itemtype: { type: 'string', regexp: /^ModelRegistry$/ }
    },
    {
      itemprop: 'models',
      itemtype: {
        type: 'map',
        key: { type: 'string' },
        value: { type: 'referenceToId', allowedTypes: new Set(['ModelMetadataStorage']) }
      }
    }
  ]
};

/**
 * All recipes for AI models
 */
export const ModelRecipes: Recipe[] = [
  ModelMetadataStorageRecipe,
  ModelRegistryRecipe
];

/**
 * Stored model information returned by listModels
 */
export interface StoredModel {
  hash: SHA256Hash<BLOB>;
  path: string;
  downloadDate: Date;
  size: number;
  metadata: ModelMetadata;
}

/**
 * Manages AI model storage and metadata
 */
export class ModelManager {
  private static readonly REGISTRY_ID = 'ModelRegistry';
  private static instance: ModelManager;

  private constructor() {}

  /**
   * Get the ModelManager singleton instance
   */
  public static async getInstance(): Promise<ModelManager> {
    if (!ModelManager.instance) {
      ModelManager.instance = new ModelManager();
      await ModelManager.createRegistryIfNotExist();
    }
    return ModelManager.instance;
  }

  /**
   * Store a model file with metadata
   * @param model The model file as ArrayBuffer
   * @param metadata Optional model metadata
   * @returns The stored model's blob hash
   * @throws {Error} If storing fails
   */
  async storeModel(model: ArrayBuffer, metadata: ModelMetadata = {}): Promise<SHA256Hash<BLOB>> {
    try {
      // Store the model file as blob
      const blobResult = await storeArrayBufferAsBlob(model);
      const blobHash = blobResult.hash;

      // Create and store metadata
      const modelMetadata: ModelMetadataStorage = {
        $type$: 'ModelMetadataStorage',
        blobHash,
        createdAt: new Date().toISOString(),
        size: model.byteLength,
        metadata
      };
      const metadataResult = await storeVersionedObject(modelMetadata);
      const metadataIdHash = await calculateIdHashOfObj(metadataResult.obj);

      // Update registry
      const registry = await getObjectByIdObj<ModelRegistry>({
        $type$: 'ModelRegistry',
        id: ModelManager.REGISTRY_ID,
        models: new Map()
      });
      registry.obj.models.set(blobHash, metadataIdHash);
      await ModelManager.updateRegistry(registry.obj.models);

      return blobHash;
    } catch (error) {
      throw new Error(`Failed to store model: ${error}`);
    }
  }

  /**
   * Delete a model and its metadata
   * @param hash The model's blob hash
   * @throws {Error} If deletion fails
   */
  async deleteModel(hash: SHA256Hash<BLOB>): Promise<void> {
    try {
      // Update registry to remove model
      const registry = await getObjectByIdObj<ModelRegistry>({
        $type$: 'ModelRegistry',
        id: ModelManager.REGISTRY_ID,
        models: new Map()
      });
      registry.obj.models.delete(hash);
      await ModelManager.updateRegistry(registry.obj.models);

      // Create empty metadata to mark as deleted
      const emptyMetadata: ModelMetadataStorage = {
        $type$: 'ModelMetadataStorage',
        blobHash: hash,
        createdAt: new Date().toISOString(),
        size: 0,
        metadata: {}
      };
      await storeVersionedObject(emptyMetadata);
    } catch (error) {
      throw new Error(`Failed to delete model: ${error}`);
    }
  }

  /**
   * Load a model from blob storage
   * @param hash The blob's SHA256 hash
   * @returns The model file as ArrayBuffer
   * @throws {Error} If loading fails
   */
  async loadModel(hash: SHA256Hash<BLOB>): Promise<ArrayBuffer> {
    try {
      return await readBlobAsArrayBuffer(hash);
    } catch (error) {
      throw new Error(`Failed to load model: ${error}`);
    }
  }

  /**
   * List all stored models with their metadata
   * @returns Array of stored model information
   */
  async listModels(): Promise<StoredModel[]> {
    try {
      const models: StoredModel[] = [];
      
      // Get all models from registry
      const registry = await getObjectByIdObj<ModelRegistry>({
        $type$: 'ModelRegistry',
        id: ModelManager.REGISTRY_ID,
        models: new Map()
      });
      
      for (const [blobHash, metadataIdHash] of registry.obj.models.entries()) {
        try {
          const result = await getObjectByIdHash<ModelMetadataStorage>(metadataIdHash);
          if (result && result.obj.size > 0) { // Skip deleted models
            models.push({
              hash: result.obj.blobHash,
              path: this.getModelPath(result.obj.blobHash),
              downloadDate: new Date(result.obj.createdAt),
              size: result.obj.size,
              metadata: result.obj.metadata
            });
          }
        } catch (error) {
          console.warn(`Failed to get metadata for hash ${metadataIdHash}:`, error);
          // Continue with next model instead of failing completely
        }
      }

      return models;
    } catch (error) {
      throw new Error(`Failed to list models: ${error}`);
    }
  }

  /**
   * Get the filesystem path for a model
   * @param hash The model's blob hash
   * @returns The model's path in the instance directory
   */
  private getModelPath(hash: SHA256Hash<BLOB>): string {
    return `${getInstanceDirectory()}/blobs/${hash}`;
  }

  /**
   * Create the model registry if it doesn't exist
   */
  private static async createRegistryIfNotExist(): Promise<void> {
    try {
      await getObjectByIdObj<ModelRegistry>({
        $type$: 'ModelRegistry',
        id: ModelManager.REGISTRY_ID,
        models: new Map()
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'FileNotFoundError') {
        await storeVersionedObject<ModelRegistry>({
          $type$: 'ModelRegistry',
          id: ModelManager.REGISTRY_ID,
          models: new Map()
        });
      } else {
        throw error;
      }
    }
  }

  /**
   * Update the model registry
   */
  private static async updateRegistry(models: ModelRegistry['models']): Promise<void> {
    await storeVersionedObject<ModelRegistry>({
      $type$: 'ModelRegistry',
      id: ModelManager.REGISTRY_ID,
      models
    });
  }
} 
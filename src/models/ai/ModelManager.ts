import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob';
import { getInstanceDirectory } from '@refinio/one.core/lib/instance';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import * as FileSystem from 'expo-file-system';

/**
 * Model metadata interface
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

export interface StoredModel {
  hash: SHA256Hash<BLOB>;
  path: string;
  downloadDate: Date;
  size: number;
  metadata?: ModelMetadata;
}

/**
 * Manages model files in one.core's blob storage
 */
export class ModelManager {
  private readonly metadataDir: string;

  constructor() {
    const instanceDir = getInstanceDirectory();
    if (!instanceDir) {
      throw new Error('Instance directory not available');
    }
    this.metadataDir = `${instanceDir}/model-metadata`;
    this.ensureMetadataDir();
  }

  private async ensureMetadataDir() {
    try {
      const info = await FileSystem.getInfoAsync(this.metadataDir);
      if (!info.exists) {
        await FileSystem.makeDirectoryAsync(this.metadataDir);
      }
    } catch (error) {
      console.warn('Failed to create metadata directory:', error);
    }
  }

  private getMetadataPath(hash: SHA256Hash<BLOB>): string {
    return `${this.metadataDir}/${hash}.json`;
  }

  private async saveMetadata(hash: SHA256Hash<BLOB>, metadata: ModelMetadata) {
    try {
      const path = this.getMetadataPath(hash);
      await FileSystem.writeAsStringAsync(path, JSON.stringify(metadata));
    } catch (error) {
      console.warn('Failed to save metadata:', error);
    }
  }

  private async loadMetadata(hash: SHA256Hash<BLOB>): Promise<ModelMetadata | undefined> {
    try {
      const path = this.getMetadataPath(hash);
      const info = await FileSystem.getInfoAsync(path);
      if (info.exists) {
        const data = await FileSystem.readAsStringAsync(path);
        return JSON.parse(data);
      }
    } catch (error) {
      console.warn('Failed to load metadata:', error);
    }
    return undefined;
  }

  /**
   * Store model file in blob storage
   * @param buffer The model file as ArrayBuffer
   * @param metadata Optional model metadata
   * @returns Object containing the blob hash and path
   * @throws {Error} If storing fails
   */
  async storeModel(buffer: ArrayBuffer, metadata?: ModelMetadata): Promise<{
    hash: SHA256Hash<BLOB>;
    path: string;
  }> {
    try {
      const result = await storeArrayBufferAsBlob(buffer);
      const path = this.getModelPath(result.hash);
      
      if (metadata) {
        await this.saveMetadata(result.hash, metadata);
      }

      return { hash: result.hash, path };
    } catch (error) {
      throw new Error(`Failed to store model: ${error}`);
    }
  }

  /**
   * Get the filesystem path for a model blob
   * @param hash The blob's SHA256 hash
   * @returns Absolute path to the blob file
   * @throws {Error} If instance directory is not available
   */
  getModelPath(hash: SHA256Hash<BLOB>): string {
    const instanceDir = getInstanceDirectory();
    if (!instanceDir) {
      throw new Error('Instance directory not available');
    }
    return `${instanceDir}/blobs/${hash}`;
  }

  /**
   * Delete a model from blob storage
   * @param hash The blob's SHA256 hash
   * @throws {Error} If deletion fails
   */
  async deleteModel(hash: SHA256Hash<BLOB>): Promise<void> {
    try {
      // Delete model file
      const path = this.getModelPath(hash);
      await FileSystem.deleteAsync(path, { idempotent: true });
      
      // Delete metadata
      const metadataPath = this.getMetadataPath(hash);
      await FileSystem.deleteAsync(metadataPath, { idempotent: true });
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
   * List all stored models
   * @returns Array of stored model information
   * @throws {Error} If listing fails
   */
  async listModels(): Promise<StoredModel[]> {
    try {
      const instanceDir = getInstanceDirectory();
      if (!instanceDir) {
        throw new Error('Instance directory not available');
      }

      const blobsDir = `${instanceDir}/blobs`;
      const files = await FileSystem.readDirectoryAsync(blobsDir);
      
      const models: StoredModel[] = [];
      for (const file of files) {
        const path = `${blobsDir}/${file}`;
        const info = await FileSystem.getInfoAsync(path);
        
        if (info.exists) {
          const metadata = await this.loadMetadata(file as SHA256Hash<BLOB>);
          models.push({
            hash: file as SHA256Hash<BLOB>,
            path,
            downloadDate: new Date(info.modificationTime * 1000),
            size: info.size,
            metadata
          });
        }
      }
      
      return models;
    } catch (error) {
      throw new Error(`Failed to list models: ${error}`);
    }
  }
} 
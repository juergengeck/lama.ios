import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob';
import { getInstanceDirectory } from '@refinio/one.core/lib/instance';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes.js';
import type { AudioBlobDescriptor } from '../../recipes/AudioRecipes';
import type { Model } from '@src/models/Model';
import type { Settings } from '@src/settings/types';

/**
 * Audio metadata interface
 */
export interface AudioMetadata {
  /** Audio name for display */
  name?: string;
  /** Recording date */
  recordedAt?: Date;
  /** Duration in seconds */
  duration?: number;
  /** Sample rate in Hz */
  sampleRate?: number;
  /** Number of channels */
  channels?: number;
}

export interface StoredAudio {
  hash: SHA256Hash<BLOB>;
  path: string;
  metadata?: AudioMetadata;
}

/**
 * Manages audio files in one.core's blob storage
 */
export class AudioManager {
  private readonly model: Model;

  constructor(model: Model) {
    this.model = model;
  }

  /**
   * Store audio file in blob storage
   * @param buffer The audio file as ArrayBuffer
   * @param metadata Optional audio metadata
   * @returns Object containing the blob hash and path
   * @throws {Error} If storing fails
   */
  async storeAudio(buffer: ArrayBuffer, metadata?: AudioMetadata): Promise<{
    hash: SHA256Hash<BLOB>;
    path: string;
  }> {
    try {
      const result = await storeArrayBufferAsBlob(buffer);
      const path = this.getAudioPath(result.hash);
      
      if (metadata) {
        const settings = await this.model.settingsManager.getValue('audio');
        await this.model.settingsManager.setValue('audio', {
          ...settings,
          files: {
            ...settings?.files,
            [result.hash]: metadata
          }
        });
      }

      return { hash: result.hash, path };
    } catch (error) {
      throw new Error(`Failed to store audio: ${error}`);
    }
  }

  /**
   * Get the filesystem path for an audio blob
   * @param hash The blob's SHA256 hash
   * @returns Absolute path to the blob file
   * @throws {Error} If instance directory is not available
   */
  getAudioPath(hash: SHA256Hash<BLOB>): string {
    const instanceDir = getInstanceDirectory();
    if (!instanceDir) {
      throw new Error('Instance directory not available');
    }
    return `${instanceDir}/blobs/${hash}`;
  }

  /**
   * Delete an audio from blob storage
   * @param hash The blob's SHA256 hash
   * @throws {Error} If deletion fails
   */
  async deleteAudio(hash: SHA256Hash<BLOB>): Promise<void> {
    try {
      const settings = await this.model.settingsManager.getValue('audio');
      if (settings?.files) {
        const { [hash]: _, ...remainingFiles } = settings.files;
        await this.model.settingsManager.setValue('audio', {
          ...settings,
          files: remainingFiles
        });
      }
    } catch (error) {
      throw new Error(`Failed to delete audio: ${error}`);
    }
  }

  /**
   * Load an audio from blob storage
   * @param hash The blob's SHA256 hash
   * @returns The audio file as ArrayBuffer
   * @throws {Error} If loading fails
   */
  async loadAudio(hash: SHA256Hash<BLOB>): Promise<ArrayBuffer> {
    try {
      return await readBlobAsArrayBuffer(hash);
    } catch (error) {
      throw new Error(`Failed to load audio: ${error}`);
    }
  }

  /**
   * List all stored audio files
   * @returns Array of stored audio information
   * @throws {Error} If listing fails
   */
  async listAudio(): Promise<StoredAudio[]> {
    try {
      const settings = await this.model.settingsManager.getValue('audio');
      if (!settings?.files) {
        return [];
      }

      return Object.entries(settings.files).map(([hash, metadata]) => ({
        hash: hash as SHA256Hash<BLOB>,
        path: this.getAudioPath(hash as SHA256Hash<BLOB>),
        metadata
      }));
    } catch (error) {
      throw new Error(`Failed to list audio files: ${error}`);
    }
  }
} 
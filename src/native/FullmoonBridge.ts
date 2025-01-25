import { NativeModules, Platform } from 'react-native';
import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { BlobDescriptor } from '@refinio/one.models/lib/recipes/BlobRecipes.js';
import type { BLOB } from '@refinio/one.core/lib/recipes.js';
import { BlobDescriptorRecipe } from '@refinio/one.models/lib/recipes/BlobRecipes.js';

const { FullmoonModule } = NativeModules;

if (!FullmoonModule) {
  throw new Error(
    'Fullmoon native module not found. Make sure native dependencies are properly linked.'
  );
}

/**
 * Bridge interface for Fullmoon LLM integration
 */
export interface FullmoonConfig {
  threads: number;
  batchSize: number;
  temperature: number;
  modelBlobHash: SHA256Hash<BLOB>;
}

export interface FullmoonResponse {
  text: string;
  tokens: number;
  timings: {
    start: number;
    end: number;
  };
}

export interface FullmoonError {
  code: string;
  message: string;
  details?: unknown;
}

/**
 * Native bridge implementation for Fullmoon using ONE's blob storage
 */
export class FullmoonBridge {
  private config: FullmoonConfig;
  private isInitialized = false;
  private modelPath?: string;

  constructor(config: FullmoonConfig) {
    this.config = config;
  }

  /**
   * Initialize the Fullmoon runtime with model from ONE blob storage
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      return;
    }

    try {
      // Load model from blob storage
      const modelBuffer = await readBlobAsArrayBuffer(this.config.modelBlobHash);
      
      // Create temporary file path for model
      const tempPath = `${Platform.OS === 'ios' ? FullmoonModule.getTemporaryDirectory() : '/data/local/tmp'}/model-${Date.now()}.bin`;
      await FullmoonModule.writeBufferToFile(modelBuffer, tempPath);
      this.modelPath = tempPath;

      // Initialize with temporary file
      await FullmoonModule.initialize({
        ...this.config,
        modelPath: tempPath
      });

      this.isInitialized = true;
    } catch (error) {
      const err: FullmoonError = {
        code: 'INIT_FAILED',
        message: 'Failed to initialize Fullmoon',
        details: error
      };
      throw err;
    }
  }

  /**
   * Store a model file in ONE's blob storage
   */
  static async storeModel(modelBuffer: ArrayBuffer): Promise<SHA256Hash<BLOB>> {
    const result = await storeArrayBufferAsBlob(modelBuffer);
    return result.hash;
  }

  /**
   * Generate chat completion
   */
  async chat(messages: { role: string; content: string }[]): Promise<FullmoonResponse> {
    if (!this.isInitialized) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      const startTime = Date.now();
      const result = await FullmoonModule.chat(messages);
      const endTime = Date.now();

      return {
        text: result.text,
        tokens: result.tokens,
        timings: {
          start: startTime,
          end: endTime
        }
      };
    } catch (err) {
      throw new Error(`Chat failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Generate summary
   */
  async summarize(messages: { role: string; content: string }[]): Promise<FullmoonResponse> {
    if (!this.isInitialized) {
      throw new Error('Fullmoon not initialized');
    }

    try {
      const startTime = Date.now();
      const result = await FullmoonModule.summarize(messages);
      const endTime = Date.now();

      return {
        text: result.text,
        tokens: result.tokens,
        timings: {
          start: startTime,
          end: endTime
        }
      };
    } catch (err) {
      throw new Error(`Summary failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Update runtime configuration
   */
  async updateConfig(config: Partial<FullmoonConfig>): Promise<void> {
    this.config = {
      ...this.config,
      ...config
    };

    if (this.isInitialized) {
      await FullmoonModule.initialize(this.config);
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (!this.isInitialized) return;
    this.isInitialized = false;
  }
} 
import type { AIProvider, AICapability } from '../AIModel';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { LlamaModel } from 'llama.rn';
import type { GenerationProgressEvent, ModelStateEvent, ModelLoadEvent, GenerateParams, GenerateResult } from '../types';

/**
 * Provider implementation for local LLM inference using llama.rn
 */
export class LlamaProvider implements AIProvider {
  public readonly name = 'llama.rn';
  private model: LlamaModel | null = null;
  private modelPath: string;

  /**
   * Event emitted during text generation
   */
  public readonly onProgress = new OEvent<(event: GenerationProgressEvent) => void>();

  /**
   * Event emitted when model state changes
   */
  public readonly onStateChange = new OEvent<(event: ModelStateEvent) => void>();

  /**
   * Event emitted during model loading
   */
  public readonly onLoadProgress = new OEvent<(event: ModelLoadEvent) => void>();

  constructor(modelBlobHash: SHA256Hash<BLOB>) {
    this.modelPath = modelBlobHash;
  }

  /**
   * Provider capabilities
   */
  get capabilities(): AICapability {
    return {
      isAvailable: true,
      requiresNetwork: false,
      maxContextSize: 4096, // This should match the model's context size
      supportsStreaming: true
    };
  }

  /**
   * Initialize the provider
   */
  async initialize(): Promise<void> {
    if (this.model) {
      return;
    }

    this.onStateChange.emit({ state: 'loading' });
    
    try {
      this.model = await LlamaModel.create({
        model: this.modelPath,
        numThreads: 4,
        contextSize: 4096,
        batchSize: 512,
        gpuLayers: 0 // CPU only for now
      });
      
      this.onStateChange.emit({ state: 'ready' });
    } catch (error) {
      this.onStateChange.emit({ 
        state: 'error', 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Generate text using the local model
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    this.onStateChange.emit({ state: 'generating' });

    const startTime = Date.now() / 1000;
    let generatedTokens = 0;

    try {
      const completion = await this.model.complete(params.input, {
        maxTokens: params.maxTokens ?? 2048,
        temperature: params.temperature ?? 0.7,
        topP: params.topP ?? 0.9,
        stopSequences: params.stopTokens,
        onToken: (token: string) => {
          generatedTokens++;
          const elapsedTime = (Date.now() / 1000) - startTime;
          this.onProgress.emit({
            generatedTokens,
            partialText: token,
            elapsedTime,
            tokensPerSecond: generatedTokens / elapsedTime
          });
        }
      });

      const endTime = Date.now() / 1000;
      const elapsed = endTime - startTime;

      this.onStateChange.emit({ state: 'ready' });
      return {
        text: completion,
        tokens: generatedTokens,
        timings: {
          start: startTime,
          end: endTime,
          elapsed,
          tokensPerSecond: generatedTokens / elapsed
        }
      };
    } catch (error) {
      this.onStateChange.emit({ 
        state: 'error', 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Load model session state from a blob hash
   */
  async loadSession(sessionBlobHash: SHA256Hash<BLOB>): Promise<void> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    // We need to reinitialize the model with the session state
    await this.cleanup();
    this.modelPath = sessionBlobHash;
    await this.initialize();
  }

  /**
   * Save model session state to a blob hash
   */
  async saveSession(sessionBlobHash: SHA256Hash<BLOB>): Promise<void> {
    if (!this.model) {
      throw new Error('Model not initialized');
    }

    // The session state is just the model path for now
    // In the future we could save more state like KV cache
    this.modelPath = sessionBlobHash;
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (this.model) {
      await this.model.destroy();
      this.model = null;
    }
  }
} 
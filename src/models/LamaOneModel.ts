import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent, ModelInfo } from './types';
import type { LLMProvider, LLMCapability } from '../../types/llm';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Clean implementation for local LLM inference using llama.rn
 * Provides high-level interface while maintaining direct access to native features
 */
export class LamaOneModel implements LLMProvider {
  private modelPath: string;
  private state: ModelState = 'loading';
  private initialized: boolean = false;
  private context: any = null;

  public readonly llmName: string = 'llama.rn';
  public readonly capabilities: LLMCapability[] = ['chat', 'inference', 'tool_calling'];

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
  public readonly onLoadProgress = new OEvent<(event: { progress: number }) => void>();

  constructor(modelPath: string) {
    console.log('[LamaOneModel] Constructor called with path:', modelPath);
    this.modelPath = modelPath;
  }

  /**
   * Get current model path
   */
  get currentModelPath(): string {
    return this.modelPath;
  }

  /**
   * Get current model state
   */
  get currentState(): ModelState {
    return this.state;
  }

  private setState(state: ModelState, error?: string) {
    this.state = state;
    this.onStateChange.emit({ state, error });
  }

  /**
   * Initialize the model with optimal defaults
   */
  async initialize(): Promise<void> {
    try {
      console.log('[LamaOneModel] Starting initialization');
      this.setState('loading');
      
      // Check if file exists
      const fileInfo = await FileSystem.getInfoAsync(this.modelPath);
      if (!fileInfo.exists) {
        console.error('[LamaOneModel] Model file not found:', this.modelPath);
        throw new Error(`Model file not found: ${this.modelPath}`);
      }

      console.log('[LamaOneModel] File exists:', this.modelPath);

      // Clean up path - handle both file:// and file: prefixes
      const cleanPath = this.modelPath.replace(/^file:\/\/|^file:/i, '');
      console.log('[LamaOneModel] Cleaned path:', cleanPath);
      
      // Initialize with optimal defaults
      const config = {
        model: cleanPath,  // Use cleaned path here
        threads: 4,
        use_mlock: true,
        n_gpu_layers: Platform.OS === 'ios' ? 99 : 0, // Your device supports Metal (Apple9)
      };
      
      // Initialize model
      let initLlama;
      try {
        const llamaRN = require('llama.rn');
        console.log('[LamaOneModel] llama.rn module loaded:', !!llamaRN);
        initLlama = llamaRN.initLlama;
        if (!initLlama) {
          throw new Error('initLlama function not found in llama.rn module');
        }
      } catch (err) {
        console.error('[LamaOneModel] Failed to load llama.rn module:', err);
        throw new Error(`Failed to load llama.rn module: ${err instanceof Error ? err.message : String(err)}`);
      }

      console.log('[LamaOneModel] Initializing with config:', config);
      this.context = await initLlama(config, (progress: number) => {
        console.log('[LamaOneModel] Loading progress:', progress);
        this.onLoadProgress.emit({ progress });
      });
      
      if (!this.context) {
        throw new Error('Model initialization failed: context is null');
      }

      console.log('[LamaOneModel] Initialization successful');
      this.initialized = true;
      this.setState('ready');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Initialization failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state
      });
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    try {
      console.log('[LamaOneModel] Cleaning up resources');
      if (this.initialized && this.context) {
        await this.context.release();
        this.context = null;
        this.initialized = false;
      }
      this.setState('loading');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Cleanup failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state
      });
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ModelInfo> {
    if (!this.initialized || !this.context) {
      throw new Error('Model not initialized');
    }

    const model = this.context.model;

    return {
      llmName: model.name,
      path: this.modelPath,
      size: model.size || 0,
      backend: 'llama',
      device: this.context.gpu ? 'gpu' : 'cpu',
      capabilities: ['chat', 'inference', 'tool_calling'],
      memoryStats: await this.getMemoryStats()
    };
  }

  /**
   * Get memory statistics
   */
  private async getMemoryStats(): Promise<ModelInfo['memoryStats']> {
    if (!this.initialized || !this.context) {
      throw new Error('Model not initialized');
    }

    const result = await this.context.bench(1, 1, 1, 1);
    return {
      memory: result.ppAvg,
      peakMemory: result.ppStd,
      memoryLimit: result.modelSize
    };
  }

  /**
   * Generate text from a prompt or chat messages
   */
  async generate(params: GenerateParams): Promise<GenerateResult> {
    if (!this.initialized || !this.context) {
      throw new Error('Model not initialized');
    }

    try {
      this.setState('generating');

      // Common completion parameters
      const completionParams = {
        max_tokens: params.maxTokens || 2048,
        temperature: params.temperature || 0.7,
        top_p: params.topP || 0.9,
        stop: params.stopTokens,
        stream: true,
        // Tool calling support
        tools: params.tools,
        tool_choice: params.tool_choice,
        // Response format
        response_format: params.response_format,
        // Grammar support
        grammar: params.grammar,
      };

      // Handle either prompt or chat messages
      if (params.messages) {
        Object.assign(completionParams, { messages: params.messages });
      } else if (params.prompt) {
        Object.assign(completionParams, { prompt: params.prompt });
      } else {
        throw new Error('Either prompt or messages must be provided');
      }

      const result = await this.context.completion(completionParams, (data: { token: string }) => {
        this.onProgress.emit({
          text: data.token,
          done: false
        });
      });

      this.setState('ready');
      return {
        text: result.text,
        timeTaken: result.timings?.predicted_ms || 0,
        tool_calls: result.tool_calls
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[LamaOneModel] Generation failed:', {
        error: message,
        modelPath: this.modelPath,
        state: this.state
      });
      this.setState('error', message);
      throw error;
    }
  }

  /**
   * Clean up resources (alias for cleanup)
   */
  async destroy(): Promise<void> {
    await this.cleanup();
  }
} 
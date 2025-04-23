import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GenerateParams, GenerateResult, ModelState, ModelStateEvent, GenerationProgressEvent, ModelInfo } from './types';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as React from 'react';

// Import directly from llama.rn instead of the wrapper
let llama: any = null;
let moduleAvailable = false;

try {
  // Only attempt to load on iOS
  if (Platform.OS === 'ios') {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    llama = require('llama.rn');
    
    if (llama) {
      console.log('[LlamaModel] Successfully loaded llama.rn module directly');
      
      // Log available methods for debugging
      const methods = Object.keys(llama);
      console.log('[LlamaModel] Available methods:', methods.join(', '));
      
      // Set module as available
      moduleAvailable = true;
    } else {
      console.warn('[LlamaModel] llama.rn module loaded but is empty');
    }
  } else {
    console.log('[LlamaModel] llama.rn not available on this platform');
  }
} catch (error) {
  console.error('[LlamaModel] Failed to load llama.rn module:', error instanceof Error ? error.message : String(error));
}

// Set global flag for module availability
(globalThis as any).__LLAMA_MODULE_UNAVAILABLE__ = !moduleAvailable;

// Extend the Llama type to include additional functions that might be available
interface ExtendedLlama {
  isAvailable: () => boolean;
  isPlatformSupported: () => boolean;
  initContext?: (contextId: number, config: any) => Promise<any>;
  modelInfo?: (path: string, skip?: boolean) => Promise<any>;
  releaseContext?: (contextId: number) => Promise<void>;
  completion?: (contextId: number, params: any) => Promise<any>;
  getVersion?: () => string;
}

// Add utility methods to the module
const llamaExtended = {
  ...llama,
  isAvailable: () => moduleAvailable,
  isPlatformSupported: () => Platform.OS === 'ios'
} as ExtendedLlama;

/**
 * Check if platform is supported for llama.rn
 */
export function isPlatformSupportedForLLM(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

// Runtime properties from native module
interface LlamaContextRuntime {
  handle?: string;
  gpu?: boolean;
  reasonNoGPU?: string;
}

export interface LlamaModel {
  getModelInfo(): Promise<ModelInfo>;
  complete(params: GenerateParams): Promise<GenerateResult>;
  destroy(): Promise<void>;
}

/**
 * Clean implementation for local LLM inference using llama-rn
 * Provides high-level interface while maintaining direct access to native features
 */
export class LlamaModel implements LlamaModel {
  private modelPath: string;
  private modelHandle: LlamaContextRuntime | null = null;
  private state: ModelState = 'loading';
  private gpuEnabled: boolean = false;
  private gpuReason?: string;
  private isInitialized: boolean = false;
  private modelLoaded: boolean = false;
  private contextSize: number = 2048;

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
    console.log(`[LlamaModel] Constructor called with model path: ${modelPath}`);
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

  /**
   * Get GPU acceleration status
   */
  get isGPUEnabled(): boolean {
    return this.gpuEnabled;
  }

  /**
   * Get reason why GPU is not available (if any)
   */
  get gpuDisabledReason(): string | undefined {
    return this.gpuReason;
  }

  /**
   * Initialize the model with optimal defaults
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) {
      console.log('[LlamaModel] Already initialized, skipping');
      return;
    }
    
    console.log('[LlamaModel] Initializing LlamaModel');
    
    if (!llamaExtended.initContext) {
      throw new Error('Native module initContext method not available');
    }
    
    // Create parameters object with explicit values
    const llamaConfig = {
      model: this.modelPath.replace(/^file:\/\//, ''),  // Ensure no file:// prefix
      n_ctx: 2048,
      n_threads: 4,
      n_batch: 512,
      n_gpu_layers: 0, // Force CPU-only mode for stability
      verbose: true // Enable detailed logging
    };
    
    console.log('[LlamaModel] Initializing with config:', JSON.stringify(llamaConfig));
      
    // Direct access to initContext
    const contextId = Date.now();
    console.log(`[LlamaModel] Calling initContext with contextId ${contextId}`);
    
    const result = await llamaExtended.initContext(contextId, llamaConfig);
    
    if (!result) {
      throw new Error('Failed to initialize LLM context - null result');
    }
    
    // Store the context handle and other properties
    this.modelHandle = {
      handle: contextId.toString(),
      gpu: result.gpu || false,
      reasonNoGPU: result.reasonNoGPU
    };
    
    // Update state
    this.isInitialized = true;
    this.modelLoaded = true;
    this.gpuEnabled = result.gpu || false;
    this.gpuReason = result.reasonNoGPU;
    
    // Log success
    console.log(`[LlamaModel] Successfully initialized with result:`, 
                JSON.stringify({
                  gpu: this.gpuEnabled,
                  reasonNoGPU: this.gpuReason,
                  contextId
                }));
    
    // Update state
    this.setState('ready');
  }

  /**
   * Load model - ensure the model is properly initialized before use
   */
  async loadModel(): Promise<void> {
    console.log('[LlamaModel] Ensuring model is initialized and ready');
    
    if (!this.isInitialized) {
      console.log('[LlamaModel] Model needs initialization, calling initialize()');
      await this.initialize();
    }
    
    if (!this.isInitialized || !this.modelHandle) {
      throw new Error('Model failed to initialize properly');
    }
  }

  /**
   * Clean up resources
   */
  async cleanup(): Promise<void> {
    if (!this.modelHandle) {
      console.log('[LlamaModel] No model handle to release, skipping cleanup');
      return;
    }

    if (!llamaExtended.releaseContext) {
      throw new Error('Native module releaseContext method not available');
    }

    console.log(`[LlamaModel] Releasing context`);
    
    if (this.modelHandle && this.modelHandle.handle) {
      const contextId = parseInt(this.modelHandle.handle, 10);
      await llamaExtended.releaseContext(contextId);
    }
    
    this.modelHandle = null;
    this.isInitialized = false;
    this.modelLoaded = false;
    this.setState('loading');
    console.log('[LlamaModel] Context released successfully');
  }

  /**
   * Get comprehensive status information
   */
  getStatus(): {
    state: ModelState;
    isInitialized: boolean;
    modelPath: string;
    gpuEnabled: boolean;
    gpuReason?: string;
    nativeModuleAvailable: boolean;
  } {
    return {
      state: this.state,
      isInitialized: this.isInitialized,
      modelPath: this.modelPath,
      gpuEnabled: this.gpuEnabled,
      gpuReason: this.gpuReason,
      nativeModuleAvailable: llamaExtended.isAvailable()
    };
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ModelInfo> {
    if (!llamaExtended.modelInfo) {
      throw new Error('Native module modelInfo method not available');
    }
    
    const modelInfoRaw = await llamaExtended.modelInfo(this.modelPath.replace(/^file:\/\//, ''), false);
    
    console.log('[LlamaModel] Model info loaded:', {
      ...modelInfoRaw,
      path: this.modelPath
    });
    
    const fileName = this.modelPath.split('/').pop() || 'unknown_model';
    
    return {
      name: fileName,
      path: this.modelPath,
      size: modelInfoRaw.size || 0,
      architecture: modelInfoRaw.architecture || 'unknown',
      contextLength: modelInfoRaw.contextLength || this.contextSize,
      parameters: modelInfoRaw.parameters || 0,
      quantization: modelInfoRaw.quantization || 'unknown'
    };
  }

  /**
   * Complete a prompt using the model
   */
  async complete(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized || !this.modelHandle) {
      throw new Error('Model not initialized');
    }
    
    if (!llamaExtended.completion) {
      throw new Error('Native module completion method not available');
    }
    
    console.log('[LlamaModel] Starting completion with params:', JSON.stringify(params));
    
    this.setState('generating');
    
    // Default parameters
    const defaultParams = {
      temperature: 0.7,
      top_p: 0.95,
      n_predict: 512,
      stop: []
    };
    
    // Merge with provided parameters
    const llamaParams = {
      ...defaultParams,
      temperature: params.temperature,
      top_p: params.topP,
      n_predict: params.maxTokens || 512,
      prompt: params.input,
      stop: params.stopTokens || []
    };
    
    console.log('[LlamaModel] Calling completion method');
    
    // Call the native completion method
    const contextId = typeof this.modelHandle.handle === 'string' 
      ? parseInt(this.modelHandle.handle, 10) 
      : 0;
      
    const nativeResult = await llamaExtended.completion(contextId, llamaParams);
    
    console.log('[LlamaModel] Generation completed:', nativeResult);
    
    // Update state after generation
    this.setState('ready');
    
    // Convert native result to GenerateResult format
    const now = Date.now();
    const result: GenerateResult = {
      text: nativeResult.content || '',
      tokens: nativeResult.tokens_predicted || 0,
      finishReason: nativeResult.stop_reason === 0 ? 'length' : 'stop',
      timing: {
        startTime: now - 1000, // Approximate
        endTime: now,
        elapsedTime: 1,
        tokensPerSecond: nativeResult.tokens_predicted || 0
      },
      usage: {
        promptTokens: nativeResult.tokens_evaluated || 0,
        completionTokens: nativeResult.tokens_predicted || 0,
        totalTokens: (nativeResult.tokens_evaluated || 0) + (nativeResult.tokens_predicted || 0)
      }
    };
    
    return result;
  }

  /**
   * Destroy the model instance
   */
  async destroy(): Promise<void> {
    return this.cleanup();
  }

  /**
   * Update model state and emit event
   */
  private setState(state: ModelState, error?: string): void {
    this.state = state;
    
    // Emit state change event
    this.onStateChange.emit({
      state,
      error
    });
  }
} 
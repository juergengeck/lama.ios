import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { GeneratePromptResponse, LlamaContextInfo, LlamaRequest, LlamaResponse, LlmRequest, LlmResponse } from '../../types';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as React from 'react';
import { initLlama } from 'llama.rn';
import { prompt, release } from 'llama.rn';
import ILLMService from '../interfaces/ILLMService';
import { errorEvent, infoEvent } from '../common/events';
import Llama from 'react-native/Libraries/Blob/File';

// Use dynamic import approach instead of static require
let llama: any = null;
let moduleAvailable = false;
let moduleLoading = false;

// Define missing types
interface GenerationProgressEvent {
  text: string;
  token: string;
  progress: number;
}

interface ModelStateEvent {
  state: ModelState;
  error?: string;
}

type ModelState = 'loading' | 'ready' | 'generating' | 'error';

interface ModelInfo {
  name: string;
  path: string;
  size: number;
  architecture: string;
  contextLength: number;
  parameters: number;
  quantization: string;
}

interface GenerateParams {
  input: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stopTokens?: string[];
}

interface TimingInfo {
  startTime: number;
  endTime: number;
  elapsedTime: number;
  tokensPerSecond: number;
}

interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

interface GenerateResult {
  text: string;
  tokens: number;
  finishReason: 'stop' | 'length' | 'error';
  timing: TimingInfo;
  usage: TokenUsage;
}

// Define the expected interface of the llama.rn module
interface LlamaRNModule {
  isAvailable: () => boolean;
  isPlatformSupported: () => boolean;
  initLlama?: (contextId: number, config: any) => Promise<any>;
  modelInfo?: (path: string, skip?: boolean) => Promise<any>;
  releaseAllLlama?: () => Promise<void>;
  LlamaContext?: {
    complete: (contextId: number, params: any) => Promise<any>;
  };
  getVersion?: () => string;
}

// Module wrapper with utility methods
let llamaModule: LlamaRNModule = {
  isAvailable: () => moduleAvailable,
  isPlatformSupported: () => Platform.OS === 'ios'
};

/**
 * Load the llama module dynamically
 * This avoids the "Native module not available" errors when the module is imported
 * but not yet fully initialized.
 */
export async function loadLlamaModule(): Promise<any> {
  if (llama !== null) {
    return llama;
  }
  
  if (moduleLoading) {
    // Wait for existing load operation to complete
    while(moduleLoading) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return llama;
  }
  
  moduleLoading = true;
  
  try {
    // Only attempt to load on iOS
    if (Platform.OS === 'ios') {
      console.log('[LlamaModel] Dynamically importing llama.rn module');
      
      // Use dynamic import instead of require
      const importedModule = await import('llama.rn');
      
      if (importedModule && Object.keys(importedModule).length > 0) {
        console.log('[LlamaModel] Successfully loaded llama.rn module dynamically');
        
        // Log available methods for debugging
        const methods = Object.keys(importedModule);
        console.log('[LlamaModel] Available methods:', methods.join(', '));
        
        // Set module as available
        moduleAvailable = true;
        llama = importedModule;
        
        // Update llamaModule with methods from the loaded module
        Object.assign(llamaModule, importedModule);
      } else {
        console.warn('[LlamaModel] llama.rn module loaded but is empty');
      }
    } else {
      console.log('[LlamaModel] llama.rn not available on this platform');
    }
  } catch (error) {
    console.error('[LlamaModel] Failed to load llama.rn module:', error instanceof Error ? error.message : String(error));
  } finally {
    moduleLoading = false;
  }
  
  // Set global flag for module availability
  (globalThis as any).__LLAMA_MODULE_UNAVAILABLE__ = !moduleAvailable;
  
  return llama;
}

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
  private llamaContext: any = null;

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
      console.log('[LlamaModel] Already initialized');
      return;
    }
    
    if (!this.modelPath) {
      throw new Error('Model path is undefined or empty');
    }
    
    // Strip file:// prefix if present
    this.modelPath = this.modelPath.replace(/^file:\/\//, '');
    
    console.log(`[LlamaModel] Initializing with model path: ${this.modelPath}`);
    
    try {
      // Check if file exists and get file stats
      try {
        const RNFS = require('react-native-fs');
        const fileStats = await RNFS.stat(this.modelPath);
        console.log(`[LlamaModel] Model file exists: ${fileStats.isFile()}, Size: ${fileStats.size} bytes`);
      } catch (fileError) {
        console.error(`[LlamaModel] Error checking model file: ${fileError}`);
      }
      
      // Detect simulator based on path patterns
      const isSimulator = this.modelPath.includes('/CoreSimulator/') || 
                          this.modelPath.includes('Simulator');
      
      // Set GPU layers to 0 on simulator to avoid GPU-related crashes
      const gpuLayers = isSimulator ? 0 : 0; // Forcing 0 GPU layers to debug
      
      console.log(`[LlamaModel] Running on ${isSimulator ? 'simulator' : 'device'}, using n_gpu_layers=${gpuLayers}`);
      
      // Print debug info about llama.rn
      try {
        const llamaInfo = await this.getLlamaRNVersion();
        console.log(`[LlamaModel] llama.rn version info: ${llamaInfo}`);
      } catch (infoError) {
        console.log(`[LlamaModel] Error getting llama.rn version info: ${infoError}`);
      }
      
      // Initialize with explicit parameters for debugging
      const initParams = {
        model: this.modelPath,
        n_ctx: 1024,      // Smaller context for debugging
        n_threads: 4,     // Conservative thread count
        n_batch: 256,     // Smaller batch size
        n_gpu_layers: gpuLayers,
        use_mlock: false,
        use_mmap: true,
        vocab_only: false
      };
      
      console.log(`[LlamaModel] Init params: ${JSON.stringify(initParams)}`);
      
      this.llamaContext = await initLlama(initParams);
      
      console.log(`[LlamaModel] Llama context initialized successfully with ID: ${this.llamaContext.id}`);
      
      // Store model handle and state
      this.modelHandle = {
        handle: this.llamaContext.id.toString(),
        gpu: this.llamaContext.gpu || false,
        reasonNoGPU: this.llamaContext.reasonNoGPU
      };
      
      console.log(`[LlamaModel] Model handle created: ${JSON.stringify(this.modelHandle)}`);
      
      this.isInitialized = true;
      this.modelLoaded = true;
      this.gpuEnabled = this.llamaContext.gpu || false;
      this.gpuReason = this.llamaContext.reasonNoGPU;
      
      this.setState('ready');
      console.log('[LlamaModel] Initialization complete');
    } catch (error: unknown) {
      console.error(`[LlamaModel] Initialization failed with error: ${error}`);
      if (error instanceof Error) {
        console.error(`[LlamaModel] Error stack: ${error.stack}`);
      }
      throw error;
    }
  }
  
  /**
   * Get the llama.rn version 
   */
  private async getLlamaRNVersion(): Promise<string> {
    try {
      const pkg = require('llama.rn/package.json');
      return pkg.version || 'unknown';
    } catch (error) {
      return 'unavailable';
    }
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

    console.log(`[LlamaModel] Releasing context`);
    
    if (this.llamaContext) {
      await this.llamaContext.release();
      this.llamaContext = null;
    } else {
      console.warn('[LlamaModel] No llamaContext instance to release');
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
      nativeModuleAvailable: !!this.llamaContext
    };
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<ModelInfo> {
    if (!this.llamaContext || !this.llamaContext.model) {
      throw new Error('LlamaContext not properly initialized');
    }
    
    const modelInfo = this.llamaContext.model;
    console.log('[LlamaModel] Model info loaded:', modelInfo);
    
    const fileName = this.modelPath.split('/').pop() || 'unknown_model';
    
    return {
      name: fileName,
      path: this.modelPath,
      size: modelInfo.size || 0,
      architecture: modelInfo.desc || 'unknown',
      contextLength: modelInfo.contextLength || this.contextSize,
      parameters: modelInfo.nParams || 0,
      quantization: 'unknown'
    };
  }

  /**
   * Complete a prompt using the model
   */
  async complete(params: GenerateParams): Promise<GenerateResult> {
    if (!this.isInitialized || !this.llamaContext) {
      throw new Error('Model not initialized');
    }
    
    console.log('[LlamaModel] Starting completion with params:', JSON.stringify(params));
    
    this.setState('generating');
    
    // Call the completion method of LlamaContext
    const nativeResult = await this.llamaContext.completion({
      temperature: params.temperature || 0.7,
      top_p: params.topP || 0.95,
      n_predict: params.maxTokens || 512,
      prompt: params.input,
      stop: params.stopTokens || []
    });
    
    console.log('[LlamaModel] Generation completed');
    
    // Update state after generation
    this.setState('ready');
    
    // Convert native result to GenerateResult format
    const now = Date.now();
    const result: GenerateResult = {
      text: nativeResult.content || '',
      tokens: nativeResult.tokens_predicted || 0,
      finishReason: nativeResult.stopped_eos ? 'stop' : 'length',
      timing: {
        startTime: now - (nativeResult.timings?.predicted_ms || 1000), 
        endTime: now,
        elapsedTime: (nativeResult.timings?.predicted_ms || 1000) / 1000,
        tokensPerSecond: nativeResult.timings?.predicted_per_second || 0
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
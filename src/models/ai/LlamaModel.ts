import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
// Add import for react-native-fs
import * as RNFS from 'react-native-fs';

// Import only what we need from llama.rn
import { initLlama, loadLlamaModelInfo } from 'llama.rn';

// Import the native module interface
import RNLlama from '../../../external/llama.rn/src/NativeRNLlama';

// Import debugging utilities
import { getLlamaRNEnvironmentInfo } from '../../utils/llamaRNDebug';

// Use native crypto instead of crypto-js
import { v4 as uuidv4 } from 'uuid';

/**
 * Helper function to get a LlamaContext from a context ID
 * This is a simplified implementation for direct usage
 */
async function getContext(contextId: string): Promise<any | null> {
  console.warn(`[LlamaModel] getContext(${contextId}): Not fully implemented - needs LlamaContext registry.`);
  // In a complete implementation, we would maintain a registry of active contexts
  // For now, return null to indicate this needs to be implemented
  return null;
}

/**
 * Modified type for FileInfo with size property
 */
type FileInfoWithSize = FileSystem.FileInfo & {
  size: number;
};

// Types for generation progress
interface GenerationProgressEvent {
  token: string;
  progress: number;
}

// Model state types
type LLMModelState = 'uninitialized' | 'loading' | 'ready' | 'generating' | 'error' | 'released';

interface ModelStateEvent {
  state: LLMModelState;
  previous: LLMModelState;
}

// Define simple version of parameters
interface ModelInitParams {
  model: string;
  n_ctx?: number;
  n_batch?: number;
  n_threads?: number;
  use_mlock?: boolean;
  vocab_only?: boolean;
  embedding?: boolean;
  seed?: number;
  no_gpu_devices?: boolean;
}

interface GenerationParams {
  temperature?: number;
  top_k?: number;
  top_p?: number;
  repeat_penalty?: number;
  stop?: string[];
  max_tokens?: number;
}

interface GenerationResult {
  text: string;
  tokens: number;
  completed: boolean;
}

// Types for llama.rn context information
interface LlamaContextInfo {
  id: number;
  gpu?: boolean;
  reasonNoGPU?: string;
  model?: any;
}

/**
 * LlamaModel - A wrapper around llama.rn for local LLM inference
 * 
 * This class provides a singleton interface to interact with a single LlamaContext
 * from the llama.rn package, managing the model lifecycle and providing convenient
 * methods for completion generation.
 */
export class LlamaModel {
  // Singleton instance
  private static instance: LlamaModel | null = null;
  
  // Instance ID for logging/tracking
  private readonly instanceId: string;

  // Model metadata
  public readonly id: string;
  public name: string = 'LlamaModel';
  public created: number;
  public modified: number;
  public size: number = 0;
  public parameters: number = 0;
  public hash: string = '';
  
  // Current model information
  private currentModelPath: string = '';
  private activeContext: LlamaContextInfo | null = null;
  
  // State management
  private modelState: LLMModelState = 'uninitialized';
  private initializingPromise: Promise<boolean> | null = null;
  
  // Track initialization failures to prevent infinite retries
  private failureCounter: Map<string, number> = new Map();
  private readonly MAX_FAILURES = 3;
  
  // Event emitters
  public readonly onTokenGenerated = new OEvent<(event: GenerationProgressEvent) => void>();
  public readonly onStateChanged = new OEvent<(event: ModelStateEvent) => void>();
  public readonly onModelChanged = new OEvent<(modelPath: string) => void>();

  // Default completion parameters
  public defaultCompletionParams: GenerationParams = {
    temperature: 0.7,
    top_p: 0.9,
    top_k: 40,
    repeat_penalty: 1.1,
    stop: [],
    max_tokens: 500
  };

  /**
   * Check if llama.rn is available
   */
  public static isAvailable(): boolean {
    try {
      return typeof initLlama === 'function' && 
             RNLlama !== null && RNLlama !== undefined;
    } catch (error) {
      console.error('[LlamaModel] Error checking llama.rn availability:', error);
      return false;
    }
  }

  /**
   * Instance method to check if llama.rn is available
   * This is an alias for the static isAvailable method to maintain API compatibility with LLMManager
   */
  public isModuleAvailable(): boolean {
    return LlamaModel.isAvailable();
  }

  /**
   * Get active model state - used by LLMManager for diagnostics
   */
  public getActiveState(): string {
    return this.modelState;
  }

  /**
   * Completion options used by LLMManager
   */
  public completionOptions: {
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    stopSequences?: string[];
  } = {
    maxTokens: 500,
    temperature: 0.7,
    topP: 0.9,
    stopSequences: []
  };

  /**
   * Get the llama.rn version
   */
  public static async getVersion(): Promise<string> {
    if (!LlamaModel.isAvailable()) {
      throw new Error('llama.rn module not available');
    }
    try {
      // Return a placeholder version
      return "version not available";
    } catch (error) {
      console.error('[LlamaModel] Error getting llama.rn version:', error);
      throw error;
    }
  }

  /**
   * Get the singleton instance
   */
  public static getInstance(): LlamaModel {
    if (!LlamaModel.instance) {
      LlamaModel.instance = new LlamaModel();
    }
    return LlamaModel.instance;
  }

  /**
   * Private constructor for singleton pattern
   */
  private constructor() {
    this.instanceId = uuidv4().substring(0, 8);
    this.id = `llama-${this.instanceId}`;
    this.created = Date.now();
    this.modified = Date.now();
    this.setState('uninitialized');
    
    console.log(`[LlamaModel:${this.instanceId}] Created new instance`);
  }
  
  /**
   * Update the model state and emit change event
   */
  private setState(newState: LLMModelState): void {
    const previousState = this.modelState;
    if (previousState === newState) return;
    
    this.modelState = newState;
    this.modified = Date.now();
    
    console.log(`[LlamaModel:${this.instanceId}] State changed: ${previousState} -> ${newState}`);
    this.onStateChanged.emit({ state: newState, previous: previousState });
    
    // Reset failure counter when model becomes ready
    if (newState === 'ready') {
      this.failureCounter.delete(this.currentModelPath);
    }
  }
  
  /**
   * Get the current model state
   */
  public getState(): LLMModelState {
    return this.modelState;
  }
  
  /**
   * Check if a model path has had too many failures
   */
  private hasTooManyFailures(modelPath: string): boolean {
    const failures = this.failureCounter.get(modelPath) || 0;
    return failures >= this.MAX_FAILURES;
  }
  
  /**
   * Record a failure for a model path
   */
  private recordFailure(modelPath: string): void {
    const failures = this.failureCounter.get(modelPath) || 0;
    this.failureCounter.set(modelPath, failures + 1);
    console.warn(`[LlamaModel:${this.instanceId}] Failure #${failures + 1} for ${modelPath}`);
  }
  
  /**
   * Load model file metadata
   */
  private async loadModelMetadata(modelPath: string): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] Loading metadata for ${modelPath}`);
    
    try {
      // Try to get file info using RNFS first, then fallback to Expo
      let fileInfo: { exists?: boolean; size?: number; mtime?: number | Date } | null = null;
      
      try {
        const stats = await RNFS.stat(modelPath);
        if (stats && stats.isFile()) {
          fileInfo = {
            exists: true,
            size: stats.size,
            mtime: stats.mtime
          };
        }
      } catch (rnfsError) {
        console.log(`[LlamaModel:${this.instanceId}] RNFS error, trying Expo FileSystem`);
        try {
          const expoInfo = await FileSystem.getInfoAsync(modelPath, { size: true }) as FileInfoWithSize;
          if (expoInfo.exists) {
            fileInfo = {
              exists: true,
              size: expoInfo.size,
              mtime: expoInfo.modificationTime
            };
          }
        } catch (expoError) {
          console.warn(`[LlamaModel:${this.instanceId}] Failed to get file info:`, expoError);
        }
      }
      
      if (fileInfo?.exists && fileInfo.size) {
        this.size = fileInfo.size;
        if (fileInfo.mtime) {
          this.modified = fileInfo.mtime instanceof Date 
            ? fileInfo.mtime.getTime() 
            : fileInfo.mtime;
        }
        console.log(`[LlamaModel:${this.instanceId}] Model file size: ${this.size} bytes`);
      } else {
        throw new Error(`File not found or empty: ${modelPath}`);
      }
      
      // Try to load additional model info
      try {
        const modelInfo = await loadLlamaModelInfo(modelPath);
        this.parameters = (modelInfo as any).nParams || 0;
        console.log(`[LlamaModel:${this.instanceId}] Model parameters: ${this.parameters}`);
      } catch (infoError) {
        console.warn(`[LlamaModel:${this.instanceId}] Could not load model info:`, infoError);
      }
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error loading model metadata:`, error);
      throw error;
    }
  }
  
  /**
   * Initialize or switch to a model
   */
  public async initializeModel(modelPath: string): Promise<boolean> {
    console.log(`[LlamaModel:${this.instanceId}] Initializing model: ${modelPath}`);
    
    // Prevent concurrent initialization
    if (this.initializingPromise) {
      console.log(`[LlamaModel:${this.instanceId}] Another initialization in progress, waiting...`);
      return this.initializingPromise;
    }
    
    // Check if already initialized with this model
    if (this.modelState === 'ready' && this.currentModelPath === modelPath && this.activeContext) {
      console.log(`[LlamaModel:${this.instanceId}] Model already active`);
      return true;
    }
    
    // Check if too many failures for this model
    if (this.hasTooManyFailures(modelPath)) {
      console.error(`[LlamaModel:${this.instanceId}] Too many failures for ${modelPath}, giving up`);
      return false;
    }
    
    const initPromise = this._initializeModel(modelPath);
    this.initializingPromise = initPromise;
    
    try {
      return await initPromise;
    } finally {
      this.initializingPromise = null;
    }
  }
  
  /**
   * Internal implementation of model initialization
   */
  private async _initializeModel(modelPath: string): Promise<boolean> {
    this.setState('loading');
    this.currentModelPath = modelPath;
    
    try {
      // Release any existing context first
      if (this.activeContext) {
        await this.releaseContext();
      }
      
      // Verify llama.rn is available
      if (!LlamaModel.isAvailable()) {
        throw new Error('llama.rn module not available');
      }
      
      // Load model metadata
      await this.loadModelMetadata(modelPath);
      
      // Prepare memory for model loading
      await ensureMemoryAvailable();
      
      // Prepare initialization parameters
      const params: ModelInitParams = {
        model: modelPath,
        n_ctx: 2048,
        n_threads: 4,
        use_mlock: true,
        vocab_only: false,
        no_gpu_devices: true  // Force CPU-only execution to prevent Metal shader issues
      };
      
      console.log(`[LlamaModel:${this.instanceId}] Initialization params:`, JSON.stringify(params));
      
      try {
        // Initialize the model with clear error handling
        console.log(`[LlamaModel:${this.instanceId}] Calling initLlama with path: ${modelPath}`);
        const context = await initLlama(params);
        console.log(`[LlamaModel:${this.instanceId}] initLlama result:`, JSON.stringify(context));
        
        // Verify the context is valid
        if (!context) {
          console.error(`[LlamaModel:${this.instanceId}] initLlama returned null or undefined`);
          throw new Error('Null context returned from initLlama');
        }
        
        if (typeof context !== 'object') {
          console.error(`[LlamaModel:${this.instanceId}] initLlama returned non-object:`, context);
          throw new Error(`Invalid context type returned from initLlama: ${typeof context}`);
        }
        
        console.log(`[LlamaModel:${this.instanceId}] Context properties:`, Object.keys(context));
        
        // Verify we have an ID
        if (typeof (context as any).id === 'undefined') {
          console.error(`[LlamaModel:${this.instanceId}] Context missing required ID property:`, context);
          throw new Error('Context returned from initLlama is missing ID property');
          }
        
        // Simply store the context as-is from the library
        this.activeContext = context as any as LlamaContextInfo;
        
        // Log success
        console.log(`[LlamaModel:${this.instanceId}] Model initialized successfully: ID=${this.activeContext.id}, GPU=${this.activeContext.gpu || false}`);
        
        // Update state and emit event
        this.setState('ready');
        this.onModelChanged.emit(modelPath);
        
        return true;
      } catch (initError) {
        // Specific error logging for initialization errors
        console.error(`[LlamaModel:${this.instanceId}] Model initialization error:`, initError);
        
        if (initError instanceof Error) {
          console.error(`[LlamaModel:${this.instanceId}] Error details:`, {
            message: initError.message,
            name: initError.name,
            stack: initError.stack,
            code: (initError as any).code
          });
        }
        
        throw initError;
      }
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Model initialization failed:`, error);
      this.recordFailure(modelPath);
      this.setState('error');
      return false;
    }
  }
  
  /**
   * Generate a completion from a prompt
   */
  public async complete(prompt: string, options?: Partial<GenerationParams>): Promise<string> {
    // Verify state
    if (this.modelState !== 'ready' || !this.activeContext) {
      throw new Error(`Cannot generate completion: model not ready (state: ${this.modelState})`);
    }
    
    console.log(`[LlamaModel:${this.instanceId}] Generating completion for prompt: "${prompt.substring(0, 50)}..."`);
    
    try {
      this.setState('generating');
      
      // Combine default and custom parameters
      const params: any = {
        prompt,
        ...this.defaultCompletionParams,
        ...options
      };
      
      console.log(`[LlamaModel:${this.instanceId}] Completion parameters:`, JSON.stringify(params));
      
      // Get the context ID directly
      const contextId = this.activeContext.id;
      console.log(`[LlamaModel:${this.instanceId}] Using context with ID: ${contextId}`);
      
      // Verify RNLlama has the completion function
      if (typeof RNLlama.completion !== 'function') {
        throw new Error('completion function not available in RNLlama');
      }
      
      console.log(`[LlamaModel:${this.instanceId}] Calling RNLlama.completion with ID: ${contextId}`);
      
      const result = await RNLlama.completion(contextId, params);
      
      console.log(`[LlamaModel:${this.instanceId}] Completion result type: ${typeof result}`);
      if (result) {
        console.log(`[LlamaModel:${this.instanceId}] Completion result properties:`, Object.keys(result));
        console.log(`[LlamaModel:${this.instanceId}] Completion finished, tokens: ${result.tokens_predicted || 'unknown'}`);
      } else {
        console.warn(`[LlamaModel:${this.instanceId}] Completion returned null or undefined result`);
      }
      
      // Return to ready state
      this.setState('ready');
      
      // Extract text from result with fallbacks
      let text = '';
      if (result) {
        if (typeof result.content === 'string' && result.content) {
          text = result.content;
        } else if (typeof result.text === 'string' && result.text) {
          text = result.text;
        } else {
          console.warn(`[LlamaModel:${this.instanceId}] No content or text in completion result:`, result);
        }
      }
      
      return text || '';
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Completion error:`, error);
      
      if (error instanceof Error) {
        console.error(`[LlamaModel:${this.instanceId}] Completion error details:`, {
          message: error.message,
          name: error.name,
          stack: error.stack,
          code: (error as any).code
        });
      }
      
      // If error seems context-related, set error state
      if (error instanceof Error && 
          (error.message.includes('context') || 
           error.message.includes('model') || 
           error.message.includes('llama'))) {
        this.setState('error');
      } else {
        // For other errors, assume transient and return to ready
        this.setState('ready');
      }
      
      throw error;
    }
  }
  
  /**
   * Release the current context
   */
  public async releaseContext(): Promise<void> {
    if (!this.activeContext) {
      console.log(`[LlamaModel:${this.instanceId}] No active context to release`);
      return;
    }
    
    // Get the contextId directly
    const contextId = this.activeContext.id;
    console.log(`[LlamaModel:${this.instanceId}] Releasing context with ID: ${contextId}`);
    
    // Clear references first to prevent reuse
    this.activeContext = null;
    
    try {
      console.log(`[LlamaModel:${this.instanceId}] Calling RNLlama.releaseContext with ID: ${contextId}`);
      
      // Verify RNLlama has the function
      if (typeof RNLlama.releaseContext !== 'function') {
        throw new Error('releaseContext function not available in RNLlama');
      }
      
      await RNLlama.releaseContext(contextId);
      console.log(`[LlamaModel:${this.instanceId}] Context released successfully`);
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error releasing context:`, error);
      
      if (error instanceof Error) {
        console.error(`[LlamaModel:${this.instanceId}] Release error details:`, {
          message: error.message,
          name: error.name,
          stack: error.stack,
          code: (error as any).code
        });
      }
    }
    
    this.setState('released');
  }
  
  /**
   * Clean up all resources
   */
  public async destroy(): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] Destroying LlamaModel instance`);
    
    // Release current context
    await this.releaseContext();
    
    // Clear state
    this.failureCounter.clear();
    this.currentModelPath = '';
    
    this.setState('uninitialized');
  }
  
  /**
   * Get model and context information
   */
  public getModelInfo(): Record<string, any> {
    return {
      id: this.id,
      instanceId: this.instanceId,
      name: this.name,
      state: this.modelState,
      modelPath: this.currentModelPath,
      contextId: this.activeContext?.id || null,
      fileSize: this.size,
      parameters: this.parameters,
      created: this.created,
      modified: this.modified,
      gpuEnabled: this.activeContext?.gpu || false,
      gpuReason: this.activeContext?.reasonNoGPU || '',
      modelDetails: this.activeContext?.model || null
    };
  }
  
  /**
   * Validate if the context is ready for inference
   */
  public isReady(): boolean {
    return this.modelState === 'ready' && this.activeContext !== null;
  }
}

/**
 * Helper function to ensure sufficient memory is available
 * before initializing a model
 */
async function ensureMemoryAvailable(): Promise<void> {
  try {
    console.log('[LlamaModel] Ensuring memory is available');
    
    // Try to force garbage collection if available
    const gcFunc = (globalThis as any).gc;
    if (typeof gcFunc === 'function') {
      console.log('[LlamaModel] Forcing garbage collection');
      gcFunc();
    }
    
    // Create and release temporary objects to help trigger cleanup
    const tempArr = [];
    for (let i = 0; i < 10; i++) {
      tempArr.push(new Array(1000).fill(0));
    }
    tempArr.length = 0;
    
    // Wait a moment for memory to stabilize
    await new Promise(resolve => setTimeout(resolve, 50));
    
    console.log('[LlamaModel] Memory preparation complete');
  } catch (error) {
    console.warn('[LlamaModel] Error during memory preparation:', error);
    // Continue anyway, this is just an optimization
  }
} 
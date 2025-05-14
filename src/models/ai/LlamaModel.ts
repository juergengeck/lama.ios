import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { Platform, NativeModules } from 'react-native';
import * as FileSystem from 'expo-file-system';
// Add import for react-native-fs
import * as RNFS from 'react-native-fs';

// Import debugging utilities
import { getLlamaRNEnvironmentInfo } from '../../utils/llamaRNDebug';

// Use native crypto instead of crypto-js
import { v4 as uuidv4 } from 'uuid';

// Access module via NativeModules
const RNLlama = NativeModules.RNLlama;

// Check if the native module exists early
if (!RNLlama) {
  const LINKING_ERROR = 
    `The native module 'RNLlama' is missing. This could be due to various reasons:\n` +
    `- Make sure 'llama.rn' is correctly installed and linked.\n` +
    `- If using Fabric (New Architecture), ensure the module supports it and codegen ran.\n` +
    `- Rebuild your app after changes (pod install, npm install).\n` +
    `- Check for build errors during the native build process.`;
  console.error(LINKING_ERROR);
  // Optionally, throw an error to prevent the app from continuing in a broken state
  // throw new Error(LINKING_ERROR);
} else {
  console.log('[LlamaModel] RNLlama Native Module found.');
}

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
      // Check the RNLlama constant derived from NativeModules
      // Also check if the initContext function exists on the module
      return RNLlama && typeof RNLlama.initContext === 'function'; 
    } catch (error) {
      console.error('[LlamaModel] Error checking RNLlama availability via NativeModules:', error);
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
   * Load model file metadata and validate file access
   */
  private async loadModelMetadata(modelPath: string): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] Loading metadata for ${modelPath}`);
    
    try {
      // Try to get file info using RNFS first, then fallback to Expo
      let fileInfo: { exists?: boolean; size?: number; mtime?: number | Date } | null = null;
      
      try {
        console.log(`[LlamaModel:${this.instanceId}] Checking file using RNFS: ${modelPath}`);
        const stats = await RNFS.stat(modelPath);
        if (stats && stats.isFile()) {
          fileInfo = {
            exists: true,
            size: stats.size,
            mtime: stats.mtime
          };
          console.log(`[LlamaModel:${this.instanceId}] RNFS stats: exists=${true}, size=${stats.size}`);
        }
      } catch (rnfsError: any) {
        console.log(`[LlamaModel:${this.instanceId}] RNFS error, trying Expo FileSystem:`, rnfsError);
        try {
          const expoInfo = await FileSystem.getInfoAsync(modelPath, { size: true }) as FileInfoWithSize;
          if (expoInfo.exists) {
            fileInfo = {
              exists: true,
              size: expoInfo.size,
              mtime: expoInfo.modificationTime
            };
            console.log(`[LlamaModel:${this.instanceId}] Expo FileSystem info: exists=${expoInfo.exists}, size=${expoInfo.size}`);
          }
        } catch (expoError: any) {
          console.warn(`[LlamaModel:${this.instanceId}] Failed to get file info:`, expoError);
          throw new Error(`Failed to access model file: ${expoError?.message || 'Unknown error'}`);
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
        
        // Check minimum model size - GGUF models should be at least 1MB
        if (this.size < 1024 * 1024) {
          throw new Error(`Model file too small (${this.size} bytes). Potentially corrupted or incomplete.`);
        }
      } else {
        throw new Error(`File not found or empty: ${modelPath}`);
      }
      
      // Check if the path contains simulator path which might cause issues
      if (Platform.OS === 'ios' && modelPath.includes('CoreSimulator')) {
        console.log(`[LlamaModel:${this.instanceId}] Model is in simulator path - this is expected but might affect performance`);
      }
      
      // Skip modelInfo function call - it's causing a crash
      console.log(`[LlamaModel:${this.instanceId}] Skipping model info loading to avoid crash`);
      
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error loading model metadata:`, error);
      throw error;
    }
  }
  
  /**
   * Initialize or switch to a model
   * @param modelPath Path to the .gguf model file
   * @param optimizationOptions Optional parameters to speed up model initialization
   * @returns Promise resolving to true if initialization succeeded
   */
  public async initializeModel(
    modelPath: string, 
    optimizationOptions?: {
      contextSize?: number,
      batchSize?: number,
      threadCount?: number,
      useGPU?: boolean,
      lowMemoryMode?: boolean,
      modelAlias?: string
    }
  ): Promise<boolean> {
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
    
    // Pass optimization options to the internal implementation
    const initPromise = this._initializeModel(modelPath, optimizationOptions);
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
  private async _initializeModel(
    modelPath: string,
    optimizationOptions?: {
      contextSize?: number,
      batchSize?: number,
      threadCount?: number,
      useGPU?: boolean,
      lowMemoryMode?: boolean,
      modelAlias?: string
    }
  ): Promise<boolean> {
    this.setState('loading');
    this.currentModelPath = modelPath;
    
    try {
      // Release any existing context first
      if (this.activeContext) {
        await this.releaseContext();
      }
      
      // Verify RNLlama is available via the constant
      if (!LlamaModel.isAvailable()) {
        throw new Error('RNLlama native module not available or initContext method missing');
      }
      
      // Log the available methods on RNLlama for debugging
      console.log(`[LlamaModel:${this.instanceId}] Available RNLlama methods: ${Object.keys(RNLlama).filter(key => typeof RNLlama[key] === 'function').join(', ')}`);
      
      // Log Native module info
      console.log(`[LlamaModel:${this.instanceId}] RNLlama API check: initContext=${typeof RNLlama.initContext}, completion=${typeof RNLlama.completion}, releaseContext=${typeof RNLlama.releaseContext}`);
      
      // Load model metadata
      await this.loadModelMetadata(modelPath);
      
      // Prepare memory for model loading
      await ensureMemoryAvailable();
      
      // Check if model file exists in source path
      console.log(`[LlamaModel:${this.instanceId}] Verified model file exists with size: ${this.size} bytes`);
      
      // Generate a unique context ID - using a simple timestamp
      // This is sufficient for our purposes as initialization is serialized
      const contextId = Date.now();
      
      // Apply optimization options if provided, otherwise use defaults
      const params = {
        model: modelPath,
        n_ctx: optimizationOptions?.contextSize || 2048,   // Default or customized context size
        n_batch: optimizationOptions?.batchSize || 512,    // Default or customized batch size
        n_threads: optimizationOptions?.threadCount || 4,  // Default or customized thread count
        use_mlock: true,                                   // Always keep in memory
        no_gpu_devices: !optimizationOptions?.useGPU,      // Use CPU only as default 
        vocab_only: false,                                 // Need full model
      };
      
      // If lowMemoryMode is enabled, reduce context and batch sizes further
      if (optimizationOptions?.lowMemoryMode) {
        params.n_ctx = Math.min(params.n_ctx, 1024);    // Further reduced context size
        params.n_batch = Math.min(params.n_batch, 128); // Further reduced batch size
      }
      
      if (optimizationOptions?.modelAlias) {
        this.name = optimizationOptions.modelAlias;
      }
      
      console.log(`[LlamaModel:${this.instanceId}] Optimized params: ${JSON.stringify(params)}`);
      
      try {
        // Initialize the model via RNLlama.initContext, which takes a contextId first
        console.log(`[LlamaModel:${this.instanceId}] Calling RNLlama.initContext with ID: ${contextId}`);
        
        // Try-catch with more detailed logging
        let context;
        try {
          context = await RNLlama.initContext(contextId, params);
          console.log(`[LlamaModel:${this.instanceId}] initContext succeeded`);
        } catch (specificError: any) {
          console.error(`[LlamaModel:${this.instanceId}] initContext failed with specific error:`, specificError);
          console.error(`[LlamaModel:${this.instanceId}] Error details: ${specificError?.message || 'Unknown error'}, code: ${specificError?.code || 'none'}`);
          
          // Check for simulator-specific issues
          if (Platform.OS === 'ios' && modelPath.includes('CoreSimulator')) {
            console.warn(`[LlamaModel:${this.instanceId}] Model loading in simulator can be problematic. Consider testing on a real device.`);
          }
          
          throw specificError;
        }
        
        console.log(`[LlamaModel:${this.instanceId}] initContext result type: ${typeof context}`);
        if (context) {
          console.log(`[LlamaModel:${this.instanceId}] initContext result:`, context);
        }
        
        // Verify the context is valid
        if (!context) {
          console.error(`[LlamaModel:${this.instanceId}] initContext returned null or undefined`);
          throw new Error('Null context returned from initContext');
        }
        
        if (typeof context !== 'object') {
          console.error(`[LlamaModel:${this.instanceId}] initContext returned non-object:`, context);
          throw new Error(`Invalid context type returned from initContext: ${typeof context}`);
        }
        
        // Create a context info object with the contextId we supplied
        // The native module might return its own ID or other data
        this.activeContext = {
          id: contextId,
          gpu: false, // Don't try to access potentially missing props
          reasonNoGPU: '',
          model: {}
        };
        
        console.log(`[LlamaModel:${this.instanceId}] Model initialized successfully: ID=${contextId}`);
        
        // Update state and emit event
        this.setState('ready');
        this.onModelChanged.emit(modelPath);
        
        return true;
      } catch (initError) {
        console.error(`[LlamaModel:${this.instanceId}] Error during RNLlama.initContext call:`, initError);
        this.recordFailure(modelPath);
        this.setState('error'); 
        throw initError;
      }
    } catch (outerError) {
      console.error(`[LlamaModel:${this.instanceId}] Failed to initialize model ${modelPath}:`, outerError);
      this.recordFailure(modelPath);
      this.setState('error'); 
      return false;
    }
  }
  
  /**
   * Generate a completion from a prompt (optimized for faster response)
   */
  public async complete(prompt: string, options?: Partial<GenerationParams>): Promise<string> {
    // Verify state
    if (this.modelState !== 'ready' || !this.activeContext) {
      throw new Error(`Cannot generate completion: model not ready (state: ${this.modelState})`);
    }
    
    // Trim the prompt to save processing time
    const trimmedPrompt = prompt.length > 4000 ? prompt.slice(-4000) : prompt;
    console.log(`[LlamaModel:${this.instanceId}] Generating completion for prompt (${trimmedPrompt.length} chars): "${trimmedPrompt.substring(0, 50)}..."`);
    
    try {
      this.setState('generating');
      
      // Default parameters optimized for faster generation
      const defaultFastParams = {
        temperature: 0.5,     // Lower temperature for more deterministic/faster responses
        top_k: 20,            // Reduced from 40 for faster sampling
        top_p: 0.8,           // Reduced from 0.9 for faster sampling
        repeat_penalty: 1.0,  // Reduced from 1.1 to minimize calculations
        max_tokens: 250,      // Reduced maximum length for faster responses
        stop: ["User:", "Human:", "<|im_end|>", "\n\n"] // Extra stop tokens for shorter responses
      };
      
      // Combine default fast params with custom parameters
      const params = {
        prompt: trimmedPrompt,
        ...defaultFastParams,
        ...options
      };
      
      console.log(`[LlamaModel:${this.instanceId}] Completion parameters:`, JSON.stringify(params));
      
      // Get the context ID directly
      const contextId = this.activeContext.id;
      console.log(`[LlamaModel:${this.instanceId}] Using context with ID: ${contextId}`);
      
      // Verify RNLlama constant and completion function exist
      if (!RNLlama || typeof RNLlama.completion !== 'function') {
        throw new Error('completion function not available in RNLlama native module');
      }
      
      console.log(`[LlamaModel:${this.instanceId}] Calling RNLlama.completion with ID: ${contextId}`);
      
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise<any>((_, reject) => {
        setTimeout(() => reject(new Error('Completion timed out')), 20000); // 20 second timeout
      });
      
      // Race the completion against the timeout
      const result = await Promise.race([
        RNLlama.completion(contextId, params),
        timeoutPromise
      ]);
      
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
      console.error(`[LlamaModel:${this.instanceId}] Completion failed:`, error);
      this.setState('error'); // Set error state on failure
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
      // Verify RNLlama has the function
      if (typeof RNLlama.releaseContext !== 'function') {
        throw new Error('releaseContext function not available in RNLlama');
      }
      
      console.log(`[LlamaModel:${this.instanceId}] Calling RNLlama.releaseContext with ID: ${contextId}`);
      await RNLlama.releaseContext(contextId);
      console.log(`[LlamaModel:${this.instanceId}] Context released successfully`);
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error releasing context:`, error);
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
 * Helper to ensure sufficient memory (placeholder)
 */
async function ensureMemoryAvailable(): Promise<void> {
  // TODO: Implement actual memory check and cleanup if needed
  console.warn('[LlamaModel] ensureMemoryAvailable() is currently a placeholder.');
  // Comment out potentially problematic line causing linter error
  // const args: any[] = []; 
  // Math.max(...args); // Example line causing error
} 
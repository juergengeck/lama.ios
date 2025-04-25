import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';
// Add import for react-native-fs
import * as RNFS from 'react-native-fs';
// Import our shared LLM types
import {
  LLMInitParams,
  LLMContextInfo,
  LLMGenerationParams,
  LLMGenerationResult,
  LLMModelState,
  LLMPlatformInfo,
  convertToLlamaRNParams,
  convertToLlamaRNGenerationParams
} from '../../types/LLMSettings';
// Import debugging utilities
import {
  checkLlamaRNHealth,
  getLlamaRNEnvironmentInfo,
  tryLoadWithFallbacks
} from '../../utils/llamaRNDebug';
// Import the fallback dynamic loader
import { loadLlamaModule, llamaModule } from './loadLlamaModule';

// Import LlamaRN safely with fallback
let LlamaRN: any;
try {
  LlamaRN = require('llama.rn');
} catch (error) {
  console.error('[LlamaModel] Error importing llama.rn module:', error);
  LlamaRN = null;
}

// Use native crypto instead of crypto-js
import { v4 as uuidv4 } from 'uuid';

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
type ModelState = 'loading' | 'ready' | 'generating' | 'error';

interface ModelStateEvent {
  state: LLMModelState;
  previous: LLMModelState;
}

// Add the LlamaCompletionData interface that's needed
interface LlamaCompletionData {
  text: string;
  tokens: number;
  completed: boolean;
  timings?: {
    predicted_ms: number;
    predicted_n: number;
    predicted_tokens_per_second: number;
  };
}

// Define separate namespace to avoid recursive references
namespace LlamaRNTypes {
  export interface CompletionData {
    text: string;
    tokens: number
    completed: boolean;
    timings?: {
      predicted_ms: number;
      predicted_n: number;
      predicted_tokens_per_second: number;
    };
  }
}

// Completion options - extend LLMGenerationParams
interface CompletionOptions {
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  topK?: number;
  repeatPenalty?: number;
  stopSequences?: string[];
}

// Module state variables
let moduleAvailable = false;
let moduleLoadPromise: Promise<boolean> | null = null;
// Add a module instance ID for tracking
let moduleInstanceId = `llama-module-${uuidv4().substring(0, 8)}`;

// Add a new state type for tracking context state
type ContextState = 'initializing' | 'ready' | 'failed' | 'released';

// Add a more detailed context tracking type
interface TrackedContext {
  contextId: string;
  modelPath: string;
  state: ContextState;
  lastUsed: number;
  gpuEnabled: boolean;
  gpuReason?: string;
}

/**
 * LlamaModel - Singleton interface for local LLM inference using precompiled llama.rn
 * Implements AIModel interface from one.models
 */
export class LlamaModel {
  // Singleton instance
  private static _instance: LlamaModel | null = null;
  
  // Instance tracking ID
  private instanceId: string;

  // Track the module instance being used
  private moduleReference: string;
  
  // Model properties
  public id: string;
  public name: string;
  public created: number;
  public modified: number;
  public size: number = 0;
  public parameters: number = 0;
  public hash: string = '';
  
  // Current active model information
  private currentModelPath: string = '';
  private activeContextId: string | null = null;
  private contextMap = new Map<string, LLMContextInfo>();
  
  private metadata: Record<string, any> = {};
  private state: ModelState = 'loading';
  private isInitialized: boolean = false;
  private contextSize: number = 2048;
  private gpuEnabled: boolean = false;
  private gpuReason?: string;

  // Initialization lock to prevent concurrent init
  private initializingPromise: Promise<boolean> | null = null;

  // Add more explicit context tracking
  private contexts: Map<string, TrackedContext> = new Map();
  
  // Track context failure counts to avoid infinite retry loops
  private contextFailures: Map<string, number> = new Map();
  
  // Maximum number of consecutive failures before giving up
  private MAX_CONTEXT_FAILURES = 3;
  
  // Time window for context failures in milliseconds (5 minutes)
  private FAILURE_WINDOW_MS = 5 * 60 * 1000;

  /**
   * Event emitted during text generation
   */
  public readonly onProgress = new OEvent<(event: GenerationProgressEvent) => void>();

  /**
   * Event emitted when model state changes
   */
  public readonly onStateChange = new OEvent<(event: ModelStateEvent) => void>();
  
  /**
   * Event emitted when active model changes
   */
  public readonly onModelChanged = new OEvent<(modelPath: string) => void>();

  /**
   * Callback type for completion progress updates
   */
  public onCompletionProgress?: (data: LlamaRNTypes.CompletionData) => void;

  /**
   * Options used for completion requests
   */
  public completionOptions: any = {
    temp: 0.7,
    top_p: 0.9,
    top_k: 40,
    repeat_penalty: 1.1,
    n_predict: 500,
    stop: []
  };

  /**
   * Check if llama.rn is available and initialized
   * This is a static version that does not require an instance.
   */
  public static isLlamaAvailable(): boolean {
    return !!LlamaRN && !!LlamaRN.initLlama && !!LlamaRN.LlamaContext;
  }

  /**
   * Get information about the llama.rn module
   * This is a static version that does not require an instance.
   */
  public static getLlamaInfo(): {
    available: boolean;
    methods: string[];
    classes: string[];
  } {
    if (!LlamaRN) {
      return {
        available: false,
        methods: [],
        classes: []
      };
    }
    
    // Get all available methods and classes
    const allKeys = Object.keys(LlamaRN);
    const methods = allKeys.filter(key => typeof LlamaRN[key] === 'function' && key !== 'LlamaContext');
    const classes = allKeys.filter(key => typeof LlamaRN[key] === 'function' && key === 'LlamaContext');
    
    return {
      available: true,
      methods,
      classes
    };
  }

  /**
   * Initialize a llama model with the given parameters
   * This is a static version that does not require an instance.
   * 
   * @param params LLM initialization parameters
   * @returns Promise with context ID and other info
   */
  public static async initializeLlamaModel(params: LLMInitParams): Promise<{
    contextId: number;
    gpu: boolean;
    reasonNoGPU: string;
    success: boolean;
  }> {
    if (!LlamaModel.isLlamaAvailable()) {
      console.error('[LlamaModel] Cannot initialize model: llama.rn not available');
      return { 
        contextId: -1, 
        gpu: false, 
        reasonNoGPU: 'Module not available',
        success: false 
      };
    }
    
    try {
      // Convert our LLM params to llama.rn format
      const llamaParams = {
        model: params.modelPath,
        n_ctx: params.contextSize || 512,
        n_batch: params.batchSize || 64,
        n_threads: params.threads || (Platform.OS === 'ios' ? 1 : 2),
        f16_kv: params.useF16KV || false,
        use_mlock: params.useMlock || true,
        vocab_only: params.vocabOnly || false,
      };
      
      console.log('[LlamaModel] Initializing llama model with params:', llamaParams);
      
      // Call initLlama with the converted params
      const context = await LlamaRN.initLlama(llamaParams);
      
      if (!context || typeof context.id !== 'number') {
        console.error('[LlamaModel] Failed to initialize context:', context);
        return { 
          contextId: -1, 
          gpu: false, 
          reasonNoGPU: 'Invalid context returned',
          success: false 
        };
      }
      
      // Return standard format for our app
      return {
        contextId: context.id,
        gpu: !!context.gpu,
        reasonNoGPU: context.reasonNoGPU || '',
        success: true
      };
    } catch (error) {
      console.error('[LlamaModel] Error initializing llama model:', error);
      return { 
        contextId: -1,
        gpu: false,
        reasonNoGPU: error instanceof Error ? error.message : 'Unknown error',
        success: false
      };
    }
  }

  /**
   * Generate text with the llama model
   * This is a static version that does not require an instance.
   */
  public static async generateText(
    contextId: number, 
    prompt: string,
    params: LLMGenerationParams
  ): Promise<{
    text: string;
    tokens: number;
    completed: boolean;
  }> {
    if (!LlamaModel.isLlamaAvailable() || contextId < 0) {
      console.error('[LlamaModel] Cannot generate text: invalid context or module');
      return { text: '', tokens: 0, completed: false };
    }
    
    try {
      // Convert to llama.rn format
      const llamaParams = {
        temp: params.temperature || 0.8,
        top_k: params.topK || 40,
        top_p: params.topP || 0.9,
        repeat_penalty: params.repeatPenalty || 1.1,
        n_predict: params.maxTokens || 256,
        stop: params.stopSequences || []
      };
      
      // Create a LlamaContext instance from the context ID
      const context = new LlamaRN.LlamaContext({ 
        contextId: contextId, 
        gpu: false, 
        reasonNoGPU: '',
        model: '' 
      });
      
      // Generate completion using the context's completion method
      const result = await context.completion(prompt, llamaParams);
      
      return {
        text: result.text || '',
        tokens: result.tokens || 0,
        completed: result.completed || false
      };
    } catch (error) {
      console.error('[LlamaModel] Error generating text:', error);
      return { text: '', tokens: 0, completed: false };
    }
  }

  /**
   * Release a llama model context
   * This is a static version that does not require an instance.
   */
  public static async releaseContext(contextId: number): Promise<boolean> {
    if (!LlamaModel.isLlamaAvailable() || contextId < 0) {
      console.error('[LlamaModel] Cannot release context: invalid context or module');
      return false;
    }
    
    try {
      // Create a LlamaContext instance from the context ID
      const context = new LlamaRN.LlamaContext({ 
        contextId: contextId, 
        gpu: false, 
        reasonNoGPU: '',
        model: '' 
      });
      
      // Release the context
      await context.release();
      return true;
    } catch (error) {
      console.error('[LlamaModel] Error releasing context:', error);
      return false;
    }
  }

  /**
   * Release all loaded contexts
   * This is a static version that does not require an instance.
   */
  public static async releaseAllContexts(): Promise<boolean> {
    if (!LlamaModel.isLlamaAvailable()) {
      console.error('[LlamaModel] Cannot release contexts: module not available');
      return false;
    }
    
    try {
      if (typeof LlamaRN.releaseAllLlama === 'function') {
        await LlamaRN.releaseAllLlama();
        return true;
      } else {
        console.error('[LlamaModel] releaseAllLlama method not available');
        return false;
      }
    } catch (error) {
      console.error('[LlamaModel] Error releasing all contexts:', error);
      return false;
    }
  }

  /**
   * Private constructor - use getInstance instead
   */
  private constructor() {
    this.instanceId = `llama-instance-${uuidv4().substring(0, 8)}`;
    this.moduleReference = moduleInstanceId;
    
    console.log(`[LlamaModel:${this.instanceId}] Singleton instance created, moduleRef=${this.moduleReference}`);
    
    this.id = uuidv4();
    this.name = 'LlamaModel-Singleton';
    this.created = Date.now();
    this.modified = Date.now();
    
    // Log the state of the LlamaRN module
    console.log(`[LlamaModel:${this.instanceId}] LlamaRN module reference:`, 
      LlamaRN ? 
      `Available [${Object.getOwnPropertyNames(LlamaRN).length} methods]` : 
      "Not available");
  }

  /**
   * Get the singleton instance
   * This is the only way to access the LlamaModel
   */
  public static getInstance(): LlamaModel {
    if (!LlamaModel._instance) {
      LlamaModel._instance = new LlamaModel();
      
      // Start loading the module if not already started
      if (!moduleLoadPromise) {
        moduleLoadPromise = LlamaModel._instance.loadLlamaModule();
        moduleLoadPromise.then(available => {
          moduleAvailable = available;
          console.log(`[LlamaModel:${LlamaModel._instance?.instanceId ?? 'unknown'}] Module availability checked: ${available}, moduleRef=${moduleInstanceId}`);
        }).catch(err => {
          console.error(`[LlamaModel:${LlamaModel._instance?.instanceId ?? 'unknown'}] Error checking module availability:`, err);
          moduleAvailable = false;
          // Clear the promise so future attempts can retry
          moduleLoadPromise = null;
        });
      }
    }
    
    // Add null check for type safety
    const instance = LlamaModel._instance as LlamaModel;
    console.log(`[LlamaModel] getInstance() called, returning instance=${instance.instanceId}, moduleRef=${moduleInstanceId}`);
    return instance;
  }

  /**
   * Check if the module is available
   * This method doesn't attempt to load the module, just returns the current status
   */
  public isModuleAvailable(): boolean {
    console.log(`[LlamaModel:${this.instanceId}] isModuleAvailable() called, returned ${moduleAvailable}, moduleRef=${this.moduleReference}`);
    return LlamaModel.isLlamaAvailable();
  }

  /**
   * Fetch model file information and update metadata
   */
  private async updateModelInfo(modelPath: string): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] updateModelInfo() called for ${modelPath}, moduleRef=${this.moduleReference}`);
    try {
      // First try with RNFS to ensure the file is accessible via that API
      try {
        const rnfsFileInfo = await RNFS.stat(modelPath);
        if (rnfsFileInfo) {
          this.size = rnfsFileInfo.size;
          this.metadata = {
            ...this.metadata,
            fileSize: this.size,
            fileModified: rnfsFileInfo.mtime,
            fileAccessible: true,
            accessMethod: 'RNFS'
          };
          console.log(`[LlamaModel:${this.instanceId}] File info obtained via RNFS: size=${this.size}`);
          return;
        }
      } catch (rnfsError) {
        console.warn(`[LlamaModel:${this.instanceId}] Could not get file info with RNFS:`, rnfsError);
      }

      // Fall back to Expo FileSystem
      const fileInfo = await FileSystem.getInfoAsync(modelPath, { size: true }) as FileInfoWithSize;
      if (fileInfo.exists) {
        this.size = fileInfo.size;
        this.metadata = {
          ...this.metadata,
          fileSize: this.size,
          fileModified: fileInfo.modificationTime || null,
          fileAccessible: true,
          accessMethod: 'Expo'
        };
        console.log(`[LlamaModel:${this.instanceId}] File info obtained via Expo: size=${this.size}`);
      } else {
        this.metadata = {
          ...this.metadata,
          fileAccessible: false
        };
        console.warn(`[LlamaModel:${this.instanceId}] File not found at path: ${modelPath}`);
      }
    } catch (error) {
      console.warn(`[LlamaModel:${this.instanceId}] Error getting model file info:`, error);
      this.metadata = {
        ...this.metadata,
        fileAccessible: false,
        fileAccessError: error
      };
    }
  }

  /**
   * Updates the model state and emits an event
   */
  private setState(newState: ModelState): void {
    const previous = this.state;
    this.state = newState;
    console.log(`[LlamaModel:${this.instanceId}] State changed from ${previous} to ${newState}, moduleRef=${this.moduleReference}`);
    this.onStateChange.emit({ state: newState, previous });
  }

  /**
   * Load and check the Llama module
   * This method is only called once per app session
   */
  private async loadLlamaModule(): Promise<boolean> {
    // If we already have a cached result, return it
    if (moduleLoadPromise && moduleLoadPromise !== this.loadLlamaModule()) {
      console.log(`[LlamaModel:${this.instanceId}] Using existing moduleLoadPromise, moduleRef=${this.moduleReference}`);
      return moduleLoadPromise;
    }
    
    console.log(`[LlamaModel:${this.instanceId}] loadLlamaModule() called, moduleRef=${this.moduleReference}`);
    
    try {
      // Only attempt to load on iOS
      if (Platform.OS === 'ios') {
        console.log(`[LlamaModel:${this.instanceId}] Checking LlamaRN availability, moduleRef=${this.moduleReference}`);
        
        // Check if the precompiled llama.rn package is available
        const llamaRNAny = LlamaRN as any;
        if (llamaRNAny && typeof llamaRNAny.initLlama === 'function') {
          console.log(`[LlamaModel:${this.instanceId}] LlamaRN is available, moduleRef=${this.moduleReference}`);
          
          // Log available methods for diagnostics
          const availableMethods: string[] = [];
          for (const key of Object.keys(llamaRNAny)) {
            if (typeof llamaRNAny[key] === 'function') {
              availableMethods.push(key);
            }
          }
          console.log(`[LlamaModel:${this.instanceId}] Available LlamaRN methods: ${availableMethods.join(', ')}`);
          
          moduleAvailable = true;
          return true;
        } else {
          console.error(`[LlamaModel:${this.instanceId}] LlamaRN module is unavailable or methods missing, moduleRef=${this.moduleReference}`);
          
          // Log more diagnostic information
          if (!llamaRNAny) {
            console.error(`[LlamaModel:${this.instanceId}] LlamaRN import is null or undefined`);
          } else {
            console.error(`[LlamaModel:${this.instanceId}] LlamaRN object keys:`, Object.keys(llamaRNAny).join(', '));
            if (llamaRNAny.initLlama === undefined) {
              console.error(`[LlamaModel:${this.instanceId}] initLlama method is undefined`);
            } else {
              console.error(`[LlamaModel:${this.instanceId}] initLlama is not a function:`, typeof llamaRNAny.initLlama);
            }
          }
          
          moduleAvailable = false;
          return false;
        }
      } else {
        console.error(`[LlamaModel:${this.instanceId}] Llama not supported on this platform: ${Platform.OS}`);
        moduleAvailable = false;
        return false;
      }
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error loading Llama module:`, error);
      moduleAvailable = false;
      return false;
    }
  }

  /**
   * Track a context and its state
   */
  private trackContext(modelPath: string, contextId: string, state: ContextState = 'initializing'): TrackedContext {
    const now = Date.now();
    const context: TrackedContext = {
      contextId,
      modelPath,
      state,
      lastUsed: now,
      gpuEnabled: this.gpuEnabled,
      gpuReason: this.gpuReason,
    };
    
    this.contexts.set(modelPath, context);
    
    // If successful, reset failures
    if (state === 'ready') {
      this.contextFailures.delete(modelPath);
    }
    
    return context;
  }
  
  /**
   * Update context state
   */
  private updateContextState(modelPath: string, state: ContextState): void {
    const context = this.contexts.get(modelPath);
    if (context) {
      context.state = state;
      context.lastUsed = Date.now();
      
      // Update active context ID if this is the current model
      if (modelPath === this.currentModelPath) {
        if (state === 'ready') {
          this.activeContextId = context.contextId;
          this.isInitialized = true;
        } else if (state === 'failed' || state === 'released') {
          this.activeContextId = null;
          this.isInitialized = false;
        }
      }
      
      // If failed, track failure count
      if (state === 'failed') {
        const currentFailures = this.contextFailures.get(modelPath) || 0;
        this.contextFailures.set(modelPath, currentFailures + 1);
      }
    }
  }
  
  /**
   * Check if we can retry a context initialization
   */
  private canRetryContext(modelPath: string): boolean {
    const failures = this.contextFailures.get(modelPath) || 0;
    return failures < this.MAX_CONTEXT_FAILURES;
  }
  
  /**
   * Clear stale context failures to allow retries after time window
   */
  private clearStaleFailures(): void {
    const now = Date.now();
    for (const [modelPath, context] of this.contexts.entries()) {
      if (context.state === 'failed' && now - context.lastUsed > this.FAILURE_WINDOW_MS) {
        this.contextFailures.delete(modelPath);
      }
    }
  }

  /**
   * Initialize or switch to a specific model
   * This is the main method to use when loading a new model or switching between models
   */
  public async initializeModel(modelPath: string): Promise<boolean> {
    console.log(`[LlamaModel:${this.instanceId}] initializeModel() called for path=${modelPath}, moduleRef=${this.moduleReference}`);
    
    try {
      // If same model path, just return existing status
      if (modelPath === this.currentModelPath && this.isInitialized && this.activeContextId !== null) {
        console.log(`[LlamaModel:${this.instanceId}] Model already active: ${modelPath}, instanceId=${this.instanceId}, moduleRef=${this.moduleReference}`);
        return true;
      }
      
      // If we're already initializing, wait for that to complete
      if (this.initializingPromise) {
        console.log(`[LlamaModel:${this.instanceId}] Another initialization in progress, waiting for completion... moduleRef=${this.moduleReference}`);
        
        try {
          // Wait for the existing initialization to complete
          const result = await this.initializingPromise;
          
          // If the initialization was for the same model we wanted, we're done
          if (modelPath === this.currentModelPath && this.isInitialized) {
            console.log(`[LlamaModel:${this.instanceId}] Waited for initialization of ${modelPath} and it completed successfully`);
            return result;
          } else {
            console.log(`[LlamaModel:${this.instanceId}] Waited for initialization, but need to initialize a different model: ${modelPath}`);
            // Fall through to initialize the new model
          }
        } catch (error) {
          console.error(`[LlamaModel:${this.instanceId}] Previous initialization failed:`, error);
          // Fall through to retry the initialization
        }
      }
      
      // Set up initialization promise to prevent concurrent initialization
      const initPromise = this._initializeModelImpl(modelPath);
      this.initializingPromise = initPromise;
      
      try {
        const result = await initPromise;
        console.log(`[LlamaModel:${this.instanceId}] Model initialization for ${modelPath} completed with result: ${result}`);
        return result;
      } catch (error) {
        console.error(`[LlamaModel:${this.instanceId}] Model initialization failed:`, error);
        this.setState('error');
        throw error;
      } finally {
        // Only clear initializingPromise if it's still the current one
        if (this.initializingPromise === initPromise) {
          this.initializingPromise = null;
          console.log(`[LlamaModel:${this.instanceId}] Cleared initialization lock for ${modelPath}`);
        }
      }
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error in initializeModel:`, error);
      this.setState('error');
      return false;
    }
  }

  /**
   * Ensure sufficient memory is available before loading the model
   * This runs garbage collection and waits a moment to allow memory to stabilize
   */
  private async ensureMemoryAvailable(): Promise<void> {
    try {
      console.log(`[LlamaModel:${this.instanceId}] Ensuring memory is available before loading model`);
      
      // Try to force garbage collection if available in the global scope
      // Use type assertion to avoid TypeScript errors
      const gcFunc = (globalThis as any).gc;
      if (typeof gcFunc === 'function') {
        console.log(`[LlamaModel:${this.instanceId}] Forcing garbage collection`);
        gcFunc();
      } else {
        console.log(`[LlamaModel:${this.instanceId}] Manual garbage collection not available`);
      }
      
      // Create temporary objects and release them to help trigger memory cleanup
      const tempArr = [];
      for (let i = 0; i < 10; i++) {
        tempArr.push(new Array(1000).fill(0));
      }
      
      // Clear the array to release memory
      tempArr.length = 0;
      
      // Wait a short time for memory to stabilize
      await new Promise(resolve => setTimeout(resolve, 50));
      
      console.log(`[LlamaModel:${this.instanceId}] Memory preparation complete`);
    } catch (error) {
      console.warn(`[LlamaModel:${this.instanceId}] Error during memory preparation:`, error);
      // Continue anyway, this is just an optimization
    }
  }

  /**
   * Internal implementation of model initialization
   */
  private async _initializeModelImpl(modelPath: string): Promise<boolean> {
    console.log(`[LlamaModel:${this.instanceId}] _initializeModelImpl() called for path=${modelPath}, moduleRef=${this.moduleReference}`);
    
    try {
      this.setState('loading');
      
      // Track this context initialization attempt
      this.trackContext(modelPath, '', 'initializing');
      
      // Always release the current context before initializing a new one
      await this.releaseCurrentContext();
      
      // Clear any stale failure records
      this.clearStaleFailures();
      
      // Check if we've had too many failures for this model
      if (!this.canRetryContext(modelPath)) {
        console.error(`[LlamaModel:${this.instanceId}] Too many consecutive failures for model ${modelPath}, giving up`);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
      
      // Check if module is available - use the cached value instead of loading again
      if (!moduleAvailable) {
        console.error(`[LlamaModel:${this.instanceId}] LlamaRN module is not available, aborting model initialization, moduleRef=${this.moduleReference}`);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
      
      // Ensure memory is available before loading the model
      await this.ensureMemoryAvailable();
      
      // Basic module check before proceeding
      if (!LlamaRN || !LlamaRN.initLlama || !LlamaRN.LlamaContext) {
        console.error(`[LlamaModel:${this.instanceId}] LlamaRN module missing required methods`);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
      
      // Log available methods for diagnostics
      console.log(`[LlamaModel:${this.instanceId}] Available llama.rn methods:`, 
        Object.keys(LlamaRN).filter(key => typeof LlamaRN[key] === 'function'));
      
      // Log Platform details for diagnostics
      const platformDetails: LLMPlatformInfo = {
        os: Platform.OS,
        version: Platform.Version,
        isSimulator: Platform.OS === 'ios' && 
                    typeof Platform.constants?.osVersion === 'string' && 
                    typeof Platform.constants?.systemName === 'string',
        deviceType: Platform.OS === 'ios' ? 
                    (Platform.constants.interfaceIdiom as string) : 
                    'unknown'
      };
      console.log(`[LlamaModel:${this.instanceId}] Platform details:`, platformDetails);
      
      // Update current model path
      this.currentModelPath = modelPath;
      
      // Update model info and metadata
      await this.updateModelInfo(modelPath);
      
      // Check if model file exists using RNFS
      let fileExists = false;
      let fileSize = 0;
      try {
        const fileStats = await RNFS.stat(modelPath);
        fileExists = fileStats.isFile();
        fileSize = fileStats.size;
        console.log(`[LlamaModel:${this.instanceId}] RNFS file check:`, {
          path: modelPath,
          exists: fileExists,
          size: fileSize,
          isFile: fileStats.isFile(),
          mtime: fileStats.mtime
        });
      } catch (rnfsError) {
        console.error(`[LlamaModel:${this.instanceId}] RNFS failed to check file: ${modelPath}`, rnfsError);
        
        // Fall back to Expo FileSystem check
        try {
          const fileInfo = await FileSystem.getInfoAsync(modelPath, { size: true }) as FileInfoWithSize;
          fileExists = fileInfo.exists;
          fileSize = fileInfo.size || 0;
          console.log(`[LlamaModel:${this.instanceId}] Expo file check:`, {
            path: modelPath,
            exists: fileInfo.exists,
            size: fileInfo.size
          });
        } catch (expoError) {
          console.error(`[LlamaModel:${this.instanceId}] Expo also failed to check file: ${modelPath}`, expoError);
        }
      }
      
      if (!fileExists) {
        console.error(`[LlamaModel:${this.instanceId}] Model file not found: ${modelPath}`);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
      
      if (fileSize <= 0) {
        console.error(`[LlamaModel:${this.instanceId}] Model file has invalid size: ${fileSize} bytes`);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
      
      // Use more conservative settings for simulator
      const contextSize = platformDetails.isSimulator ? 512 : this.contextSize;
      const threadCount = platformDetails.isSimulator ? 1 : 2;
      const batchSize = platformDetails.isSimulator ? 64 : 256;
      
      // Create correct format for llama.rn 
      const llamaParams = {
        model: modelPath,
        n_ctx: contextSize,
        n_threads: threadCount,
        n_batch: batchSize,
        f16_kv: false,
        use_mlock: true,
        vocab_only: platformDetails.isSimulator, // Only load vocab when in simulator
      };
      
      console.log(`[LlamaModel:${this.instanceId}] Initializing with params:`, llamaParams);
      console.log(`[LlamaModel:${this.instanceId}] Using ${platformDetails.isSimulator ? 'simulator' : 'device'} optimized settings`);
      
      try {
        // Initialize using initLlama
        console.log(`[LlamaModel:${this.instanceId}] Calling LlamaRN.initLlama`);
        const contextInfo = await LlamaRN.initLlama(llamaParams);
        
        if (!contextInfo) {
          console.error(`[LlamaModel:${this.instanceId}] initLlama returned null or undefined`);
          this.setState('error');
          this.updateContextState(modelPath, 'failed');
          return false;
        }
        
        console.log(`[LlamaModel:${this.instanceId}] initLlama result:`, contextInfo);
        
        // Check if we got a valid context - id is expected for llama.rn 0.5.8+
        if (typeof contextInfo.id !== 'number' && typeof contextInfo.id !== 'string') {
          console.error(`[LlamaModel:${this.instanceId}] initLlama did not return a valid context ID:`, contextInfo);
          this.setState('error');
          this.updateContextState(modelPath, 'failed');
          return false;
        }
        
        // Store the context ID - in llama.rn 0.5.8 this is in the id property
        const contextId = String(contextInfo.id);
        
        // Store the context info with our standard format
        const normalizedContextInfo: LLMContextInfo = {
          contextId: contextId,
          modelPath: modelPath,
          gpuEnabled: !!contextInfo.gpu,
          gpuReason: contextInfo.reasonNoGPU || ''
        };
        
        console.log(`[LlamaModel:${this.instanceId}] Context created successfully:`, JSON.stringify(normalizedContextInfo, null, 2));
        
        // Update context tracking
        this.trackContext(modelPath, contextId, 'ready');
        
        // Store the context info
        this.contextMap.set(modelPath, normalizedContextInfo);
        this.activeContextId = contextId;
        
        // Track GPU status
        this.gpuEnabled = !!contextInfo.gpu;
        this.gpuReason = contextInfo.reasonNoGPU;
        
        // Update model metadata with context info
        this.metadata = {
          ...this.metadata,
          contextSize: contextSize,
          contextId: normalizedContextInfo.contextId,
          modelInfo: normalizedContextInfo,
          gpuEnabled: this.gpuEnabled,
          gpuReason: this.gpuReason,
          modelPath: modelPath,
          instanceId: this.instanceId,
          moduleRef: this.moduleReference
        };
        
        // Mark model as initialized
        this.isInitialized = true;
        this.setState('ready');
        this.onModelChanged.emit(modelPath);
        
        return true;
      } catch (error) {
        console.error(`[LlamaModel:${this.instanceId}] Error during model initialization:`, error);
        this.setState('error');
        this.updateContextState(modelPath, 'failed');
        return false;
      }
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error in _initializeModelImpl:`, error);
      this.setState('error');
      this.updateContextState(modelPath, 'failed');
      return false;
    }
  }

  /**
   * Completes a prompt with the model.
   * 
   * @param prompt The prompt to complete
   * @returns A promise with the completion result
   */
  public async complete(prompt: string): Promise<string> {
    // Don't attempt completion if not initialized or if we don't have an active context ID
    if (!this.isInitialized || !this.activeContextId) {
      console.warn(`[LlamaModel:${this.instanceId}] Not initialized or no active context when trying to complete`);
      throw new Error('Model not initialized or no active context');
    }

    // Remove validation entirely, accept prompt as-is
    console.log(`[LlamaModel:${this.instanceId}] Using prompt without validation`);

    try {
      // Get the context state for this model
      const context = this.contexts.get(this.currentModelPath);
      
      // Check if context is in a valid state
      if (!context || context.state !== 'ready') {
        console.error(`[LlamaModel:${this.instanceId}] Context not in ready state: ${context?.state || 'unknown'}`);
        throw new Error('LLM context is not in ready state');
      }
      
      // Update last used timestamp
      context.lastUsed = Date.now();
      
      console.log(`[LlamaModel:${this.instanceId}] Completing with active context: ${this.activeContextId}`);
      
      // Create a LlamaContext instance from the active context ID
      const llamaContext = new LlamaRN.LlamaContext({
        contextId: this.activeContextId,
        gpu: this.gpuEnabled, 
        reasonNoGPU: this.gpuReason || '',
        model: this.currentModelPath
      });

      // Deep copy the completion options to avoid reference issues
      const completionOptions = { ...this.completionOptions };
      
      // Log the completion options for debugging
      console.log(`[LlamaModel:${this.instanceId}] Completion options:`, JSON.stringify(completionOptions));

      // Get a completion - if the context is invalid, this will throw an error naturally
      console.log(`[LlamaModel:${this.instanceId}] Calling native completion method with prompt`);
      const result = await llamaContext.completion(prompt, (data: LlamaRNTypes.CompletionData) => {
        if (this.onCompletionProgress) {
          this.onCompletionProgress(data);
        }
      }, completionOptions);

      console.log(`[LlamaModel:${this.instanceId}] Completion successful: ${result.substring(0, 50)}${result.length > 50 ? '...' : ''}`);
      return result;
    } catch (error) {
      // Check specifically for context not found errors
      if (error instanceof Error && (
          error.message.includes('Context not found') || 
          error.message.includes('Invalid context')
      )) {
        console.error(`[LlamaModel:${this.instanceId}] Context error: ${error.message}`);
        // Mark the context as failed
        this.updateContextState(this.currentModelPath, 'failed');
        // Reset state since context is lost
        this._resetInitializationState();
        throw new Error('LLM context was lost and needs to be reinitialized');
      }
      
      console.error(`[LlamaModel:${this.instanceId}] Error in complete:`, error);
      throw error;
    }
  }
  
  /**
   * Release all resources and reset the model
   */
  public async destroy(): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] destroy() called, releasing all resources`);
    
    try {
      await this.releaseCurrentContext();
      this.contextMap.clear();
      this.setState('loading');
      this.isInitialized = false;
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error in destroy:`, error);
      this.setState('error');
    }
  }
  
  /**
   * Get the current model state
   */
  public getState(): ModelState {
    return this.state;
  }
  
  /**
   * Get the model metadata
   */
  public getModelInfo(): Record<string, any> {
    console.log(`[LlamaModel:${this.instanceId}] getModelInfo() called, moduleRef=${this.moduleReference}`);
    return {
      modelPath: this.currentModelPath,
      contextId: this.activeContextId,
      isInitialized: this.isInitialized,
      state: this.state,
      gpuEnabled: this.gpuEnabled,
      gpuReason: this.gpuReason,
      metadata: this.metadata,
      instanceId: this.instanceId,
      moduleRef: this.moduleReference
    };
  }

  /**
   * Validates if the current context is valid and ready to use.
   * This is used by LLMManager to check if the model can be used for inference.
   * 
   * @returns {Promise<boolean>} True if the context is valid and ready, false otherwise
   */
  public async validateContext(): Promise<boolean> {
    console.log(`[LlamaModel:${this.instanceId}] validateContext() called, contextId=${this.activeContextId}, state=${this.state}`);
    
    try {
      // Basic initialization check
      if (!this.isInitialized || !this.activeContextId) {
        console.warn(`[LlamaModel:${this.instanceId}] Context not initialized or missing activeContextId`);
        return false;
      }
      
      // Check if the current model path exists in contexts map
      const context = this.contexts.get(this.currentModelPath);
      if (!context) {
        console.warn(`[LlamaModel:${this.instanceId}] No tracked context found for ${this.currentModelPath}`);
        return false;
      }
      
      // Verify the context is in a ready state
      if (context.state !== 'ready') {
        console.warn(`[LlamaModel:${this.instanceId}] Context state is ${context.state}, not ready`);
        return false;
      }
      
      // Check if context ID matches the active one
      if (context.contextId !== this.activeContextId) {
        console.warn(`[LlamaModel:${this.instanceId}] Context ID mismatch: tracked=${context.contextId}, active=${this.activeContextId}`);
        return false;
      }
      
      console.log(`[LlamaModel:${this.instanceId}] Context validated successfully`);
      return true;
    } catch (error) {
      console.error(`[LlamaModel:${this.instanceId}] Error validating context:`, error);
      return false;
    }
  }

  private _resetInitializationState(): void {
    this.isInitialized = false;
    this.activeContextId = null;
    this.setState('loading');
  }

  /**
   * Release the current active context if one exists
   */
  private async releaseCurrentContext(): Promise<void> {
    console.log(`[LlamaModel:${this.instanceId}] releaseCurrentContext() called, currentContext=${this.activeContextId}, moduleRef=${this.moduleReference}`);
    
    if (this.activeContextId !== null) {
      try {
        console.log(`[LlamaModel:${this.instanceId}] Releasing current active context: ${this.activeContextId}`);
        
        // For llama.rn 0.5.8, we can use releaseAllLlama or create a LlamaContext and call release()
        if (typeof LlamaRN.releaseAllLlama === 'function') {
          await LlamaRN.releaseAllLlama();
        } else if (LlamaRN.LlamaContext) {
          // Create a context object with the stored ID
          const context = new LlamaRN.LlamaContext({
            contextId: this.activeContextId,
            gpu: this.gpuEnabled,
            reasonNoGPU: this.gpuReason || '',
            model: this.currentModelPath
          });
          
          // Release this specific context
          await context.release();
        }
        
        // Update context state to released
        if (this.currentModelPath) {
          this.updateContextState(this.currentModelPath, 'released');
        }
        
        this.contextMap.delete(this.currentModelPath);
        console.log(`[LlamaModel:${this.instanceId}] Context ${this.activeContextId} released successfully`);
      } catch (error) {
        console.error(`[LlamaModel:${this.instanceId}] Error releasing context ${this.activeContextId}:`, error);
      } finally {
        this.activeContextId = null;
        this.isInitialized = false;
      }
    }
  }
} 
/**
 * Type definitions for llama-rn native module
 * 
 * This file provides TypeScript declarations for the llama-rn module
 * following the one.core platform implementation pattern.
 */

// 1. Define interfaces in @OneCoreTypes
declare module '@OneCoreTypes' {
  /**
   * Interface for LLM operations
   */
  export interface LlamaRNInterface {
    /** Interface identifier */
    type: 'LlamaRNInterface';
    
    /**
     * Initialize the LLM engine with the provided configuration
     * @param config - Model configuration parameters
     * @returns Promise that resolves to a context object for inference operations
     * @throws Error if initialization fails or parameters are invalid
     */
    initLlama(config: LlamaContextParams): Promise<LlamaContext>;
    
    /**
     * Load model information without initializing a context
     * @param modelPath - Path to the model file
     * @returns Promise that resolves to model information object
     * @throws Error if the model file is invalid or information retrieval fails
     */
    loadLlamaModelInfo(modelPath: string): Promise<LlamaModelInfo>;
    
    /**
     * Toggle native logging
     * @param enabled - Whether to enable logging
     * @returns Promise that resolves when logging setting is applied
     */
    toggleNativeLog(enabled: boolean): Promise<void>;
    
    /**
     * Set the maximum number of contexts allowed simultaneously
     * @param limit - Maximum number of contexts
     * @returns Promise that resolves when the limit is set
     * @throws Error if the limit is not a valid number
     */
    setContextLimit(limit: number): Promise<void>;
    
    /**
     * Release all contexts and free associated resources
     * @returns Promise that resolves when all contexts are released
     * @throws Error if context release fails
     */
    releaseAllContexts(): Promise<void>;
    
    /**
     * Alias for releaseAllContexts for compatibility with llama-rn interface
     * @returns Promise that resolves when all contexts are released
     * @throws Error if context release fails
     */
    releaseAllLlama(): Promise<void>;
  }

  /**
   * Parameters for LLM initialization
   */
  export interface LlamaContextParams {
    /** Path to the model file */
    model: string;
    /** Number of threads to use for inference (default: 4) */
    n_threads?: number;
    /** Context size (token window) (default: 2048) */
    n_ctx?: number;
    /** Batch size for prompt evaluation (default: 512) */
    n_batch?: number;
    /** Number of layers to offload to GPU (default: 0) */
    n_gpu_layers?: number;
    /** Whether the model is bundled as an asset (default: false) */
    is_model_asset?: boolean;
    /** Cache type for key vectors */
    cache_type_k?: string;
    /** Cache type for value vectors */
    cache_type_v?: string;
    /** Pooling type for token embeddings */
    pooling_type?: string;
  }
  
  /**
   * Model information structure
   */
  export interface LlamaModelInfo {
    /** Model architecture identifier */
    architecture: string;
    /** Quantization method used */
    quantization: string;
    /** Number of parameters in the model */
    parameters: number;
    /** Maximum context length supported */
    contextLength: number;
    /** Model filename */
    name?: string;
    /** Full path to the model file */
    path?: string;
    /** Size of the model in bytes */
    size?: number;
    /** Additional model metadata */
    metadata?: Record<string, any>;
  }
  
  /**
   * Context for inference operations
   */
  export interface LlamaContext {
    /** Unique identifier for this context */
    id: number;
    /** Whether GPU acceleration is being used */
    gpu: boolean;
    /** Reason why GPU acceleration is not being used, if applicable */
    reasonNoGPU: string;
    /** Model metadata */
    model: any;
    
    /**
     * Generate text completion with the current context
     * @param params - Parameters for text completion
     * @param callback - Optional callback for streaming token generation
     * @returns Promise resolving to completion result
     */
    completion(params: CompletionParams, callback?: (data: TokenData) => void): Promise<CompletionResult>;
    
    /**
     * Release this context and free associated resources
     * @returns Promise that resolves when the context is released
     */
    release(): Promise<void>;
  }
  
  /**
   * Parameters for text completion
   */
  export interface CompletionParams {
    /** The prompt text to complete */
    prompt: string;
    /** Sampling temperature (higher = more random) (default: 0.8) */
    temperature?: number;
    /** Top-p sampling threshold (default: 0.9) */
    top_p?: number;
    /** Top-k sampling threshold (default: 40) */
    top_k?: number;
    /** Maximum number of tokens to predict (default: 128) */
    n_predict?: number;
    /** Strings that will stop generation when encountered */
    stop?: string[];
    /** Penalty for repeating tokens (default: 1.1) */
    repeat_penalty?: number;
    /** Whether to output verbose information */
    verbose?: boolean;
  }
  
  /**
   * Result of completion operation
   */
  export interface CompletionResult {
    /** The generated text */
    content: string;
    /** Number of tokens predicted */
    tokens_predicted?: number;
    /** Number of tokens evaluated */
    tokens_evaluated?: number;
    /** Reason for stopping generation */
    stop_reason?: number;
    /** Performance timing information */
    timings?: {
      prompt_ms: number;
      predicted_ms: number;
      predicted_n: number;
      predicted_per_second: number;
      prompt_per_second: number;
    };
  }
  
  /**
   * Token data for streaming completions
   */
  export interface TokenData {
    /** The token text */
    token: string;
    /** Token probability information if available */
    completion_probabilities?: Array<any>;
  }
}

// 2. Connect implementation in @OneObjectInterfaces
declare module '@OneObjectInterfaces' {
  import type { 
    LlamaRNInterface, 
    LlamaContextParams, 
    LlamaModelInfo,
    LlamaContext,
    CompletionParams,
    CompletionResult,
    TokenData
  } from '@OneCoreTypes';
  
  // Add to OnePlatform interface
  export interface OnePlatform {
    llamaRNModule: LlamaRNInterface;
  }
}

// 3. Provide external module declaration for direct imports
declare module 'llama-rn' {
  import type {
    LlamaContextParams,
    LlamaContext,
    LlamaModelInfo,
    CompletionParams,
    CompletionResult,
    TokenData
  } from '@OneCoreTypes';
  
  export { 
    LlamaContextParams,
    LlamaContext,
    LlamaModelInfo,
    CompletionParams,
    CompletionResult,
    TokenData
  };
  
  /**
   * Initialize a LLaMA context with the given configuration
   * @param config - Configuration parameters for model initialization
   * @returns Promise resolving to a LlamaContext object
   * @throws Error if initialization fails or parameters are invalid
   */
  export function initLlama(config: LlamaContextParams): Promise<LlamaContext>;
  
  /**
   * Get information about a LLaMA model from its file path
   * @param modelPath - Path to the model file
   * @returns Promise resolving to model information object
   * @throws Error if the model file is invalid or information retrieval fails
   */
  export function loadLlamaModelInfo(modelPath: string): Promise<LlamaModelInfo>;
  
  /**
   * Toggle native module logging
   * @param enabled - Whether to enable native logging
   * @returns Promise that resolves when logging setting is applied
   */
  export function toggleNativeLog(enabled: boolean): Promise<void>;
  
  /**
   * Set the maximum number of contexts allowed simultaneously
   * @param limit - Maximum number of contexts
   * @returns Promise that resolves when the limit is set
   * @throws Error if the limit is not a valid number
   */
  export function setContextLimit(limit: number): Promise<void>;
  
  /**
   * Release all LLaMA contexts and free associated resources
   * @returns Promise that resolves when all contexts are released
   * @throws Error if context release fails
   */
  export function releaseAllLlama(): Promise<void>;

  export interface LlamaRnInterface {
    type: 'LlamaRnInterface';
    
    // Native methods
    initContext(contextId: number, config: object): Promise<object>;
    modelInfo(modelPath: string, skip?: string[]): Promise<object>;
    toggleNativeLog(enabled: boolean): Promise<void>;
    setContextLimit(limit: number): Promise<void>;
    releaseAllContexts(): Promise<void>;
    tokenize(contextId: number, text: string): Promise<{tokens: number[]}>;
    
    // Legacy API aliases
    initLlama(config: object): Promise<object>;
    loadLlamaModelInfo(modelPath: string): Promise<object>;
    releaseAllLlama(): Promise<void>;
  }
  
  export const llamaRnModule: LlamaRnInterface;
} 

/**
 * Type definitions for llama.rn package
 */
declare module 'llama.rn' {
  export interface LoadModelOptions {
    threads?: number;
    contextSize?: number;
    gpuLayers?: number;
    batchSize?: number;
    temperature?: number;
    topP?: number;
    topK?: number;
    repeatPenalty?: number;
    seed?: number;
  }

  export interface GenerateOptions {
    temperature?: number;
    topP?: number;
    topK?: number;
    repeatPenalty?: number;
    maxTokens?: number;
    stopPrompts?: string[];
    seed?: number;
  }

  export interface ModelInfo {
    size: number;
    parameters: number;
    contextSize: number;
    embeddingSize: number;
    vocabSize: number;
  }

  export interface Model {
    id: string;
    path: string;
    contextSize: number;
  }

  export interface ContextParams {
    model: string;
    contextSize?: number;
    threads?: number;
    gpuLayers?: number;
    batchSize?: number;
  }

  export interface LlamaContext {
    completion(prompt: string, options?: any): Promise<string>;
    tokenize(text: string): Promise<number[]>;
    freeMemory(): Promise<void>;
  }

  export interface LlamaRN {
    initLlama(config: ContextParams): Promise<LlamaContext>;
    loadLlamaModelInfo(modelPath: string): Promise<ModelInfo>;
    LlamaContext: typeof LlamaContext;
  }

  // Modern ESM interface (what we're implementing in our wrapper)
  export function getModels(): Promise<ModelInfo[]>;
  export function loadModel(path: string, options?: LoadModelOptions): Promise<Model>;
  export function generate(model: Model, prompt: string, options?: GenerateOptions): Promise<string>;
  export function generateTokens(model: Model, prompt: string, callback: (token: string) => void, options?: GenerateOptions): () => void;
  export function releaseModel(model: Model): Promise<void>;

  // Legacy functions
  export function loadLlamaModelInfo(modelPath: string): Promise<ModelInfo>;
  export function initLlama(config: ContextParams): Promise<LlamaContext>;

  const llama: LlamaRN;
  export default llama;
} 
/**
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 *
 * TypeScript definitions for llama-rn
 *
 * This file provides TypeScript type definitions for the llama-rn module,
 * allowing for proper type checking and intellisense when using the module.
 */

/**
 * Parameters for context initialization
 */
export interface ContextParams {
  /** Path to the model file */
  model: string;
  /** Context size (token window) */
  n_ctx?: number;
  /** Number of threads to use for inference */
  n_threads?: number;
  /** Batch size for prompt evaluation */
  n_batch?: number;
  /** Number of layers to offload to GPU */
  n_gpu_layers?: number;
  /** Whether the model is bundled as an asset */
  is_model_asset?: boolean;
  /** Context KV cache type (0: CPU, 1-3: CUDA/MPS, 4: F16 CPU) */
  cache_type_k?: number;
  /** Value cache type */
  cache_type_v?: number;
  /** Pooling type for embedding mode */
  pooling_type?: number;
}

/**
 * Information about a LLaMA model
 */
export interface ModelInfo {
  /** Model architecture identifier */
  architecture: string;
  /** Quantization method used */
  quantization: string;
  /** Number of parameters in the model */
  parameters: number;
  /** Maximum context length supported */
  contextLength: number;
  /** Name of the model */
  name?: string;
  /** Path to the model file */
  path?: string;
  /** Size of the model in bytes */
  size?: number;
  /** Additional metadata as key-value pairs */
  metadata?: Record<string, any>;
}

/**
 * Parameters for text completion
 */
export interface CompletionParams {
  /** Prompt for the completion */
  prompt: string;
  /** Temperature for sampling */
  temperature?: number;
  /** Top-p sampling */
  top_p?: number;
  /** Top-k sampling */
  top_k?: number;
  /** Maximum number of tokens to predict */
  n_predict?: number;
  /** Stop sequences */
  stop?: string[];
  /** Penalty for repeated tokens */
  repeat_penalty?: number;
  /** Whether to include verbose info */
  verbose?: boolean;
}

/**
 * Result of the completion operation
 */
export interface CompletionResult {
  /** Generated text content */
  content: string;
  /** Number of tokens predicted */
  tokens_predicted: number;
  /** Number of tokens evaluated */
  tokens_evaluated: number;
  /** Reason why generation stopped */
  stop_reason: string;
  /** Performance timings */
  timings: {
    /** Time spent on prompt evaluation */
    prompt_eval_ms: number;
    /** Time spent on generation */
    generation_ms: number;
  };
}

/**
 * Token data for streaming completions
 */
export interface TokenData {
  /** Token content */
  token: string;
  /** Probability distribution for the token */
  completion_probabilities?: Array<{
    /** Token ID */
    id: number;
    /** Token string representation */
    tok: string;
    /** Token logit value */
    logit: number;
    /** Token probability */
    p: number;
  }>;
}

/**
 * Context for inference operations
 */
export interface LlamaContext {
  /** Context ID */
  id?: number;
  /** Whether GPU acceleration is enabled */
  gpu?: boolean;
  /** Reason why GPU acceleration is not available */
  reasonNoGPU?: string;
  /** Model information */
  model?: {
    /** Model architecture */
    architecture?: string;
  };
  /** Generate text completion */
  completion: (params: CompletionParams) => Promise<CompletionResult>;
  /** Release the context and free resources */
  release: () => Promise<void>;
}

/**
 * Module interface for llama-rn
 */
declare const RNLlama: {
  /** Initialize a LLaMA context with the provided configuration */
  initLlama: (config: ContextParams) => Promise<LlamaContext>;
  /** Initialize a LLaMA context with specific ID */
  initContext: (contextId: number, config: ContextParams) => Promise<LlamaContext>;
  /** Get information about a LLaMA model */
  loadLlamaModelInfo: (modelPath: string) => Promise<ModelInfo>;
  /** Get model information with optional skip list */
  modelInfo: (modelPath: string, skip?: string[]) => Promise<ModelInfo>;
  /** Toggle native module logging */
  toggleNativeLog: (enabled: boolean) => Promise<void>;
  /** Set the maximum number of contexts allowed */
  setContextLimit: (limit: number) => Promise<void>;
  /** Release all LLaMA contexts */
  releaseAllLlama: () => Promise<void>;
  /** Release all LLaMA contexts (new API) */
  releaseAllContexts: () => Promise<void>;
  /** Tokenize text into token IDs */
  tokenize: (contextId: number, text: string) => Promise<{tokens: number[]}>;
};

export default RNLlama; 
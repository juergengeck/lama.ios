/**
 * Type definitions for llama.rn npm package
 * 
 * These types match the API provided by the llama.rn package v0.5.8
 */

declare module 'llama.rn' {
  export interface LlamaContextInfo {
    contextId: string;
    model?: string;
    gpu?: boolean;
    reasonNoGPU?: string;
  }

  export interface InitLlamaParams {
    model: string;
    n_ctx?: number;
    n_batch?: number;
    n_threads?: number;
    seed?: number;
    f16_kv?: boolean;
    logits_all?: boolean;
    vocab_only?: boolean;
    use_mlock?: boolean;
    embedding?: boolean;
  }

  export interface PredictParams {
    temperature?: number;
    top_k?: number;
    top_p?: number;
    repeat_penalty?: number;
    stop?: string[];
    max_tokens?: number;
  }

  export interface PredictResult {
    text: string;
    tokens: number;
    completed: boolean;
  }

  export interface TokenData {
    id: number;
    text: string;
    p: number;
  }

  export interface LlamaContext {
    id: string;
    clear: () => Promise<void>;
    prompt: (text: string, params?: PredictParams) => Promise<PredictResult>;
    release: () => Promise<void>;
  }

  /**
   * Initialize the llama model
   */
  export function initLlama(params: InitLlamaParams): Promise<LlamaContextInfo>;

  /**
   * Generate a completion for a prompt
   */
  export function predict(contextId: string, prompt: string, params?: PredictParams): Promise<PredictResult>;

  /**
   * Release a context and free memory
   */
  export function releaseContext(contextId: string): Promise<void>;

  /**
   * Get the llama.rn version
   */
  export function getVersion(): Promise<string>;

  // Default export for compatibility with import LlamaRN from 'llama.rn'
  const LlamaRNModule: {
    initLlama: typeof initLlama;
    predict: typeof predict;
    releaseContext: typeof releaseContext;
    getVersion: typeof getVersion;
  };

  export default LlamaRNModule;
} 
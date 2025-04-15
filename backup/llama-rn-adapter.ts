/**
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

// This is a placeholder module that provides the same interface as llama.rn
// In the lama project, this should be replaced with the actual llama.rn implementation

// Define the LlamaContext interface
export interface LlamaContext {
  id: number;
  gpu: boolean;
  reasonNoGPU: string;
  model?: {
    architecture?: string;
  };
  
  completion(params: CompletionParams, onToken?: (token: TokenData) => void): Promise<CompletionResult>;
  tokenize(text: string): Promise<{tokens: number[]}>;
  release(): Promise<void>;
}

// Define the TokenData interface
export interface TokenData {
  token: string;
  completion_probabilities?: any[];
}

// Define the ContextParams interface
export interface ContextParams {
  model: string;
  n_ctx?: number;
  n_threads?: number;
  n_batch?: number;
  n_gpu_layers?: number;
}

// Define the CompletionParams interface
export interface CompletionParams {
  prompt: string;
  n_predict?: number;
  temperature?: number;
  top_p?: number;
  stop?: string[];
  verbose?: boolean;
}

// Define the CompletionResult interface
export interface CompletionResult {
  content: string;
  tokens_predicted?: number;
  tokens_evaluated?: number;
  stop_reason?: number;
}

// Define the ModelInfo interface
export interface ModelInfo {
  architecture: string;
  quantization: string;
  parameters: number;
  contextLength: number;
}

// Create dummy implementations that will be replaced in the lama project
export function initLlama(config: ContextParams): Promise<LlamaContext> {
  throw new Error('llama.rn not implemented. This should be replaced with the actual implementation in the lama project.');
}

export function loadLlamaModelInfo(modelPath: string): Promise<ModelInfo> {
  throw new Error('llama.rn not implemented. This should be replaced with the actual implementation in the lama project.');
}

// Export the module with the same interface as llama.rn
export default {
  initLlama,
  loadLlamaModelInfo
}; 
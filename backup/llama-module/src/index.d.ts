/**
 * Type definitions for @lama/llama-module
 * 
 * This file re-exports the TypeScript types from one.core's LlamaModule
 */

import type {
  LlamaContext,
  TokenData,
  ContextParams,
  CompletionParams,
  CompletionResult,
  ModelInfo
} from '@refinio/one.core/lib/system/LlamaModule';

export type {
  LlamaContext,
  TokenData,
  ContextParams,
  CompletionParams,
  CompletionResult,
  ModelInfo
};

export function initLlama(config: ContextParams): Promise<LlamaContext>;
export function loadLlamaModelInfo(modelPath: string): Promise<ModelInfo>;

declare const LlamaModule: {
  initLlama: typeof initLlama;
  loadLlamaModelInfo: typeof loadLlamaModelInfo;
};

export default LlamaModule; 
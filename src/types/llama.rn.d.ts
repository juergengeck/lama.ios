// Type definitions for llama.rn
// Project: https://github.com/mybigday/llama.rn
// Definitions by: Refinio

declare module 'llama.rn' {
  export interface ModelConfig {
    modelPath: string;
    contextSize?: number;
    threads?: number;
    batchSize?: number;
    temperature?: number;
    loadMetadata?: boolean;
  }

  export interface ModelMetadata {
    name?: string;
    size?: number;
    device?: string;
    capabilities?: string[];
  }

  export interface MemoryStats {
    memory: number;
    peakMemory: number;
    memoryLimit: number;
  }

  export interface GenerateOptions {
    prompt: string;
    maxTokens?: number;
    temperature?: number;
    topP?: number;
    stopTokens?: string[];
    stream?: boolean;
    onToken?: (token: string) => void;
  }

  export interface GenerateResult {
    text: string;
    timeTaken: number;
  }

  export interface LlamaModel {
    load(): Promise<void>;
    unload(): Promise<void>;
    generate(options: GenerateOptions): Promise<GenerateResult>;
    getMetadata(): Promise<ModelMetadata>;
    getMemoryStats(): Promise<MemoryStats>;
  }

  export function createModel(config: ModelConfig): Promise<LlamaModel>;
} 
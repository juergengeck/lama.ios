declare module 'one.lama.ml' {
  export interface ModelConfig {
    contextSize?: number;
    batchSize?: number;
    useGPU?: boolean;
    memoryConfig?: {
      gpuCacheLimit?: number;
      memoryLimit?: number;
      relaxedMemoryLimit?: boolean;
    }
  }

  export interface GenerationConfig {
    prompt: string;
    maxTokens: number;
    temperature?: number;
    topP?: number;
    stopTokens?: string[];
  }

  export interface MemoryStats {
    gpuMemory: number;
    gpuCache: number;
    peakMemory: number;
    gpuCacheLimit: number;
    memoryLimit: number;
  }

  export interface ModelInfo {
    name?: string;
    path: string;
    size: number;
    backend: 'mlx' | 'coreml';
    device: string;
    capabilities: string[];
    memoryStats?: MemoryStats;
  }

  export interface TokenStream {
    text: string;
    isComplete: boolean;
  }

  export class LamaOneMLModel {
    constructor(modelPath: string, config?: ModelConfig);
    initialize(): Promise<void>;
    generate(params: GenerationConfig): Promise<string>;
    generateStream(params: GenerationConfig): AsyncGenerator<TokenStream>;
    getModelInfo(): Promise<ModelInfo>;
    setConfig(config: ModelConfig): Promise<void>;
    getMemoryStats(): Promise<MemoryStats>;
    cleanup(): Promise<void>;
  }
} 
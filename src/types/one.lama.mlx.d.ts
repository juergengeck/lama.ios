declare module '@refinio/one.lama.mlx' {
  export interface MLXModelConfig {
    modelPath: string;
    maxTokens?: number;
    temperature?: number;
    loadMetadata?: boolean;
  }

  export interface MLXInferenceResult {
    text: string;
    timeTaken: number;
  }

  export interface GGUFMetadata {
    name?: string;
    architecture?: string;
    backend?: string;
    [key: string]: any;
  }
} 
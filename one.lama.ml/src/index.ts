import { NativeModules, Platform } from 'react-native';

const LINKING_ERROR =
  `The package 'lama.one.ml' doesn't seem to be linked. Make sure: \n\n` +
  Platform.select({ ios: "- You have run 'pod install'\n", default: '' }) +
  '- You rebuilt the app after installing the package\n';

const LamaOneML = NativeModules.LamaOneML
  ? NativeModules.LamaOneML
  : new Proxy(
      {},
      {
        get() {
          throw new Error(LINKING_ERROR);
        },
      }
    );

export interface ModelConfig {
  modelPath: string;
  backend?: 'mlx' | 'coreml' | 'metal';
  threads?: number;
  contextSize?: number;
  batchSize?: number;
  useGPU?: boolean;
  memoryConfig?: {
    gpuCache?: number;
    maxRamUsage?: number;
  };
}

export interface GenerationConfig {
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopTokens?: string[];
}

export interface TokenData {
  token: string;
  logProb: number;
}

export interface GenerationResult {
  text: string;
  tokens: TokenData[];
  timings: {
    totalTime: number;
    tokensPerSecond: number;
  };
}

export interface ModelInfo {
  name: string;
  path: string;
  size: number;
  isLoaded: boolean;
  usesCoreML: boolean;
  usesGPU: boolean;
}

export interface GGUFTensorInfo {
  name: string;
  type: number;
  dimensions: number[];
  offset: number;
  size: number;
}

export interface GGUFInfo {
  version: number;
  tensorCount: number;
  metadataCount: number;
  metadata: { [key: string]: string };
  debugInfo: string;
  tensors?: GGUFTensorInfo[];
}

export interface LamaOneMLType {
  initializeModel(config: ModelConfig): Promise<void>;
  generateText(config: GenerationConfig): Promise<GenerationResult>;
  getModelInfo(): Promise<ModelInfo>;
  cleanup(): Promise<void>;
  readGGUFHeader(path: string): Promise<GGUFInfo>;
  getTensorInfos(path: string): Promise<GGUFTensorInfo[]>;
  readTensorData(path: string, name: string): Promise<number[]>;
  readTensorDataFromInfo(path: string, info: GGUFTensorInfo): Promise<number[]>;
  setMemoryConfig(config: ModelConfig['memoryConfig']): Promise<void>;
  getMemoryStats(): Promise<{ gpuMemory: number; gpuCacheLimit: number }>;
}

export default LamaOneML as LamaOneMLType; 
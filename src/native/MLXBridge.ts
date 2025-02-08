import { TurboModuleRegistry, TurboModule, NativeEventEmitter } from 'react-native';

/**
 * Interface for the OneLamaMlx native module that provides MLX-based LLM functionality
 */
interface OneLamaMlxTurboModule extends TurboModule {
  loadModel(config: {
    modelPath: string;
    tokenizer?: string;
    maxTokens?: number;
    temperature?: number;
  }): Promise<boolean>;

  generate(prompt: string): Promise<{
    text: string;
    timeTaken: number;
  }>;

  isModelLoaded(): Promise<boolean>;
  getModelMetadata(): Promise<any>;
  isGGUFFile(path: string): Promise<boolean>;
  getGGUFInfo(path: string): Promise<any>;
  getGGUFDirectory(): Promise<string>;
  cleanup(): Promise<void>;
  getMemoryStats(): Promise<{
    gpuMemory: number;
    gpuCache: number;
    peakMemory: number;
    gpuCacheLimit: number;
    memoryLimit: number;
  }>;

  // Required by NativeEventEmitter
  addListener(eventType: string): void;
  removeListeners(count: number): void;
}

const OneLamaMlx = TurboModuleRegistry.get<OneLamaMlxTurboModule>('OneLamaMlx');
if (!OneLamaMlx) {
  throw new Error('OneLamaMlx module not found');
}

export const OneLamaMlxEvents = new NativeEventEmitter(OneLamaMlx);
export default OneLamaMlx; 
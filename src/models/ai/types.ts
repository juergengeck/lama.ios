/**
 * Event emitted during text generation
 */
export interface GenerationProgressEvent {
  text: string;
  tokens: number;
}

/**
 * Event emitted when model state changes
 */
export type ModelState = 'loading' | 'ready' | 'generating' | 'error';

export interface ModelStateEvent {
  state: ModelState;
  error?: string;
}

/**
 * Event emitted during model loading
 */
export interface ModelLoadEvent {
  /** Loading progress (0-100) */
  progress: number;
  /** Total progress (0-100) */
  total: number;
  /** Optional message */
  message?: string;
}

/**
 * Text generation parameters
 */
export interface GenerateParams {
  prompt: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  topK?: number;
  repetitionPenalty?: number;
  presencePenalty?: number;
  frequencyPenalty?: number;
  stop?: string[];
}

/**
 * Generation result
 */
export interface GenerateResult {
  text: string;
  tokens: number;
  timeTaken: number;
  stopReason: 'length' | 'stop' | 'error';
}

/**
 * Model information
 */
export interface ModelInfo {
  name: string;
  path: string;
  size: number;
  backend?: string;
  memoryStats?: {
    gpuMemory: number;
    ramUsage: number;
  };
}

export interface ProgressInfo {
  receivedBytes: number;
  totalBytes: number;
}

/**
 * AI provider capabilities
 */
export interface AICapability {
  isAvailable: boolean;
  requiresNetwork: boolean;
  maxContextSize: number;
  supportsStreaming: boolean;
}

/**
 * AI provider interface
 */
export interface AIProvider {
  name: string;
  capabilities: AICapability;
  initialize(): Promise<void>;
  generate(params: GenerateParams): Promise<GenerateResult>;
  loadSession(sessionPath: string): Promise<void>;
  saveSession(sessionPath: string): Promise<void>;
  cleanup(): Promise<void>;
}

/**
 * Model status information
 */
export interface ModelStatus {
  state: ModelState;
  isInitialized: boolean;
  modelPath: string;
  mlxEnabled: boolean;
  mlxReason?: string;
}

export interface MLXModelConfig {
  modelPath: string;
  maxTokens: number;
  temperature: number;
  loadMetadata: boolean;
} 
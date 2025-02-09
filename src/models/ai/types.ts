/**
 * Event emitted during text generation
 */
export interface GenerationProgressEvent {
  text: string;
  done: boolean;
}

/**
 * Event emitted when model state changes
 */
export type ModelState = 'loading' | 'ready' | 'error' | 'generating';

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
 * Chat message format
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Tool definition
 */
export interface Tool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: object;
  };
}

/**
 * Tool call result
 */
export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

/**
 * Text generation parameters
 */
export interface GenerateParams {
  prompt?: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopTokens?: string[];
  // Chat support
  messages?: ChatMessage[];
  // Tool calling support
  tools?: Tool[];
  tool_choice?: 'auto' | string;
  // Grammar support
  grammar?: string;
  // Response format
  response_format?: {
    type: 'text' | 'json_object' | 'json_schema';
    schema?: object;
  };
}

/**
 * Generation result
 */
export interface GenerateResult {
  text: string;
  timeTaken: number;
  tool_calls?: ToolCall[];
}

/**
 * Model information
 */
export interface ModelInfo {
  name?: string;
  path: string;
  size: number;
  backend: 'llama';
  device: string;
  capabilities: string[];
  memoryStats?: {
    memory: number;
    peakMemory: number;
    memoryLimit: number;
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
  supportsChat: boolean;
  supportsToolCalling: boolean;
}

/**
 * AI provider interface
 */
export interface AIProvider {
  name: string;
  capabilities: AICapability;
  initialize(): Promise<void>;
  generate(params: GenerateParams): Promise<GenerateResult>;
  cleanup(): Promise<void>;
}

/**
 * Model status information
 */
export interface ModelStatus {
  state: ModelState;
  isInitialized: boolean;
  modelPath: string;
} 
/**
 * Type definitions for @lama/mlx
 */

/**
 * Message format for MLX chat
 */
export interface MLXMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Options for MLX chat requests
 */
export interface MLXChatOptions {
  /** Array of messages in the conversation */
  messages: MLXMessage[];

  /** Model ID to use (defaults to current model) */
  modelId?: string;

  /** Enable streaming mode */
  stream?: boolean;

  /** Callback for streaming chunks (only used if stream=true) */
  onChunk?: (chunk: string) => void;

  /** Callback when streaming completes (only used if stream=true) */
  onComplete?: (response: string) => void;

  /** Callback for errors */
  onError?: (error: Error) => void;

  /** Temperature for generation (0.0 to 1.0, default: 0.7) */
  temperature?: number;

  /** Maximum tokens to generate (default: 1000) */
  maxTokens?: number;
}

/**
 * Model information
 */
export interface MLXModelInfo {
  /** Unique model identifier */
  id: string;

  /** Display name */
  name: string;

  /** Provider (always 'mlx' for this module) */
  provider: string;

  /** Whether model is currently loaded */
  isLoaded?: boolean;

  /** Model size in bytes */
  size?: number;

  /** Model description */
  description?: string;

  /** Recommended minimum device (e.g., "iPhone 12") */
  minDevice?: string;
}

/**
 * Streaming event types
 */
export type MLXStreamEvent =
  | { type: 'chunk'; chunk: string; partial: string }
  | { type: 'complete'; response: string }
  | { type: 'error'; error: string };

/**
 * Model loading progress event
 */
export interface MLXLoadingProgress {
  /** Model being loaded */
  modelId: string;

  /** Progress (0.0 to 1.0) */
  progress: number;

  /** Human-readable status message */
  status: string;

  /** Bytes downloaded */
  bytesDownloaded?: number;

  /** Total bytes to download */
  totalBytes?: number;
}

/**
 * Generation parameters
 */
export interface MLXGenerationParams {
  /** Temperature (0.0 to 1.0, default: 0.7) */
  temperature?: number;

  /** Top-p sampling (0.0 to 1.0) */
  topP?: number;

  /** Maximum tokens to generate */
  maxTokens?: number;

  /** Stop sequences */
  stopSequences?: string[];

  /** Repetition penalty */
  repetitionPenalty?: number;
}

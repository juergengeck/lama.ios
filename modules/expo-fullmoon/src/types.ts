/**
 * Type declarations for ExpoFullmoon
 */

// Re-export one.core types
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';

export type { SHA256Hash, BLOB };

// Ensure this is treated as a module
export {};

/**
 * Event emitted during text generation
 */
export interface GenerationProgressEvent {
  /** Number of tokens generated so far */
  generatedTokens: number;
  /** Generated text so far */
  partialText: string;
  /** Time elapsed in seconds */
  elapsedTime: number;
  /** Estimated tokens per second */
  tokensPerSecond: number;
}

/**
 * Event emitted when model state changes
 */
export interface ModelStateEvent {
  /** Current model state */
  state: 'loading' | 'ready' | 'generating' | 'error';
  /** Error message if state is 'error' */
  error?: string;
}

/**
 * Event emitted during model loading
 */
export interface ModelLoadEvent {
  /** Loading progress (0-100) */
  progress: number;
  /** Current operation description */
  operation: string;
} 
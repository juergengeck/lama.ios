/**
 * Default values for model configuration
 */
export const DEFAULT_CONFIG = {
  /** Default number of threads for CPU inference */
  threads: 4,
  /** Default batch size for processing */
  batchSize: 512,
  /** Default number of GPU layers (0 for CPU-only) */
  nGpuLayers: 0
} as const;

/**
 * Limits for generation parameters
 */
export const GENERATION_LIMITS = {
  /** Maximum context length in tokens */
  maxContextLength: 2048,
  /** Maximum number of tokens to generate */
  maxGenerationTokens: 1024,
  /** Maximum temperature value */
  maxTemperature: 2.0,
  /** Maximum top-p value */
  maxTopP: 1.0
} as const;

/**
 * Event names for native module
 */
export const EVENTS = {
  /** Progress update during generation */
  progress: 'ExpoFullmoon.progress',
  /** Model state change */
  stateChange: 'ExpoFullmoon.stateChange',
  /** Model loading progress */
  loadProgress: 'ExpoFullmoon.loadProgress'
} as const; 
/**
 * LLMBackend - Unified interface for different LLM backends
 *
 * This abstraction allows the app to use different LLM providers:
 * - llama.rn (cross-platform, local models)
 * - MLX (Apple Silicon, iOS only)
 * - External APIs (Claude, OpenAI)
 *
 * Follows the interface expected by lama.core handlers (AIHandler, TopicAnalysisHandler)
 */

export interface LLMBackendConfig {
  /** Backend type */
  type: 'llamarn' | 'mlx' | 'claude' | 'openai';

  /** Optional model ID to load */
  modelId?: string;

  /** Optional API key for external backends */
  apiKey?: string;

  /** Additional backend-specific config */
  [key: string]: any;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMModel {
  /** Unique model identifier */
  id: string;

  /** Display name */
  name: string;

  /** Provider/backend identifier */
  provider: string;

  /** Whether model is currently loaded in memory */
  isLoaded?: boolean;

  /** Whether this is the default model */
  isDefault?: boolean;

  /** Model size in bytes */
  size?: number;

  /** Model description */
  description?: string;
}

export interface ChatOptions {
  /** Messages in the conversation */
  messages: ChatMessage[];

  /** Model to use (defaults to current default) */
  modelId?: string;

  /** Enable streaming mode */
  stream?: boolean;

  /** Temperature (0.0 to 1.0) */
  temperature?: number;

  /** Maximum tokens to generate */
  maxTokens?: number;

  /** Callback for streaming chunks */
  onStream?: (chunk: string) => void;
}

export interface ChatResponse {
  /** Generated response text */
  response: string;

  /** Optional analysis data (for lama.core) */
  analysis?: any;

  /** Model ID that generated this */
  modelId?: string;

  /** Number of tokens used */
  tokensUsed?: number;
}

/**
 * LLMBackend interface
 *
 * All backends must implement this interface to be compatible with:
 * - lama.core handlers (AIHandler, TopicAnalysisHandler)
 * - AppModel backend registry
 * - UI components
 */
export interface LLMBackend {
  // ===== Lifecycle =====

  /**
   * Initialize the backend
   * May load default model, connect to services, etc.
   */
  init(): Promise<void>;

  /**
   * Whether backend is initialized and ready
   */
  isInitialized: boolean;

  /**
   * Cleanup resources, unload models
   */
  cleanup(): Promise<void>;

  // ===== Model Management =====

  /**
   * Get list of available models
   */
  getAvailableModels(): LLMModel[];

  /**
   * Get a specific model by ID
   */
  getModel(modelId: string): LLMModel | undefined;

  /**
   * Get all models (alias for getAvailableModels)
   */
  getModels?(): LLMModel[];

  /**
   * Load a specific model into memory
   */
  loadModel?(modelId: string, onProgress?: (progress: number) => void): Promise<void>;

  /**
   * Set the default model
   */
  setDefaultModel(modelId: string): Promise<void>;

  /**
   * Get current default model ID
   */
  defaultModelId?: string;

  // ===== Generation =====

  /**
   * Generate response from messages (non-streaming)
   *
   * @param messages - Conversation messages
   * @param modelId - Optional model override
   * @returns Response text
   */
  chat(messages: ChatMessage[], modelId?: string): Promise<string>;

  /**
   * Generate response with analysis support (used by lama.core handlers)
   *
   * Supports streaming via options.onStream callback
   *
   * @param messages - Conversation messages
   * @param modelId - Optional model override
   * @param options - Streaming callback and other options
   * @returns Response with optional analysis data
   */
  chatWithAnalysis(
    messages: ChatMessage[],
    modelId?: string,
    options?: { onStream?: (chunk: string) => void }
  ): Promise<ChatResponse>;

  // ===== API Key Management (for external backends) =====

  /**
   * Set API key for the backend
   */
  setApiKey?(provider: string, apiKey: string): Promise<void>;

  /**
   * Test API key validity
   */
  testClaudeApiKey?(apiKey: string): Promise<boolean>;
  testOpenAIApiKey?(apiKey: string): Promise<boolean>;

  /**
   * Discover available models from API
   */
  discoverClaudeModels?(apiKey: string): Promise<void>;

  // ===== Debugging =====

  /**
   * Get debug information about backend state
   */
  debugToolsState?(): any;
}

/**
 * Backend factory function type
 */
export type LLMBackendFactory = (config?: LLMBackendConfig) => LLMBackend;

/**
 * Backend metadata
 */
export interface LLMBackendMetadata {
  id: string;
  name: string;
  description: string;
  platforms: ('ios' | 'android' | 'web')[];
  requiresApiKey: boolean;
  supportsStreaming: boolean;
  supportsLocalModels: boolean;
}

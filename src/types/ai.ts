import type { Recipe, BLOB } from '@refinio/one.core/lib/recipes.js';
import type { Topic, ChatMessage as Message } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';

/**
 * Base interface for AI capabilities
 */
export interface AICapability {
  name: string;
  description: string;
  provider: string;
  isAvailable: boolean;
  requiresNetwork: boolean;
}

/**
 * Base interface for AI context
 */
export interface AIContext {
  windowSize: number;
  relevantMessages: string[];  // Message IDs
  metadata: Record<string, unknown>;
}

/**
 * Extended message type for AI interactions
 */
export interface AIMessage extends Message {
  provider: string;
  capabilities: string[];  // Used capability IDs
  context?: string;  // Context ID if applicable
  processingMetadata?: {
    startTime: number;
    endTime?: number;
    tokens?: number;
    error?: string;
  };
}

/**
 * Configuration options for AI providers
 */
export interface LocalAISettings {
  /** Model blob hash in one.core storage */
  modelBlobHash?: string;
  /** Model name for display */
  modelName?: string;
  /** Model architecture (e.g. 'llama', 'mistral') */
  architecture?: string;
  /** Number of threads for CPU inference */
  threads: number;
  /** Batch size for processing */
  batchSize: number;
  /** Temperature for sampling */
  temperature: number;
  /** Number of GPU layers to offload */
  nGpuLayers?: number;
  /** Last generated summary */
  lastSummary?: {
    text: string;
    timestamp: number;
  };
}

export interface CloudAISettings {
  endpoint: string;
  maxTokens: number;
  temperature: number;
  apiKey: string;
}

export interface AIProviderConfig {
  $type$: 'AIProviderConfig'
  id: string
  name: string
  enabled: boolean
  settings: LocalAISettings | CloudAISettings
  lastUpdated: number
  rule: []
}

/**
 * Summary generation settings
 */
export interface AISummaryConfig {
  enabled: boolean;
  maxTokens: number;
  temperature: number;
  topP: number;
  frequencyPenalty: number;
  presencePenalty: number;
}

/**
 * Core AI Assistant Topic
 */
export interface AIAssistantTopic extends Topic {
  type: 'ai-assistant';
  capabilities: string[];  // Available capability IDs
  routing: {
    localFirst: boolean;
    preferredProvider?: string;
  };
  summary: {
    config: AISummaryConfig;
    lastSummary?: {
      text: string;
      messageRange: [string, string];  // [startMessageId, endMessageId]
      timestamp: number;
      provider: string;
    };
  };
  aiProviders: AIProviderConfig[];
}

/**
 * Local AI Topic using Fullmoon
 */
export interface LocalAITopic extends Topic {
  type: 'local-ai';
  model: {
    name: string;
    version: string;
    path: string;
  };
  inference: {
    threads: number;
    batchSize: number;
    temperature: number;
  };
  capabilities: string[];
}

/**
 * Cloud AI Topic using Anthropic
 */
export interface CloudAITopic extends Topic {
  type: 'cloud-ai';
  model: {
    name: string;
    version: string;
  };
  api: {
    endpoint: string;
    maxTokens: number;
    temperature: number;
  };
  capabilities: string[];
  usage: {
    tokensUsed: number;
    lastSync: number;
  };
}

/**
 * Represents the result from an AI operation
 */
export interface AiResult {
  /**
   * The text response from the AI
   */
  text?: string;

  /**
   * Any files generated or analyzed by the AI
   */
  files?: { uri: string, type: string, name: string }[];

  /**
   * The type of AI operation performed
   */
  type?: 'text' | 'image' | 'file';
}

/**
 * Represents a Large Language Model (LLM) that can be loaded and used for inference
 */
export interface LLMDefinition {
  /** Unique identifier for the model */
  id: string;
  /** Display name of the model */
  name: string;
  /** Size of the model in bytes */
  size: number;
  /** Number of parameters in the model */
  parameters: number;
  /** Model architecture type (e.g., 'llama', 'mistral') */
  architecture: string;
  /** Model version */
  version: string;
  /** Whether the model is currently loaded */
  isLoaded: boolean;
  /** Model capabilities */
  capabilities: string[];
  /** Model metadata */
  metadata: Record<string, unknown>;
}

/**
 * Manages loading, unloading, and lifecycle of Large Language Models (LLMs)
 */
export interface LLMManager {
  /** List all available language models */
  listModels: () => LLMDefinition[];
  /** Load a language model by ID */
  loadModel: (id: string) => BLOB | undefined;
  /** Delete a language model by ID */
  deleteModel: (id: string) => void;
  /** Import a language model from a file */
  importFromFile: (file: BLOB) => Promise<LLMDefinition>;
  /** Import a language model from a URL */
  importFromUrl: (url: string) => Promise<LLMDefinition>;
}

// Recipe type declarations for ONE system
declare module '@refinio/one.core' {
  interface RecipeTypes {
    'ai-capability': AICapability;
    'ai-context': AIContext;
    'ai-message': AIMessage;
    'ai-assistant-topic': AIAssistantTopic;
    'local-ai-topic': LocalAITopic;
    'cloud-ai-topic': CloudAITopic;
    'AIProviderConfig': AIProviderConfig;
  }
} 
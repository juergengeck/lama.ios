import type { Recipe, BLOB, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { Topic, ChatMessage as Message } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { AIModelMetadata } from '../models/ai/AIModelManager';
import type { Recipe as BaseModel } from '@refinio/one.core/lib/recipes.js';

/**
 * Core interaction type that unifies messages, meetings, and journal entries
 */
export interface Interaction extends Recipe {
  $type$: 'Recipe';
  type: 'Interaction';
  id: string;
  name: OneObjectTypeNames;
  participants: {
    id: string;
    role: 'human' | 'ai' | 'system';
    capabilities?: string[];
  }[];
  content: {
    text?: string;
    attachments?: Array<{
      type: string;
      url: string;
      metadata?: Record<string, unknown>;
    }>;
  };
  metadata: {
    topic?: string;
    timestamp: number;
    type: 'message' | 'meeting' | 'note' | 'task';
    status?: 'scheduled' | 'completed' | 'cancelled';
    ai?: {
      model: string;
      capabilities: string[];
      processingMetadata?: {
        startTime: number;
        endTime?: number;
        tokens?: number;
        error?: string;
      };
    };
  };
  context?: {
    previousInteractions?: string[];
    thread?: string;
    aiContext?: {
      relevantMessages: string[];
      metadata: Record<string, unknown>;
    };
  };
  rule: [];
}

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
  /** Path to model file in filesystem */
  modelPath?: string;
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

/**
 * Model display names for AI assistants
 */
export const AI_MODEL_NAMES: Record<string, string> = {
  'gpt-3.5-turbo': 'Claude',
  'gpt-4': 'Claude Pro',
  'llama2': 'DeepSeek',
  'mistral': 'Mistral',
  'local': 'Local Assistant'
} as const;

/**
 * AI Participant type that extends Recipe
 */
export interface AIParticipant extends Recipe {
  $type$: 'Recipe';
  type: 'AIParticipant';
  id: string;
  name: OneObjectTypeNames;
  modelId: string;
  capabilities: string[];
  displayName: string;
  avatar?: string;
  context?: {
    specialization?: string;
    memory?: string[];
    lastInteraction?: number;
  };
  rule: [];
}

/**
 * AI Provider configuration
 */
export interface AIProviderConfig extends Recipe {
  $type$: 'Recipe';
  type: 'AIProviderConfig';
  id: string;
  name: OneObjectTypeNames;
  model: string;
  capabilities: string[];
  enabled: boolean;
  settings: LocalAISettings | CloudAISettings;
  lastUpdated: number;
  rule: [];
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
  listModels(): Promise<AIModelMetadata[]>;
  deleteModel(filename: string): Promise<void>;
  getModelPath(filename: string): Promise<string>;
  storeModel(modelBuffer: ArrayBuffer): Promise<string>;
}

/**
 * AI Model type
 */
export interface AIModel extends Recipe {
  $type$: 'Recipe';
  type: 'AIModel';
  id: string;
  name: OneObjectTypeNames;
  description: string;
  isLocal: boolean;
  capabilities: string[];
  rule: [];
}

// Recipe type declarations for ONE system
declare module '@refinio/one.core' {
  interface RecipeTypes {
    'Interaction': Interaction;
    'AIParticipant': AIParticipant;
    'AIProviderConfig': AIProviderConfig;
    'AIModel': AIModel;
  }
}

declare module '@refinio/one.core/lib/recipes.js' {
  interface OneObjectTypeNames {
    'Local AI': 'Local AI';
    'Cloud AI': 'Cloud AI';
    'DeepSeek': 'DeepSeek';
    'AIProviderConfig': 'AIProviderConfig';
  }
} 
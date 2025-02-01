import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessage as Message } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { Profile } from '../types/models.js';
import type { AIMetadata } from '../@OneObjectInterfaces';

export type { AIMetadata };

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
export interface BaseAISettings {
  temperature: number;
  contactId?: SHA256IdHash<Someone>;
  topicId?: string;
}

export interface LocalAISettings extends BaseAISettings {
  modelPath?: string;
  modelName?: string;
  architecture?: string;
  threads: number;
  batchSize: number;
  nGpuLayers?: number;
  lastSummary?: {
    text: string;
    timestamp: number;
  };
}

export interface CloudAISettings extends BaseAISettings {
  endpoint: string;
  maxTokens: number;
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
 * AI Provider configuration
 */
export interface BaseAIProviderConfig extends Recipe {
  $type$: 'Recipe';
  type: 'AIProviderConfig';
  name: OneObjectTypeNames;
  model: string;
  capabilities: string[];
  enabled: boolean;
  lastUpdated: number;
  rule: [];
}

export interface LocalAIProviderConfig extends BaseAIProviderConfig {
  id: 'local';
  settings: LocalAISettings;
}

export interface CloudAIProviderConfig extends BaseAIProviderConfig {
  id: 'cloud';
  settings: CloudAISettings;
}

export type AIProviderConfig = LocalAIProviderConfig | CloudAIProviderConfig;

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
 * Base model configuration shared by all AI models
 */
export interface BaseModelConfig {
  name: string;
  version: string;
  architecture?: string;
  parameters?: number;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Configuration for local AI models
 */
export interface LocalModelConfig {
  modelPath: string;
  threads: number;
  batchSize: number;
  nGpuLayers?: number;
}

/**
 * Configuration for cloud AI models
 */
export interface CloudModelConfig {
  endpoint: string;
  apiKey: string;
}

/**
 * AI Assistant Topic
 */
export interface AIAssistantTopic extends Topic {
  type: 'ai-assistant';
  capabilities: string[];
  summary: {
    config: AISummaryConfig;
    lastSummary?: {
      text: string;
      messageRange: [string, string];
      timestamp: number;
      provider: string;
    };
  };
  metadata: AIMetadata;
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
  listModels(): Promise<AIMetadata[]>;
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

/**
 * Type guard to check if a profile is an AI profile
 */
export async function isAIProfile(profile: Profile): Promise<boolean> {
  try {
    // Create the minimal AIMetadata ID object for hash calculation
    const metadata = {
      $type$: 'AIMetadata' as const,
      someoneId: profile.owner as unknown as SHA256IdHash<Someone>,
      personId: profile.personId
    };
    
    // Calculate the ID hash and cast to correct type
    const idHash = await calculateIdHashOfObj(metadata) as SHA256IdHash<AIMetadata>;
    
    // Try to get the latest version
    const result = await getCurrentVersion<AIMetadata>(idHash);
    return result !== undefined;
  } catch {
    return false;
  }
}

/**
 * Type guard to check if a Someone has an associated AI metadata
 */
export async function isAIContact(someone: Someone): Promise<boolean> {
  // This will be implemented to check for existence of AI metadata
  // Rather than checking profile metadata
  return false; // TODO: Implement
} 
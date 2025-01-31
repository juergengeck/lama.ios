import type { Recipe, BLOB, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { Topic, ChatMessage as Message } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { AIModelMetadata } from '../models/ai/AIModelManager';
import type { Recipe as BaseModel } from '@refinio/one.core/lib/recipes.js';
import type { Profile } from '../types/models.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { AIMetadata as AIMetadataType } from '../recipes/AIMetadataRecipe';

/**
 * AI Metadata that describes an AI assistant's capabilities and state
 * Links to the AI's identity via someoneId/personId
 */
export interface AIMetadata {
  $type$: 'Recipe';
  name: 'AIMetadata';
  type: 'AIMetadata';
  someoneId: SHA256IdHash<Someone>;
  personId: SHA256IdHash<Person>;
  modelType: string;
  capabilities: string[];
  lastInitialized: number;
  localModel?: {
    path?: string;
    loaded: boolean;
  };
  displayName?: string;
  status?: 'online' | 'offline';
  lastSeen?: number;
  modelInfo?: {
    name: string;
    version: string;
    architecture?: string;
    parameters?: number;
  };
  rule: [
    {
      itemprop: 'someoneId';
      itemtype: { type: 'referenceToId'; allowedTypes: Set<'Someone'> };
    },
    {
      itemprop: 'personId';
      itemtype: { type: 'referenceToId'; allowedTypes: Set<'Person'> };
    },
    {
      itemprop: 'modelType';
      itemtype: { type: 'string' };
    },
    {
      itemprop: 'capabilities';
      itemtype: { type: 'array'; item: { type: 'string' } };
    },
    {
      itemprop: 'lastInitialized';
      itemtype: { type: 'number' };
    },
    {
      itemprop: 'localModel';
      itemtype: { type: 'object'; rules: [
        { itemprop: 'path'; itemtype: { type: 'string' }; optional: true },
        { itemprop: 'loaded'; itemtype: { type: 'boolean' } }
      ]};
      optional: true;
    },
    {
      itemprop: 'displayName';
      itemtype: { type: 'string' };
      optional: true;
    },
    {
      itemprop: 'status';
      itemtype: { type: 'string' };
      optional: true;
    },
    {
      itemprop: 'lastSeen';
      itemtype: { type: 'number' };
      optional: true;
    },
    {
      itemprop: 'modelInfo';
      itemtype: { type: 'object'; rules: [
        { itemprop: 'name'; itemtype: { type: 'string' } },
        { itemprop: 'version'; itemtype: { type: 'string' } },
        { itemprop: 'architecture'; itemtype: { type: 'string' }; optional: true },
        { itemprop: 'parameters'; itemtype: { type: 'number' }; optional: true }
      ]};
      optional: true;
    }
  ];
}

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
  /** Contact ID for the AI */
  contactId?: SHA256IdHash<Someone>;
  /** Topic ID for chatting with the AI */
  topicId?: string;
}

export interface CloudAISettings {
  endpoint: string;
  maxTokens: number;
  temperature: number;
  apiKey: string;
  /** Contact ID for the AI */
  contactId?: SHA256IdHash<Someone>;
  /** Topic ID for chatting with the AI */
  topicId?: string;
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
  settings: (LocalAISettings | CloudAISettings) & {
    contactId?: SHA256IdHash<Someone>;
    topicId?: string;
  };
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

/**
 * Type guard to check if a profile is an AI profile
 * @param profile The profile to check
 * @returns True if there is associated AI metadata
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
        const idHash = await calculateIdHashOfObj(metadata) as SHA256IdHash<AIMetadataType>;
        
        // Try to get the latest version
        const result = await getCurrentVersion(idHash);
        return result !== undefined;
    } catch {
        return false;
    }
}

/**
 * Type guard to check if a Someone has an associated AI metadata
 * @param someone The someone to check
 * @returns True if there is AI metadata for this someone
 */
export async function isAIContact(someone: Someone): Promise<boolean> {
  // This will be implemented to check for existence of AI metadata
  // Rather than checking profile metadata
  return false; // TODO: Implement
}

// Recipe type declarations for ONE system
declare module '@refinio/one.core/lib/recipes.js' {
  interface RecipeTypes {
    'AIMetadata': AIMetadata;
  }

  interface OneUnversionedObjectInterfaces {
    'AIMetadata': AIMetadata;
  }
} 
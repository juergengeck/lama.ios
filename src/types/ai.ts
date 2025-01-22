import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import type { Topic, ChatMessage as Message } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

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
export interface AIProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  settings: Record<string, unknown>;
  lastUpdated: number;
}

/**
 * Summary generation settings
 */
export interface AISummaryConfig {
  enabled: boolean;
  interval: number;  // How often to generate summaries (in messages)
  maxLength: number;
  style: 'concise' | 'detailed' | 'bullet-points';
}

/**
 * Core AI Assistant Topic
 */
export interface AIAssistantTopic extends Topic {
  type: 'ai-assistant';
  capabilities: string[];  // Available capability IDs
  defaultContext?: string;  // Default context ID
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
  providerConfigs: Record<string, AIProviderConfig>;  // Keyed by provider ID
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

// Recipe type declarations for ONE system
declare module '@refinio/one.core' {
  interface RecipeTypes {
    'ai-capability': AICapability;
    'ai-context': AIContext;
    'ai-message': AIMessage;
    'ai-assistant-topic': AIAssistantTopic;
    'local-ai-topic': LocalAITopic;
    'cloud-ai-topic': CloudAITopic;
    'ai-provider-config': AIProviderConfig;
  }
} 
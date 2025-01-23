import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

/**
 * Model type extending ONE's Recipe system
 */
export interface Model extends Recipe {
  id: string;
  name: OneObjectTypeNames;
  description: string;
  isLocal: boolean;
}

/**
 * Chat message in ONE's object model
 */
export interface ChatMessage {
  id: string;
  content: string;
  timestamp: number;
  sender: string;
  status?: 'sending' | 'sent' | 'error';
}

/**
 * Chat session in ONE's object model
 */
export interface ChatSession {
  id: string;
  model: Model;
  messages: ChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Default LLM models available in the system
 */
export const DEFAULT_MODELS: Model[] = [
  {
    id: 'gpt-3.5-turbo',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Fast and efficient',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'gpt-4',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Most capable',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'local',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Runs on device',
    isLocal: true,
    $type$: 'Recipe',
    rule: [],
  },
];

export interface ChatState {
  messages: ChatMessage[];
  topic?: Topic;
  isProcessing: boolean;
  error: Error | null;
}

export interface ChatContextType {
  state: ChatState;
  sendMessage: (content: string) => Promise<void>;
  clearMessages: () => void;
  setTopic: (topic: Topic) => void;
} 
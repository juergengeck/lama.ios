import type { Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import type { MessageStatus } from '@src/components/chat/MessageBubble';

/**
 * Model type extending ONE's Recipe system
 */
export interface Model extends Recipe {
  id: string;
  name: OneObjectTypeNames;
  description: string;
  isLocal: boolean;
  $type$: 'Recipe';
  rule: RecipeRule[];
}

/**
 * Chat message in ONE's object model
 */
export interface ChatMessage {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  status?: MessageStatus;
  isMarkdown?: boolean;
  parentId?: string;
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
    id: 'llama-2-7b',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Local Llama 2 model optimized for Apple Silicon',
    isLocal: true,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'claude-instant',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Fast and efficient model from Anthropic',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
]; 
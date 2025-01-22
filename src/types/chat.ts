/**
 * Chat type definitions
 */

import { ReactElement } from 'react';
import type { Recipe, RecipeRule, StringValue, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';

/**
 * Interface for a chat model
 */
export interface Model extends Omit<Recipe, 'name'> {
  id: string;
  name: string;
  description?: string;
  isLocal: boolean;
  $type$: 'Recipe';
  rule: RecipeRule[];
}

/**
 * Default available models
 */
export const DEFAULT_MODELS: Model[] = [
  {
    id: 'gpt-4',
    name: 'GPT-4',
    description: 'Most capable model, best at creative and analytical tasks',
    isLocal: false,
    $type$: 'Recipe',
    rule: [
      {
        itemprop: 'default',
        itemtype: {
          type: 'string'
        } as StringValue
      }
    ]
  },
  {
    id: 'gpt-3.5-turbo',
    name: 'GPT-3.5',
    description: 'Fast and efficient for most tasks',
    isLocal: false,
    $type$: 'Recipe',
    rule: [
      {
        itemprop: 'default',
        itemtype: {
          type: 'string'
        } as StringValue
      }
    ]
  },
  {
    id: 'local',
    name: 'Local LLM',
    description: 'Runs entirely on your device',
    isLocal: true,
    $type$: 'Recipe',
    rule: [
      {
        itemprop: 'default',
        itemtype: {
          type: 'string'
        } as StringValue
      }
    ]
  }
];

/**
 * Interface for attachment view factory entries.
 * Each entry defines how to render a specific type of attachment.
 */
export interface AttachmentViewFactoryEntry {
  /** The type of attachment this factory handles */
  type: string;
  
  /** Function to create a view for the attachment */
  createView: (attachment: any) => ReactElement | null;
}

/**
 * Interface for AI processing results
 */
export interface AiResult {
  files: string[];
  text?: string;
}

/**
 * Array of default attachment view factory entries
 */
export const defaultAttachmentViewFactoryEntries: AttachmentViewFactoryEntry[] = []; 
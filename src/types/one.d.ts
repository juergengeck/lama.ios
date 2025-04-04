/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';

/**
 * AI Assistant metadata
 * This is a versioned object type that tracks AI capabilities and state
 */
export interface AIMetadata {
  $type$: 'AIMetadata';
  id: string;
  name: string;
  modelType: string;
  version: string;
  capabilities: string[];
  isLocal: boolean;
  status: 'online' | 'offline';
  lastInitialized: number;
  lastUsed: number;
  usageCount: number;
  someoneId?: SHA256IdHash<Someone>;
  // Optional technical details
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
}

/**
 * AI Capability definition
 */
export interface AICapability {
  $type$: 'AICapability';
  name: string;
  description: string;
  isEnabled: boolean;
  requiresNetwork: boolean;
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
  interface RecipeTypes {
    'AIMetadata': AIMetadata;
    'AICapability': AICapability;
    'LLMSettings': import('../types/ai').LLMSettings;
  }
}

declare module '@OneObjectInterfaces' {
  interface OneUnversionedObjectInterfaces {
    AIMetadata: AIMetadata;
    AICapability: AICapability;
  }

  interface OneIdObjectInterfaces {
    AIMetadata: {
      $type$: 'AIMetadata';
      filename: string;
    };
    LLMSettings: {
      $type$: 'LLMSettings';
      name: string;
      llm: string;
    };
  }

  interface OneVersionedObjectInterfaces {
    AIMetadata: AIMetadata;
    LLMSettings: import('../types/ai').LLMSettings;
  }
}

declare module '@refinio/one.core' {
  // Type declarations for one.core/lib
}

declare module '@refinio/one.models' {
  // Type declarations for one.models/lib
  interface Questionnaire {
    url?: string;
    name?: string;
    title?: string;
  }
} 
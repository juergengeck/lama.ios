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
  }

  interface OneObjectTypeNames {
    'AIMetadata': 'AIMetadata';
    'AICapability': 'AICapability';
  }
}

declare module '@OneObjectInterfaces' {
  interface OneUnversionedObjectInterfaces {
    AIMetadata: AIMetadata;
    AICapability: AICapability;
  }

  interface OneIdObjectInterfaces {
    AIMetadata: AIMetadata;
  }

  interface OneVersionedObjectInterfaces {
    AIMetadata: AIMetadata;
  }
}

declare module '@refinio/one.core' {
  export * from '@refinio/one.core/lib';
}

declare module '@refinio/one.models' {
  export * from '@refinio/one.models/lib';
  export interface Questionnaire {
    url?: string;
    name?: string;
    title?: string;
  }
} 
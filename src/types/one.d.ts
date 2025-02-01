/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

import type { Recipe } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';

/**
 * AI Model Metadata
 */
export interface AIMetadata {
  $type$: 'AIMetadata';
  name: string;
  filename: string;
  modelType: 'local' | 'cloud';
  deleted: boolean;
  createdAt: string;
  size: number;
  capabilities: string[];
  lastInitialized: number;
  lastUsed: string;
  usageCount: number;
  personId: SHA256IdHash<Person>;
  someoneId: SHA256IdHash<Someone>;
  
  // Local model configuration
  localModel?: {
    path: string;
    loaded: boolean;
  };
  
  // Model information
  modelInfo?: {
    name: string;
    parameters?: number;
    architecture?: string;
    contextLength?: number;
    threads?: number;
    quantization?: string;
  };
  
  // Optional fields
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  threads?: number;
  quantization?: string;
}

/**
 * AI Capability Definition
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
    AIMetadata: {
      $type$: 'AIMetadata';
      name: string;  // ID property for AI models
    };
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

// Register with one.core's storage system
declare module '@OneCoreTypes' {
  interface OneVersionedObjectInterfaces {
    AIMetadata: AIMetadata;
  }
} 
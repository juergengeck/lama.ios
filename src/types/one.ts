/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

import type { Recipe, Person } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { ModelBackend } from './llm';
import type { 
    LLMProviderConfig,
    LLMProcessingStatus,
    LLMResponse,
    LocalLLMConfig 
} from '../recipes/llm-types.js';
import type { LLM } from '../recipes/llm.js';

// Define AI types
export interface AIMetadata {
    $type$: 'AIMetadata';
    name: string;
    capabilities: string[];
    isEnabled: boolean;
}

export interface AICapability {
    $type$: 'AICapability';
    name: string;
    description: string;
    isEnabled: boolean;
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface UnversionedRecipeTypes {
        'LLMProcessingStatus': LLMProcessingStatus;
        'LLMResponse': LLMResponse;
        'LocalLLMConfig': LocalLLMConfig;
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

// Export types for convenience
export type { 
    LLMProviderConfig, 
    LLMProcessingStatus, 
    LLMResponse, 
    LocalLLMConfig,
    LLM 
}; 
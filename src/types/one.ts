/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

import type { Recipe, Person } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { LLM } from './llm.js';
import type { 
    LLMProviderConfig,
    LLMProcessingStatus,
    LLMResponse,
    LocalLLMConfig 
} from '../recipes/LLMRecipes.js';

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        // Versioned objects
        'LLM': LLM;
        'LLMProviderConfig': LLMProviderConfig;
    }

    interface UnversionedRecipeTypes {
        // Unversioned objects (transient state/responses)
        'LLMProcessingStatus': LLMProcessingStatus;
        'LLMResponse': LLMResponse;
        'LocalLLMConfig': LocalLLMConfig;
    }
}

// Export types for convenience
export type { LLM, LLMProviderConfig, LLMProcessingStatus, LLMResponse, LocalLLMConfig }; 
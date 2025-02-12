import type { Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes.js'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type { ModelBackend } from '../types/llm'

/**
 * LLM type definition matching the recipe
 * This is the single source of truth for the LLM type
 * The name field is used for ID calculation (isId: true)
 */
export interface LLM {
    $type$: 'LLM';
    $version$: number;
    name: string;  // isId: true in recipe - used for ID calculation
    filename: string;
    modelType: 'local' | 'cloud' | 'anthropic' | 'huggingface';
    deleted: boolean;
    createdAt: string;
    size: number;
    capabilities: string[];
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    personId: SHA256IdHash<Person>;
    someoneId?: SHA256IdHash<Someone>;
    architecture: string;
    parameters: number;
    contextLength: number;
    threads: number;
    quantization?: string;
    backend?: ModelBackend;
    localModel?: {
        path: string;
        loaded: boolean;
        backend?: ModelBackend;
    };
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'LLM': LLM;
    }

    interface OneVersionedObjectTypeNames {
        'LLM': true;
    }

    interface OneVersionedObjectInterfaces {
        'LLM': LLM;
    }
}

declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        LLM: LLM;
    }

    interface OneIdObjectInterfaces {
        LLM: Pick<LLM, 'name'>;  // Only name is used for ID calculation
    }
}

/**
 * Recipe for Large Language Models (LLMs)
 * Handles model metadata and filesystem references
 * This is a versioned object type
 */
export const LLMRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLM' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLM$/ }
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'filename',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'modelType',
            itemtype: { type: 'string', regexp: /^(local|cloud|anthropic|huggingface)$/ }
        },
        {
            itemprop: 'deleted',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'createdAt',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'size',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { type: 'array', item: { type: 'string' } }
        },
        {
            itemprop: 'lastInitialized',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'lastUsed',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'usageCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'someoneId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Someone']) },
            optional: true
        },
        {
            itemprop: 'architecture',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'parameters',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'contextLength',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'quantization',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'backend',
            itemtype: { type: 'string', regexp: /^(mlx|coreml|llama)$/ },
            optional: true
        },
        {
            itemprop: 'localModel',
            itemtype: { 
                type: 'object',
                rules: [
                    {
                        itemprop: 'path',
                        itemtype: { type: 'string' }
                    },
                    {
                        itemprop: 'loaded',
                        itemtype: { type: 'boolean' }
                    },
                    {
                        itemprop: 'backend',
                        itemtype: { type: 'string', regexp: /^(mlx|coreml|llama)$/ },
                        optional: true
                    }
                ]
            },
            optional: true
        }
    ]
};

// Export recipes as array to match one.models pattern
export default [LLMRecipe]; 
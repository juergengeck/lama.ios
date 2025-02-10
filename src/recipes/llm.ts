import type { Recipe, RecipeRule } from '@refinio/one.core/lib/recipes.js'
import type { LLM } from '../types/llm'

/**
 * Recipe for Large Language Models (LLMs)
 * Handles model metadata and filesystem references
 * This is a versioned object type
 */
export const LLMRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLM',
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
            itemprop: '$id$',
            itemtype: { type: 'string' }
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
            itemtype: { type: 'string', regexp: /^(local|cloud)$/ }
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
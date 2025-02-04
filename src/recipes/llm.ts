import type { Recipe, RecipeRule } from '@refinio/one.core/lib/recipes.js'
import type { LLM } from '../types/llm'

/**
 * Recipe for Large Language Models (LLMs)
 * Handles model metadata and filesystem references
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
            itemprop: 'name',
            itemtype: { type: 'string' },
            isId: true  // Name is used as ID for the model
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
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) },
            optional: true
        },
        {
            itemprop: 'someoneId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Someone']) },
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
                    }
                ]
            },
            optional: true
        },
        {
            itemprop: 'architecture',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'parameters',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'contextLength',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'quantization',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'downloadUrl',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

// Export recipes as array to match one.models pattern
export default [LLMRecipe]; 
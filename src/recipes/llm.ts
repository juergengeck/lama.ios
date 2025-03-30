import type { Recipe, RecipeRule } from '@refinio/one.core/lib/recipes.js'
import type { LLM } from '../@OneObjectInterfaces'

/**
 * Recipe for Large Language Models (LLMs)
 * Handles model metadata and filesystem references
 * 
 * NOTE: This recipe uses the LLM interface from src/@OneObjectInterfaces.d.ts,
 * which is the canonical definition for LLM objects in the application.
 * 
 * IMPORTANT: The modelPath property must be included in this recipe as a non-optional
 * property to ensure proper model storage. When a LLM object is stored in a channel,
 * all properties must be defined in this recipe, otherwise ONE will reject the object
 * with an "Unknown properties" error.
 * 
 * This follows the pattern described in one.core README.md where each property
 * in the interface must have a corresponding entry in the recipe's rule array.
 * 
 * The recipe rules define the validation and serialization behavior for LLM objects,
 * ensuring they can be properly stored in and retrieved from the ONE data system.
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
            itemprop: 'active',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'deleted',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'creator',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'created',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'modified',
            itemtype: { type: 'number' }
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
            itemtype: {
                type: 'array',
                item: {
                    type: 'string'
                }
            }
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
        // Person reference
        {
            itemprop: 'personId',
            itemtype: { type: 'string' },
            optional: true
        },
        // Model parameters
        {
            itemprop: 'temperature',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'maxTokens',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'contextSize',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'batchSize',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'mirostat',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'topK',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'topP',
            itemtype: { type: 'number' },
            optional: true
        },
        // Model metadata
        {
            itemprop: 'architecture',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'contextLength',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'quantization',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'checksum',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'provider',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'modelLoaded',
            itemtype: { type: 'boolean' },
            optional: true
        },
        {
            itemprop: 'modelPath',
            itemtype: { type: 'string' }
        },
        {
            itemprop: '$versionHash$',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

// Export recipes as array to match one.models pattern
export default [LLMRecipe]; 
import type { Recipe } from '@refinio/one.core/lib/recipes'
import type { AIMetadata, AICapability } from '../types/one'

/**
 * Recipe for AI Metadata
 * Handles model metadata and filesystem references
 */
export const AIMetadataRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'AIMetadata',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^AIMetadata$/ }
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
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) }
        },
        {
            itemprop: 'someoneId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Someone']) }
        },
        {
            itemprop: 'localModel',
            itemtype: { 
                type: 'map',
                key: { type: 'string' },
                value: { type: 'string' }
            },
            optional: true
        },
        {
            itemprop: 'modelInfo',
            itemtype: { 
                type: 'object',
                rules: [
                    {
                        itemprop: 'name',
                        itemtype: { type: 'string' }
                    },
                    {
                        itemprop: 'parameters',
                        itemtype: { type: 'number' },
                        optional: true
                    },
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
                        itemprop: 'threads',
                        itemtype: { type: 'number' },
                        optional: true
                    },
                    {
                        itemprop: 'quantization',
                        itemtype: { type: 'string' },
                        optional: true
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
        }
    ]
};

/**
 * Recipe for AI Capability
 */
export const AICapabilityRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'AICapability',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^AICapability$/ }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'description',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'isEnabled',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'requiresNetwork',
            itemtype: { type: 'boolean' }
        }
    ]
};

// Export recipes as array to match one.models pattern
export default [AIMetadataRecipe, AICapabilityRecipe];
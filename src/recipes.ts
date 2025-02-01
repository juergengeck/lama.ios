import type { Recipe, RecipeRule } from '@refinio/one.core/lib/recipes';

export const AIMetadataRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'AIMetadata',
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'filename',
            itemtype: { type: 'string' }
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
            itemprop: 'name',
            itemtype: { type: 'string' },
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
            itemprop: 'modelType',
            itemtype: { type: 'string' }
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
            itemprop: 'displayName',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'status',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'lastSeen',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'localModel',
            itemtype: {
                type: 'object',
                rules: [
                    {
                        itemprop: 'path',
                        itemtype: { type: 'string' },
                        optional: true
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
            itemprop: 'modelInfo',
            itemtype: {
                type: 'object',
                rules: [
                    {
                        itemprop: 'name',
                        itemtype: { type: 'string' }
                    },
                    {
                        itemprop: 'version',
                        itemtype: { type: 'string' }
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
                    }
                ]
            },
            optional: true
        }
    ]
}; 
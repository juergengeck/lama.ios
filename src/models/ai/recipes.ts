import type { Recipe, VersionNode, BLOB, OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { AIModelMetadata } from './AIModelManager';

/**
 * Recipe for versioned AI model metadata object
 * The weight hash serves as the immutable identifier between versions
 * Other parameters (context size, threads, etc) can vary between versions
 */
export const AIModelMetadataRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'AIModelMetadata',
    rule: [
        {
            itemprop: 'filename',
            itemtype: { type: 'string' },
            isId: true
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
        }
    ]
};

/**
 * Reverse maps for model types
 * Maps type names to the set of properties that should have reverse maps
 */
export const AIModelMetadataReverseMap: [OneObjectTypeNames, Set<string>] = [
    'AIModelMetadata' as OneObjectTypeNames,
    new Set(['filename'])
];

// Export recipes as array to match one.models pattern
export const recipes = [AIModelMetadataRecipe];
export default recipes; 

import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * AI Metadata Recipe
 * Describes an AI assistant's capabilities and state
 * This is a versioned object to track changes in AI capabilities and state over time
 */
export const AIMetadataRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'AIMetadata' as OneObjectTypeNames,
    rule: [
        {
            itemprop: 'someoneId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Someone']) },
            isId: true
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) },
            isId: true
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
            itemprop: 'localModel',
            itemtype: { type: 'object', rules: [
                { itemprop: 'path', itemtype: { type: 'string' }, optional: true },
                { itemprop: 'loaded', itemtype: { type: 'boolean' } }
            ]},
            optional: true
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
            itemprop: 'modelInfo',
            itemtype: { type: 'object', rules: [
                { itemprop: 'name', itemtype: { type: 'string' } },
                { itemprop: 'version', itemtype: { type: 'string' } },
                { itemprop: 'architecture', itemtype: { type: 'string' }, optional: true },
                { itemprop: 'parameters', itemtype: { type: 'number' }, optional: true }
            ]},
            optional: true
        }
    ]
};

/**
 * Interface for AI Metadata
 * This is a versioned object to track changes in AI capabilities and state over time
 */
export interface AIMetadata {
    $type$: 'AIMetadata';
    someoneId: SHA256IdHash<Someone>;
    personId: SHA256IdHash<Person>;
    modelType: string;
    capabilities: string[];
    lastInitialized: number;
    localModel?: {
        path?: string;
        loaded: boolean;
    };
    displayName?: string;
    status?: 'online' | 'offline';
    lastSeen?: number;
    modelInfo?: {
        name: string;
        version: string;
        architecture?: string;
        parameters?: number;
    };
}

// Add to ONE's recipe system
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        'AIMetadata': AIMetadata;
    }

    interface OneIdObjectInterfaces {
        'AIMetadata': Pick<AIMetadata, '$type$' | 'someoneId' | 'personId'>;
    }
}

// Export recipes as array to match one.models pattern
export const recipes = [AIMetadataRecipe];
export default recipes; 
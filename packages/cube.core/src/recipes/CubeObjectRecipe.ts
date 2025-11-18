/**
 * CubeObjectRecipe - Associates a ONE object with dimensional metadata
 *
 * CubeObject is the main entity that links a ONE object (the "what") with
 * dimensional values (who/where/when/custom). It's versioned so we can track
 * changes to dimensional associations over time.
 *
 * Versioning: ID = oneObjectHash (stable identifier for all versions)
 * Reverse Maps: Created for each dimensionValue → CubeObject
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const CubeObjectRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'CubeObject',
    rule: [
        {
            itemprop: 'oneObjectHash',
            itemtype: {
                type: 'referenceToObj',  // Creates reverse map: Object -> CubeObject
                allowedTypes: new Set(['*'])  // Any ONE object type
            },
            isId: true,
        },
        {
            itemprop: 'dimensionValues',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',  // Creates reverse map: DimensionValue -> CubeObject
                    allowedTypes: new Set(['DimensionValue'])
                }
            },
            optional: false,
        },
        {
            itemprop: 'created',
            itemtype: {type: 'number'}, // Unix timestamp
            optional: false,
        },
        {
            itemprop: 'creator',
            itemtype: {
                type: 'referenceToId',  // Creates reverse map: Person -> CubeObject
                allowedTypes: new Set(['Person'])
            },
            optional: true,
        }
    ]
};

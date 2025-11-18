/**
 * DimensionValueRecipe - Stores a specific value for a dimension
 *
 * DimensionValue objects represent concrete values for dimensions. Each object
 * indexed in the cube has one DimensionValue per dimension. These are versioned
 * to track changes over time.
 *
 * Versioning: Versioned (ID = dimensionHash + value content hash)
 * Reverse Maps: None (CubeObject references DimensionValue)
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const DimensionValueRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'DimensionValue',
    rule: [
        {
            itemprop: 'dimensionHash',
            itemtype: {
                type: 'referenceToObj',  // Creates reverse map: Dimension -> DimensionValue
                allowedTypes: new Set(['Dimension'])
            },
            isId: true,
        },
        {
            itemprop: 'value',
            itemtype: {type: 'stringifiable'}, // Any JSON-serializable value (index metadata)
            optional: false,
        },
        {
            itemprop: 'valueHash',
            itemtype: {type: 'string'},  // Content hash for deduplication
            optional: true,
        },
        {
            itemprop: 'created',
            itemtype: {type: 'number'},
            optional: false,
        }
    ]
};

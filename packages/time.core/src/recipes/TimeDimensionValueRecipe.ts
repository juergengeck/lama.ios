/**
 * TimeDimensionValueRecipe - DimensionValue specialization for time
 *
 * TimeDimensionValue represents a specific timestamp with a link to the
 * TimeNode in the sparse temporal tree. This provides both the exact
 * timestamp and the hierarchical indexing structure.
 *
 * Versioning: Versioned (inherits from DimensionValue pattern)
 * Reverse Maps: None (CubeObject references TimeDimensionValue)
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const TimeDimensionValueRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TimeDimensionValue',
    rule: [
        {
            itemprop: 'dimensionHash',
            itemtype: {type: 'string'},
            isId: true,
        },
        {
            itemprop: 'timestamp',
            itemtype: {type: 'number'},
            optional: false,
        },
        {
            itemprop: 'timeNodeHash',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            itemprop: 'isoString',
            itemtype: {type: 'string'},
            optional: true,
        }
    ]
};

/**
 * LocationDimensionValueRecipe - DimensionValue specialization for location
 *
 * LocationDimensionValue represents a specific geographic location with
 * coordinates and geohash encoding. It links to a LocationNode in the
 * spatial index for efficient proximity queries.
 *
 * Versioning: Versioned (inherits from DimensionValue pattern)
 * Reverse Maps: None (CubeObject references LocationDimensionValue)
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const LocationDimensionValueRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LocationDimensionValue',
    rule: [
        {
            itemprop: 'dimensionHash',
            itemtype: {type: 'string'},
            isId: true,
        },
        {
            itemprop: 'latitude',
            itemtype: {type: 'number'},
            optional: false,
        },
        {
            itemprop: 'longitude',
            itemtype: {type: 'number'},
            optional: false,
        },
        {
            itemprop: 'geohash',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            itemprop: 'locationNodeHash',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            itemprop: 'label',
            itemtype: {type: 'string'},
            optional: true,
        }
    ]
};

/**
 * DimensionRecipe - Defines a dimension (standard or custom)
 *
 * Dimension objects define the schema for a dimension. Standard dimensions
 * (who/where/when) are provided by dimensional packages. Custom dimensions
 * are defined at runtime by applications.
 *
 * Versioning: Unversioned (immutable definitions)
 * Reverse Maps: None
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const DimensionRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'Dimension',
    rule: [
        {
            itemprop: 'name',
            itemtype: {type: 'string'},
            optional: false,
        },
        {
            itemprop: 'dataType',
            itemtype: {type: 'string'}, // 'string' | 'number' | 'boolean' | 'hash' | 'object'
            optional: false,
        },
        {
            itemprop: 'standard',
            itemtype: {type: 'boolean'},
            optional: false,
        },
        {
            itemprop: 'shared',
            itemtype: {type: 'boolean'},
            optional: false,
        },
        {
            itemprop: 'packageName',
            itemtype: {type: 'string'},
            optional: true,
        }
    ]
};

/**
 * TimeNodeRecipe - Node in sparse temporal tree
 *
 * TimeNode represents a point or period in time at varying granularity.
 * The tree is sparse - only nodes with actual data are created.
 *
 * Tree Levels:
 * - Level 0: Year only (e.g., 2025)
 * - Level 1: Year + Day (e.g., 2025, day 301)
 * - Level 2: Year + Day + Hour (e.g., 2025, day 301, hour 10)
 * - Level 3: Year + Day + Hour + Second
 * - Level 4: Year + Day + Hour + Second + Millisecond (leaf nodes)
 *
 * Versioning: Unversioned (temporal structure is immutable)
 * Reverse Maps: TimeNode → CubeObject (for objects at this time)
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const TimeNodeRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'TimeNode',
    rule: [
        {
            itemprop: 'year',
            itemtype: {type: 'number'},
            isId: true,
        },
        {
            itemprop: 'day',
            itemtype: {type: 'number'},
            optional: true,
            isId: true,
        },
        {
            itemprop: 'hour',
            itemtype: {type: 'number'},
            optional: true,
            isId: true,
        },
        {
            itemprop: 'second',
            itemtype: {type: 'number'},
            optional: true,
            isId: true,
        },
        {
            itemprop: 'millisecond',
            itemtype: {type: 'number'},
            optional: true,
            isId: true,
        },
        {
            itemprop: 'parentHash',
            itemtype: {type: 'string'},
            optional: true,
        },
        {
            itemprop: 'level',
            itemtype: {type: 'number'},
            optional: false,
        }
    ]
};

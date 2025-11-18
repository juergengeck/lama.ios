/**
 * QueryResultRecipe - Stores query execution results and metadata
 *
 * QueryResult is a versioned ONE object that captures the outcome of a query execution.
 * It stores the query criteria, matching object hashes, execution metrics, and metadata.
 * This enables query result reuse, caching, and history tracking.
 *
 * Versioning: ID = computed from query criteria (same criteria → same ID, different versions)
 * Reverse Maps: Created from time/location indexes to QueryResult for enrichment tracking
 */

import type {Recipe} from '@refinio/one.core/lib/recipes.js';

export const QueryResultRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'QueryResult',
    rule: [
        {
            itemprop: 'queryCriteria',
            itemtype: {type: 'string'}, // JSON-serialized query criteria (stable ID component)
            isId: true,
        },
        {
            itemprop: 'resultHashes',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',  // Creates reverse map: CubeObject -> QueryResult
                    allowedTypes: new Set(['CubeObject'])
                }
            },
            optional: false,
        },
        {
            itemprop: 'resultCount',
            itemtype: {type: 'number'}, // Number of results
            optional: false,
        },
        {
            itemprop: 'executionTime',
            itemtype: {type: 'number'}, // Execution duration in milliseconds
            optional: false,
        },
        {
            itemprop: 'timestamp',
            itemtype: {type: 'number'}, // Unix timestamp when query was executed
            optional: false,
        },
        {
            itemprop: 'enrichedNodes',
            itemtype: {
                type: 'array',
                item: {
                    type: 'referenceToObj',  // Creates reverse map: enriched node -> QueryResult
                    allowedTypes: new Set(['*'])  // Any node type (TimeNode, LocationNode, etc.)
                }
            },
            optional: true,
        },
        {
            itemprop: 'dimensionsQueried',
            itemtype: {
                type: 'array',
                item: {type: 'string'} // Array of dimension names used in query
            },
            optional: false,
        }
    ]
};

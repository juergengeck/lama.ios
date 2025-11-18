/**
 * time.core - Sparse temporal tree for when dimension queries
 *
 * Provides:
 * - TimeNode: Sparse temporal tree nodes (year/day/hour/second/millisecond)
 * - TimeDimension: Query and index timestamps
 * - TimeDimensionValue: Dimension value specialization for time
 */

// Export recipes
export * from './recipes/index.js';

// Export types
export * from './types/TimeTypes.js';

// Export main API
export {TimeDimension} from './TimeDimension.js';
export * from './sparse-tree/TimeNode.js';
export * from './sparse-tree/TimeIndex.js';

/**
 * cube.core - Multidimensional datacube with pluggable dimensions
 *
 * Provides:
 * - CubeStorage: Main storage and query interface
 * - DimensionRegistry: Track available dimensions
 * - CustomDimensionManager: Register custom dimensions
 * - QueryBuilder: Fluent API for building queries
 * - QueryExecutor: Cost-based query execution
 */

// Export recipes
export * from './recipes/index.js';

// Export types
export * from './types/CubeTypes.js';

// Export main API
export {CubeStorage} from './storage/CubeStorage.js';
export {QueryResultStorage} from './storage/QueryResultStorage.js';

// Export dimension management
export {CustomDimensionManager} from './dimensions/CustomDimensionManager.js';
export {StringDimension} from './dimensions/StringDimension.js';

// TODO: Export when implemented
// export { QueryBuilder } from './query/QueryBuilder.js';
// export { DimensionRegistry } from './dimensions/DimensionRegistry.js';

/**
 * TimeDimension - Main API for temporal dimension
 *
 * Provides time-based indexing and querying using sparse temporal tree.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import {storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {addRecipe} from '@refinio/one.core/lib/recipes.js';
import type {TimeNode, TimeDimensionValue, TimeRange} from './types/TimeTypes.js';
import {timestampToTimeSpec} from './types/TimeTypes.js';
import {TimeNodeRecipe, TimeDimensionValueRecipe} from './recipes/index.js';
import {
    findOrCreateTimeNode,
    findTimeNodesInRange,
    getObjectsAtTimeNode,
    indexObjectAtTimeNode
} from './sparse-tree/TimeIndex.js';

/**
 * TimeDimension - When dimension implementation
 */
export class TimeDimension {
    private dimensionHash?: SHA256Hash;
    private initialized = false;

    /**
     * Initialize the dimension (register recipes)
     */
    async init(): Promise<void> {
        if (this.initialized) return;

        // Register recipes
        addRecipe(TimeNodeRecipe);
        addRecipe(TimeDimensionValueRecipe);

        // Create the "when" Dimension object
        const dimension = {
            $type$: 'Dimension',
            name: 'when',
            dataType: 'number' as const,
            standard: true,
            shared: true,
            packageName: 'time.core'
        };

        const result = await storeUnversionedObject(dimension);
        this.dimensionHash = result.hash as SHA256Hash;

        this.initialized = true;
    }

    /**
     * Get the dimension hash
     */
    async getDimensionHash(): Promise<SHA256Hash> {
        if (!this.initialized) {
            throw new Error('TimeDimension not initialized. Call init() first.');
        }
        return this.dimensionHash!;
    }

    /**
     * Index an object at a specific timestamp (T058 - storage operation)
     */
    async indexTimestamp(
        objectHash: SHA256Hash,
        timestamp: number
    ): Promise<SHA256Hash<TimeDimensionValue>> {
        if (!this.initialized) {
            throw new Error('TimeDimension not initialized. Call init() first.');
        }

        // Convert timestamp to TimeSpec
        const spec = timestampToTimeSpec(timestamp);

        // Find or create leaf TimeNode (full precision)
        const timeNodeHash = await findOrCreateTimeNode(spec);

        // Create TimeDimensionValue
        const dimValue: TimeDimensionValue = {
            $type$: 'TimeDimensionValue',
            dimensionHash: this.dimensionHash!,
            timestamp,
            timeNodeHash,
            isoString: new Date(timestamp).toISOString()
        };

        const result = await storeUnversionedObject(dimValue);

        // Create reverse map: TimeNode -> CubeObject
        // Note: objectIdHash should be passed in, using objectHash as fallback
        await indexObjectAtTimeNode(timeNodeHash, objectHash, objectHash as SHA256IdHash);

        return result.hash as SHA256Hash<TimeDimensionValue>;
    }

    /**
     * Query objects in a time range (T031)
     */
    async queryRange(start: Date | number, end: Date | number): Promise<SHA256Hash[]> {
        if (!this.initialized) {
            throw new Error('TimeDimension not initialized. Call init() first.');
        }

        // Find all TimeNodes in range
        const nodes = await findTimeNodesInRange(start, end);

        // Collect all objects from these nodes
        const allObjects = new Set<SHA256Hash>();

        for (const nodeHash of nodes) {
            const objects = await getObjectsAtTimeNode(nodeHash);
            objects.forEach(hash => allObjects.add(hash));
        }

        return Array.from(allObjects);
    }

    /**
     * Query objects at exact timestamp (T033)
     */
    async queryTimestamp(exactTime: number): Promise<SHA256Hash[]> {
        if (!this.initialized) {
            throw new Error('TimeDimension not initialized. Call init() first.');
        }

        // Convert to TimeSpec and find node
        const spec = timestampToTimeSpec(exactTime);
        const nodeHash = await findOrCreateTimeNode(spec);

        // Get all objects at this node
        return await getObjectsAtTimeNode(nodeHash);
    }

    /**
     * Get dimension value hash for a timestamp (T032)
     */
    async getValueHash(timestamp: number): Promise<SHA256Hash<TimeDimensionValue>> {
        if (!this.initialized) {
            throw new Error('TimeDimension not initialized. Call init() first.');
        }

        const spec = timestampToTimeSpec(timestamp);
        const timeNodeHash = await findOrCreateTimeNode(spec);

        const dimValue: TimeDimensionValue = {
            $type$: 'TimeDimensionValue',
            dimensionHash: this.dimensionHash!,
            timestamp,
            timeNodeHash,
            isoString: new Date(timestamp).toISOString()
        };

        const result = await storeUnversionedObject(dimValue);
        return result.hash as SHA256Hash<TimeDimensionValue>;
    }

    /**
     * Query with timezone handling (T034)
     */
    async queryRangeWithTimezone(
        start: Date | number,
        end: Date | number,
        timezone?: string
    ): Promise<SHA256Hash[]> {
        // For now, treat all times as UTC
        // TODO: Implement timezone conversion
        return this.queryRange(start, end);
    }
}

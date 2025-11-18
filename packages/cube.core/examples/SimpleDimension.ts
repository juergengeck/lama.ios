/**
 * SimpleDimension - Reference implementation using ONE.core reverse maps
 *
 * This is a REFERENCE implementation showing how to build a dimension that
 * leverages ONE.core's automatic reverse maps instead of manual indexing.
 *
 * Use this pattern for simple dimensions. For complex queries (keywords, ranges),
 * consider specialized indexing like TimeDimension or AssemblyDimension.
 */

import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {storeVersionedObject} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {getAllEntries} from '@refinio/one.core/lib/reverse-map-query.js';
import type {
    DimensionInstance,
    DimensionCriterion,
    Dimension,
    DimensionValue
} from '../types/CubeTypes.js';

/**
 * SimpleDimension - Uses ONE.core reverse maps for queries
 *
 * This dimension demonstrates the SIMPLEST approach:
 * 1. Store DimensionValue objects (creates reverse map: DimensionValue → CubeObject)
 * 2. Query by finding matching DimensionValues
 * 3. Use ONE.core reverse map to get CubeObjects
 *
 * No manual indexing required!
 */
export class SimpleDimension implements DimensionInstance {
    private dimensionHash?: SHA256Hash<Dimension>;
    private initialized = false;
    private dimensionName: string;

    constructor(name: string) {
        this.dimensionName = name;
    }

    /**
     * Initialize dimension (creates Dimension object)
     */
    async init(): Promise<void> {
        if (this.initialized) return;

        // Create Dimension object
        const dimension: Dimension = {
            $type$: 'Dimension',
            name: this.dimensionName,
            dataType: 'string',
            standard: false,
            shared: true
        };

        const result = await storeVersionedObject(dimension);
        this.dimensionHash = result.hash;

        console.log(`[SimpleDimension:${this.dimensionName}] Initialized`);
        this.initialized = true;
    }

    /**
     * Get dimension hash
     */
    async getDimensionHash(): Promise<SHA256Hash<Dimension>> {
        if (!this.dimensionHash) {
            throw new Error(`SimpleDimension:${this.dimensionName} not initialized`);
        }
        return this.dimensionHash;
    }

    /**
     * Index an object with a value
     *
     * Creates DimensionValue which automatically creates reverse map:
     * DimensionValue → CubeObject (via CubeObject.dimensionValues[])
     */
    async index(objectHash: SHA256Hash, value: any): Promise<SHA256Hash<DimensionValue>> {
        if (!this.initialized) {
            throw new Error(`SimpleDimension:${this.dimensionName} not initialized`);
        }

        // Create DimensionValue
        const dimensionValue: DimensionValue = {
            $type$: 'DimensionValue',
            dimensionHash: this.dimensionHash!,
            value,
            created: Date.now()
        };

        const result = await storeVersionedObject(dimensionValue);
        return result.hash;
    }

    /**
     * Query using ONE.core reverse maps
     *
     * Steps:
     * 1. Find all DimensionValue objects for this dimension
     * 2. Filter by criterion
     * 3. Use reverse map to get CubeObjects referencing each DimensionValue
     *
     * This leverages ONE.core's automatic reverse maps from:
     * CubeObject.dimensionValues[] → DimensionValue
     */
    async query(criterion: DimensionCriterion): Promise<SHA256Hash[]> {
        if (!this.initialized) {
            throw new Error(`SimpleDimension:${this.dimensionName} not initialized`);
        }

        // Get all DimensionValue objects for this dimension
        const allDimValues = await getAllEntries(
            this.dimensionHash!,
            'DimensionValue',
            'dimensionHash'
        );

        // Filter DimensionValues by criterion
        const matchingDimValues: SHA256Hash<DimensionValue>[] = [];

        for (const dimValueHash of allDimValues) {
            // Load DimensionValue to check value
            const dimValue = await getObject(dimValueHash) as DimensionValue;

            // Apply criterion
            if (this.matches(dimValue.value, criterion)) {
                matchingDimValues.push(dimValueHash);
            }
        }

        // Use reverse map to get CubeObjects
        const cubeObjectHashes = new Set<SHA256Hash>();

        for (const dimValueHash of matchingDimValues) {
            // Get all CubeObjects that reference this DimensionValue
            // (via CubeObject.dimensionValues[] reverse map)
            const cubeObjects = await getAllEntries(
                dimValueHash,
                'CubeObject',
                'dimensionValues'
            );

            cubeObjects.forEach(hash => cubeObjectHashes.add(hash));
        }

        return Array.from(cubeObjectHashes);
    }

    /**
     * Get dimension value hash for a specific value
     */
    async getValueHash(value: any): Promise<SHA256Hash<DimensionValue>> {
        if (!this.initialized) {
            throw new Error(`SimpleDimension:${this.dimensionName} not initialized`);
        }

        // Create DimensionValue
        const dimensionValue: DimensionValue = {
            $type$: 'DimensionValue',
            dimensionHash: this.dimensionHash!,
            value,
            created: Date.now()
        };

        const result = await storeVersionedObject(dimensionValue);
        return result.hash;
    }

    /**
     * Helper: Check if value matches criterion
     */
    private matches(value: any, criterion: DimensionCriterion): boolean {
        switch (criterion.operator) {
            case 'equals':
                return value === criterion.value;

            case 'contains':
                if (typeof value === 'string' && typeof criterion.value === 'string') {
                    return value.includes(criterion.value);
                }
                if (Array.isArray(value)) {
                    return value.includes(criterion.value);
                }
                return false;

            case 'wildcard':
                if (typeof value === 'string' && criterion.pattern) {
                    const regex = new RegExp(criterion.pattern.replace(/\*/g, '.*'));
                    return regex.test(value);
                }
                return false;

            default:
                return false;
        }
    }
}

// Missing import for getObject
import {getObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';

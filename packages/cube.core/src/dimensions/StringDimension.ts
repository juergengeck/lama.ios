/**
 * StringDimension - Simple string-valued dimension implementation
 *
 * Provides dimensional indexing for string values (e.g., topic IDs, keywords)
 * Stores dimension values as ONE.core versioned objects with reverse maps
 */

import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {storeVersionedObject} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {getObjectByIdHash} from '@refinio/one.core/lib/storage-versioned-objects.js';
import type {
    DimensionInstance,
    Dimension,
    DimensionValue,
    DimensionCriterion
} from '../types/CubeTypes.js';

/**
 * Simple string dimension for keywords, topic IDs, etc.
 */
export class StringDimension implements DimensionInstance {
    private dimensionHash: SHA256Hash<Dimension> | null = null;
    private initialized = false;

    constructor(
        private name: string,
        private description: string = ''
    ) {}

    async init(): Promise<void> {
        if (this.initialized) return;

        // Create Dimension object (stored as unversioned - immutable definitions per cube.core docs)
        const dimension: Dimension = {
            $type$: 'Dimension',
            name: this.name,
            dataType: 'string',
            standard: false, // Custom dimension
            shared: true // Sync via CHUM
        };

        const result = await storeUnversionedObject(dimension);
        this.dimensionHash = result.hash as SHA256Hash<Dimension>;

        console.log(`[StringDimension] Initialized dimension: ${this.name}`);
        this.initialized = true;
    }

    async getDimensionHash(): Promise<SHA256Hash<Dimension>> {
        if (!this.dimensionHash) {
            throw new Error(`StringDimension ${this.name} not initialized`);
        }
        return this.dimensionHash;
    }

    async index(objectHash: SHA256Hash, value: any): Promise<SHA256Hash<DimensionValue>> {
        if (!this.initialized || !this.dimensionHash) {
            throw new Error(`StringDimension ${this.name} not initialized`);
        }

        // Create DimensionValue
        const dimensionValue: DimensionValue = {
            $type$: 'DimensionValue',
            dimensionHash: this.dimensionHash,
            value: String(value), // Ensure string
            created: Date.now()
        };

        const result = await storeVersionedObject(dimensionValue);
        return result.hash as SHA256Hash<DimensionValue>;
    }

    async query(criterion: DimensionCriterion): Promise<SHA256Hash[]> {
        if (!this.initialized) {
            throw new Error(`StringDimension ${this.name} not initialized`);
        }

        // For now, return empty - full query implementation requires reverse map traversal
        // This would use ONE.core's reverse maps: DimensionValue.indexed -> [objectHashes]
        console.log(`[StringDimension] Query for ${this.name}: ${JSON.stringify(criterion)}`);

        // TODO: Implement query using reverse maps
        // Would query DimensionValue objects where dimension = this.dimensionHash
        // and value matches criterion, then return all indexed object hashes

        return [];
    }

    async getValueHash(value: any): Promise<SHA256Hash<DimensionValue>> {
        if (!this.initialized || !this.dimensionHash) {
            throw new Error(`StringDimension ${this.name} not initialized`);
        }

        // TODO: Implement value lookup
        // Would query DimensionValue objects where dimensionHash = this.dimensionHash and value = value
        // For now, create new (this will create duplicates - proper impl needs deduplication)

        const dimensionValue: DimensionValue = {
            $type$: 'DimensionValue',
            dimensionHash: this.dimensionHash,
            value: String(value),
            created: Date.now()
        };

        const result = await storeVersionedObject(dimensionValue);
        return result.hash as SHA256Hash<DimensionValue>;
    }
}

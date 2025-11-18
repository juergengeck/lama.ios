/**
 * CustomDimensionManager - Factory for creating custom dimensions
 *
 * Simplifies dimension creation for common use cases:
 * - String dimensions (keywords, topic IDs, types)
 * - Numeric dimensions (scores, counts)
 * - Temporal dimensions (timestamps, dates)
 */

import type {DimensionInstance} from '../types/CubeTypes.js';
import {StringDimension} from './StringDimension.js';

export type DimensionType = 'string' | 'number' | 'timestamp';

export interface DimensionConfig {
    name: string;
    type: DimensionType;
    description?: string;
}

/**
 * Factory for creating dimension instances
 */
export class CustomDimensionManager {
    /**
     * Create a dimension instance
     *
     * @param config - Dimension configuration
     * @returns DimensionInstance ready to be registered with CubeStorage
     */
    static createDimension(config: DimensionConfig): DimensionInstance {
        const {name, type, description} = config;

        switch (type) {
            case 'string':
                return new StringDimension(name, description);

            case 'number':
                // TODO: Implement NumericDimension
                throw new Error('NumericDimension not yet implemented');

            case 'timestamp':
                // TODO: Implement TemporalDimension
                throw new Error('TemporalDimension not yet implemented');

            default:
                throw new Error(`Unknown dimension type: ${type}`);
        }
    }

    /**
     * Create multiple dimensions at once
     *
     * @param configs - Array of dimension configurations
     * @returns Map of dimension name to instance
     */
    static createDimensions(configs: DimensionConfig[]): Map<string, DimensionInstance> {
        const dimensions = new Map<string, DimensionInstance>();

        for (const config of configs) {
            const dimension = CustomDimensionManager.createDimension(config);
            dimensions.set(config.name, dimension);
        }

        return dimensions;
    }
}

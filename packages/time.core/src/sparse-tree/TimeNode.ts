/**
 * TimeNode - Sparse temporal tree node implementation
 *
 * Implements sparse tree nodes for efficient time-based indexing.
 * Only creates nodes when data exists at that time period.
 */

import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {getObject} from '@refinio/one.core/lib/storage-base-common.js';
import type {TimeNode, TimeSpec} from '../types/TimeTypes.js';
import {getLevel, validateTimeSpec} from '../types/TimeTypes.js';

/**
 * Create a TimeNode from a TimeSpec
 */
export async function createTimeNode(spec: TimeSpec): Promise<SHA256Hash<TimeNode>> {
    validateTimeSpec(spec);

    const level = getLevel(spec);

    const node: TimeNode = {
        $type$: 'TimeNode',
        year: spec.year,
        level
    };

    // Add optional fields based on spec
    if (spec.day !== undefined) node.day = spec.day;
    if (spec.hour !== undefined) node.hour = spec.hour;
    if (spec.second !== undefined) node.second = spec.second;
    if (spec.millisecond !== undefined) node.millisecond = spec.millisecond;

    // Parent hash will be set by caller if needed
    // node.parentHash = undefined;

    const result = await storeUnversionedObject(node);
    return result.hash as SHA256Hash<TimeNode>;
}

/**
 * Get parent TimeSpec (one level up)
 */
export function getParentSpec(spec: TimeSpec): TimeSpec | null {
    const level = getLevel(spec);

    if (level === 0) {
        return null; // Year nodes have no parent
    }

    const parent: TimeSpec = {year: spec.year};

    if (level >= 2 && spec.day !== undefined) {
        parent.day = spec.day;
    }
    if (level >= 3 && spec.hour !== undefined) {
        parent.hour = spec.hour;
    }
    if (level >= 4 && spec.second !== undefined) {
        parent.second = spec.second;
    }

    return parent;
}

/**
 * Load TimeNode by hash
 */
export async function loadTimeNode(hash: SHA256Hash<TimeNode>): Promise<TimeNode> {
    return await getObject(hash) as TimeNode;
}

/**
 * Check if TimeSpec matches TimeNode
 */
export function matchesTimeNode(spec: TimeSpec, node: TimeNode): boolean {
    if (spec.year !== node.year) return false;
    if (spec.day !== undefined && spec.day !== node.day) return false;
    if (spec.hour !== undefined && spec.hour !== node.hour) return false;
    if (spec.second !== undefined && spec.second !== node.second) return false;
    if (spec.millisecond !== undefined && spec.millisecond !== node.millisecond) return false;
    return true;
}

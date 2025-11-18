/**
 * TimeIndex - Sparse tree indexing operations
 *
 * Provides methods to find, create, and traverse the temporal tree.
 */

import type {SHA256Hash} from '@refinio/one.core/lib/util/type-checks.js';
import {createReverseMapEntry, getReverseMapEntriesForHash} from '@refinio/one.core/lib/reverse-map-query.js';
import type {TimeNode, TimeSpec, TimeRange, TimeGranularity} from '../types/TimeTypes.js';
import {timestampToTimeSpec, getDayOfYear} from '../types/TimeTypes.js';
import {createTimeNode, getParentSpec, loadTimeNode, matchesTimeNode} from './TimeNode.js';

/**
 * Find or create a TimeNode for the given TimeSpec
 */
export async function findOrCreateTimeNode(spec: TimeSpec): Promise<SHA256Hash<TimeNode>> {
    // Try to find existing node
    const existing = await findTimeNode(spec);
    if (existing) {
        return existing;
    }

    // Create new node
    const nodeHash = await createTimeNode(spec);

    // Create parent if needed (recursive)
    const parentSpec = getParentSpec(spec);
    if (parentSpec) {
        const parentHash = await findOrCreateTimeNode(parentSpec);
        // Note: We'd need to update the node with parentHash here
        // For now, parent relationships are implicit through the tree structure
    }

    return nodeHash;
}

/**
 * Find existing TimeNode (without creating)
 */
export async function findTimeNode(spec: TimeSpec): Promise<SHA256Hash<TimeNode> | null> {
    // This is a simplified implementation
    // In a real system, we'd need an index of TimeNodes
    // For now, we'll return null (always create new)
    // TODO: Implement proper TimeNode lookup
    return null;
}

/**
 * Find all TimeNodes in a time range
 */
export async function findTimeNodesInRange(
    start: Date | number,
    end: Date | number,
    granularity?: TimeGranularity
): Promise<SHA256Hash<TimeNode>[]> {
    const startTime = typeof start === 'number' ? start : start.getTime();
    const endTime = typeof end === 'number' ? end : end.getTime();

    const startSpec = timestampToTimeSpec(startTime);
    const endSpec = timestampToTimeSpec(endTime);

    // Determine granularity if not specified
    const gran = granularity || selectGranularityForRange(startTime, endTime);

    const nodes: SHA256Hash<TimeNode>[] = [];

    // Simplified: For now, just return nodes for start and end
    // TODO: Implement full range traversal
    const startNode = await findOrCreateTimeNode(truncateToGranularity(startSpec, gran));
    const endNode = await findOrCreateTimeNode(truncateToGranularity(endSpec, gran));

    nodes.push(startNode);
    if (startNode !== endNode) {
        nodes.push(endNode);
    }

    return nodes;
}

/**
 * Get all CubeObjects associated with a TimeNode
 */
export async function getObjectsAtTimeNode(nodeHash: SHA256Hash<TimeNode>): Promise<SHA256Hash[]> {
    try {
        const reverseMap = await getReverseMapEntriesForHash(nodeHash, 'CubeObject');
        return reverseMap.map(entry => entry.referencingHash);
    } catch (error) {
        // No reverse map entries found
        return [];
    }
}

/**
 * Create reverse map from TimeNode to CubeObject
 */
export async function indexObjectAtTimeNode(
    nodeHash: SHA256Hash<TimeNode>,
    objectHash: SHA256Hash,
    objectIdHash: SHA256Hash
): Promise<void> {
    await createReverseMapEntry(nodeHash, objectIdHash, objectHash, 'CubeObject');
}

/**
 * Select appropriate granularity for a time range
 */
function selectGranularityForRange(start: number, end: number): TimeGranularity {
    const span = end - start;

    const YEAR = 365 * 24 * 60 * 60 * 1000;
    const DAY = 24 * 60 * 60 * 1000;
    const HOUR = 60 * 60 * 1000;
    const SECOND = 1000;

    if (span > YEAR) return 'year';
    if (span > DAY) return 'day';
    if (span > HOUR) return 'hour';
    if (span > SECOND) return 'second';
    return 'millisecond';
}

/**
 * Truncate TimeSpec to specified granularity
 */
function truncateToGranularity(spec: TimeSpec, granularity: TimeGranularity): TimeSpec {
    const result: TimeSpec = {year: spec.year};

    if (granularity === 'year') return result;

    if (spec.day !== undefined) result.day = spec.day;
    if (granularity === 'day') return result;

    if (spec.hour !== undefined) result.hour = spec.hour;
    if (granularity === 'hour') return result;

    if (spec.second !== undefined) result.second = spec.second;
    if (granularity === 'second') return result;

    if (spec.millisecond !== undefined) result.millisecond = spec.millisecond;
    return result;
}

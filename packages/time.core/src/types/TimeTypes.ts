/**
 * Time Dimension Type Definitions
 *
 * TypeScript interfaces for time.core entities using ONE.core branded types.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';

// ============================================================================
// Time Entities
// ============================================================================

/**
 * TimeNode - Node in sparse temporal tree
 *
 * Represents a time period at varying granularity. Only nodes with actual
 * data are created (sparse tree).
 *
 * Levels:
 * - 0: Year only
 * - 1: Year + Day
 * - 2: Year + Day + Hour
 * - 3: Year + Day + Hour + Second
 * - 4: Year + Day + Hour + Second + Millisecond (leaf)
 */
export interface TimeNode {
    $type$: 'TimeNode';
    year: number; // e.g., 2025
    day?: number; // Day of year (1-366)
    hour?: number; // Hour (0-23)
    second?: number; // Second (0-59)
    millisecond?: number; // Millisecond (0-999)
    parentHash?: SHA256Hash<TimeNode>; // Parent node (null for root)
    level: number; // 0-4
}

/**
 * TimeDimensionValue - DimensionValue specialization for time
 *
 * Represents a specific timestamp with link to TimeNode for indexing.
 */
export interface TimeDimensionValue {
    $type$: 'TimeDimensionValue';
    dimensionHash: SHA256Hash; // "when" dimension
    timestamp: number; // Unix timestamp (milliseconds)
    timeNodeHash: SHA256Hash<TimeNode>; // Leaf node
    isoString?: string; // ISO 8601 for readability
}

// ============================================================================
// Time Specifications
// ============================================================================

/**
 * Specification for finding/creating a time node
 */
export interface TimeSpec {
    year: number;
    day?: number;
    hour?: number;
    second?: number;
    millisecond?: number;
}

/**
 * Time range for queries
 */
export interface TimeRange {
    start: Date | number; // Start timestamp
    end: Date | number; // End timestamp
    granularity?: TimeGranularity; // Query optimization level
}

/**
 * Time granularity levels
 */
export type TimeGranularity = 'year' | 'day' | 'hour' | 'second' | 'millisecond';

// ============================================================================
// Time Utilities
// ============================================================================

/**
 * Convert timestamp to TimeSpec
 */
export function timestampToTimeSpec(timestamp: number): TimeSpec {
    const date = new Date(timestamp);

    return {
        year: date.getUTCFullYear(),
        day: getDayOfYear(date),
        hour: date.getUTCHours(),
        second: date.getUTCSeconds(),
        millisecond: date.getUTCMilliseconds()
    };
}

/**
 * Get day of year (1-366)
 */
export function getDayOfYear(date: Date): number {
    const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
    const diff = date.getTime() - start.getTime();
    const oneDay = 1000 * 60 * 60 * 24;
    return Math.floor(diff / oneDay);
}

/**
 * Determine tree level from TimeSpec
 */
export function getLevel(spec: TimeSpec): number {
    if (spec.millisecond !== undefined) return 4;
    if (spec.second !== undefined) return 3;
    if (spec.hour !== undefined) return 2;
    if (spec.day !== undefined) return 1;
    return 0;
}

/**
 * Validate TimeSpec values
 */
export function validateTimeSpec(spec: TimeSpec): void {
    if (spec.year < 1970 || spec.year > 2100) {
        throw new Error(`Invalid year: ${spec.year}. Must be between 1970 and 2100.`);
    }

    if (spec.day !== undefined && (spec.day < 1 || spec.day > 366)) {
        throw new Error(`Invalid day: ${spec.day}. Must be between 1 and 366.`);
    }

    if (spec.hour !== undefined && (spec.hour < 0 || spec.hour > 23)) {
        throw new Error(`Invalid hour: ${spec.hour}. Must be between 0 and 23.`);
    }

    if (spec.second !== undefined && (spec.second < 0 || spec.second > 59)) {
        throw new Error(`Invalid second: ${spec.second}. Must be between 0 and 59.`);
    }

    if (spec.millisecond !== undefined && (spec.millisecond < 0 || spec.millisecond > 999)) {
        throw new Error(`Invalid millisecond: ${spec.millisecond}. Must be between 0 and 999.`);
    }
}

/**
 * Create TimeSpec from components
 */
export function createTimeSpec(
    year: number,
    day?: number,
    hour?: number,
    second?: number,
    millisecond?: number
): TimeSpec {
    const spec: TimeSpec = {year};

    if (day !== undefined) spec.day = day;
    if (hour !== undefined) spec.hour = hour;
    if (second !== undefined) spec.second = second;
    if (millisecond !== undefined) spec.millisecond = millisecond;

    validateTimeSpec(spec);

    return spec;
}

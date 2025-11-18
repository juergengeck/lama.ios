/**
 * Space Dimension Type Definitions
 *
 * TypeScript interfaces for space.core entities using ONE.core branded types.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';

// ============================================================================
// Space Entities
// ============================================================================

/**
 * LocationNode - Node in geohash-based spatial index
 *
 * Represents a geohash cell in the spatial hierarchy. Longer geohashes
 * represent smaller, more precise cells.
 */
export interface LocationNode {
    $type$: 'LocationNode';
    geohash: string; // Geohash string (1-9 characters)
    level: number; // Precision level (1-9)
    parentHash?: SHA256Hash<LocationNode>; // Parent cell (shorter geohash)
    bounds: BoundingBox; // Cell boundaries
}

/**
 * LocationDimensionValue - DimensionValue specialization for location
 *
 * Represents a specific geographic location with coordinates and geohash.
 */
export interface LocationDimensionValue {
    $type$: 'LocationDimensionValue';
    dimensionHash: SHA256Hash; // "where" dimension
    latitude: number; // -90 to 90
    longitude: number; // -180 to 180
    geohash: string; // Encoded geohash
    locationNodeHash: SHA256Hash<LocationNode>; // Spatial index node
    label?: string; // Human-readable name
}

// ============================================================================
// Geographic Types
// ============================================================================

/**
 * Coordinates
 */
export interface Coordinates {
    lat: number; // Latitude (-90 to 90)
    lng: number; // Longitude (-180 to 180)
}

/**
 * Bounding box
 */
export interface BoundingBox {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
}

/**
 * Location with optional label
 */
export interface Location extends Coordinates {
    label?: string;
}

// ============================================================================
// Geohash Types
// ============================================================================

/**
 * Geohash precision levels and their characteristics
 */
export interface GeohashPrecision {
    level: number; // 1-9
    cellWidth: number; // Width in meters
    cellHeight: number; // Height in meters
    useCase: string; // Typical use case
}

/**
 * Geohash precision table
 */
export const GEOHASH_PRECISION: Record<number, GeohashPrecision> = {
    1: {level: 1, cellWidth: 2500000, cellHeight: 5000000, useCase: 'Country'},
    2: {level: 2, cellWidth: 630000, cellHeight: 1250000, useCase: 'Large region'},
    3: {level: 3, cellWidth: 78000, cellHeight: 156000, useCase: 'City'},
    4: {level: 4, cellWidth: 20000, cellHeight: 39000, useCase: 'District'},
    5: {level: 5, cellWidth: 2400, cellHeight: 4900, useCase: 'Neighborhood'},
    6: {level: 6, cellWidth: 610, cellHeight: 1200, useCase: 'Street'},
    7: {level: 7, cellWidth: 76, cellHeight: 153, useCase: 'Building'},
    8: {level: 8, cellWidth: 19, cellHeight: 38, useCase: 'House'},
    9: {level: 9, cellWidth: 2.4, cellHeight: 4.8, useCase: 'Room'}
};

/**
 * Default geohash precision (9 = ~5m accuracy)
 */
export const DEFAULT_GEOHASH_PRECISION = 9;

// ============================================================================
// Query Types
// ============================================================================

/**
 * Radius query parameters
 */
export interface RadiusQuery {
    center: Coordinates;
    radiusMeters: number;
    precision?: number; // Geohash precision for query
}

/**
 * Bounding box query parameters
 */
export interface BoundsQuery {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    precision?: number; // Geohash precision for query
}

// ============================================================================
// Neighbor Directions
// ============================================================================

/**
 * Neighbor cell directions
 */
export type NeighborDirection = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/**
 * Map of all neighbor cells
 */
export interface NeighborCells {
    n: string; // North
    ne: string; // Northeast
    e: string; // East
    se: string; // Southeast
    s: string; // South
    sw: string; // Southwest
    w: string; // West
    nw: string; // Northwest
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Validate latitude
 */
export function validateLatitude(lat: number): void {
    if (lat < -90 || lat > 90) {
        throw new Error(`Invalid latitude: ${lat}. Must be between -90 and 90.`);
    }
}

/**
 * Validate longitude
 */
export function validateLongitude(lng: number): void {
    if (lng < -180 || lng > 180) {
        throw new Error(`Invalid longitude: ${lng}. Must be between -180 and 180.`);
    }
}

/**
 * Validate coordinates
 */
export function validateCoordinates(coords: Coordinates): void {
    validateLatitude(coords.lat);
    validateLongitude(coords.lng);
}

/**
 * Validate geohash precision
 */
export function validatePrecision(precision: number): void {
    if (precision < 1 || precision > 9 || !Number.isInteger(precision)) {
        throw new Error(`Invalid geohash precision: ${precision}. Must be integer between 1 and 9.`);
    }
}

// ============================================================================
// Utilities
// ============================================================================

/**
 * Calculate distance between two coordinates (Haversine formula)
 * Returns distance in meters
 */
export function calculateDistance(coord1: Coordinates, coord2: Coordinates): number {
    const R = 6371000; // Earth's radius in meters
    const φ1 = (coord1.lat * Math.PI) / 180;
    const φ2 = (coord2.lat * Math.PI) / 180;
    const Δφ = ((coord2.lat - coord1.lat) * Math.PI) / 180;
    const Δλ = ((coord2.lng - coord1.lng) * Math.PI) / 180;

    const a =
        Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

/**
 * Determine appropriate geohash precision for a given radius
 */
export function selectPrecisionForRadius(radiusMeters: number): number {
    // Choose precision where cell width is approximately the radius
    for (let level = 9; level >= 1; level--) {
        if (GEOHASH_PRECISION[level].cellWidth <= radiusMeters * 2) {
            return level;
        }
    }
    return 1; // Fallback to lowest precision
}

/**
 * Check if coordinates are within bounding box
 */
export function isWithinBounds(coords: Coordinates, bounds: BoundingBox): boolean {
    return (
        coords.lat >= bounds.minLat &&
        coords.lat <= bounds.maxLat &&
        coords.lng >= bounds.minLng &&
        coords.lng <= bounds.maxLng
    );
}

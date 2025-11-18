# CLAUDE.md

This file provides guidance to Claude Code when working with space.core.

## Overview

**space.core** is a platform-agnostic spatial dimension package providing geohash-based indexing for location-based queries. Part of the cube datacube ecosystem, it implements the "where" dimension using hierarchical geohash cells, following patterns from `one.geomatching.replicant`.

## Architecture: Build-Time vs Runtime Dependencies

### Key Principle

space.core imports from `@refinio/one.core` and `@refinio/one.models` at **build-time only**. Consuming projects supply these dependencies at **runtime**.

```
BUILD TIME (TypeScript compilation):
  space.core/tsconfig.json → @refinio/* resolves to ./packages/*
  → TypeScript compiles successfully using local types

RUNTIME:
  cube.core imports space.core
  → cube.core's one.core/one.models instances are used
  → Single runtime instance (no duplicates)
```

### Directory Structure

```
space.core/
├── packages/              # Build-time only (symlinks, NOT included in runtime)
│   ├── one.core/          # @refinio/one.core@0.6.1-beta-3 (symlink)
│   └── one.models/        # @refinio/one.models@14.1.0-beta-5 (symlink)
├── src/
│   ├── recipes/           # ONE recipes
│   │   ├── LocationNodeRecipe.ts
│   │   ├── LocationDimensionValueRecipe.ts
│   │   └── index.ts
│   ├── types/             # Type definitions
│   │   └── SpaceTypes.ts
│   ├── spatial/           # Geohash implementation
│   │   ├── geohash.ts     # Encode/decode utilities
│   │   └── LocationNode.ts
│   ├── LocationDimension.ts # Main dimension API
│   └── index.ts           # Public exports
├── test/
│   ├── unit/
│   ├── integration/
│   └── fixtures/
├── package.json
└── tsconfig.json
```

## Dependencies

### package.json

```json
{
  "dependencies": {}
  // NO @refinio/one.core or @refinio/one.models
  // Consuming projects supply these at runtime
}
```

### TypeScript Resolution

**tsconfig.json**:
```json
{
  "paths": {
    "@refinio/*": ["./packages/*"]  // Build-time only
  }
}
```

## Core Components

### LocationNode

Hierarchical geohash cell node:

**Recipe** (see `src/recipes/LocationNodeRecipe.ts`):
- **geohash**: Geohash string (1-9 characters, precision increases with length)
- **level**: Geohash precision level (1-9)
- **parentHash**: Parent LocationNode (geohash prefix) or null for root
- **bounds**: Bounding box {minLat, maxLat, minLng, maxLng}

**Storage**: Unversioned ONE objects (spatial structure is immutable)

**Example**:
```typescript
const locationNode: LocationNode = {
    $type$: 'LocationNode',
    geohash: 'u4pruydqq', // Berlin, ~5m precision
    level: 9,
    parentHash: 'f2d8a4c1...', // Parent cell "u4pruydq"
    bounds: {
        minLat: 52.520007,
        maxLat: 52.520012,
        minLng: 13.404954,
        maxLng: 13.404959
    }
};
```

### LocationDimension

Main API for spatial indexing and queries:

**Usage Pattern** (in consuming apps):
```typescript
import { LocationDimension } from '@cube/space.core';

const spaceDim = new LocationDimension();
await spaceDim.init();

// Index object with location
await spaceDim.indexLocation(objectHash, {
    lat: 52.520007,
    lng: 13.404954,
    label: 'Berlin TV Tower'
});

// Query objects within 1km radius
const nearby = await spaceDim.queryRadius({
    lat: 52.52,
    lng: 13.405
}, 1000); // radiusMeters

// Query objects in bounding box
const inBox = await spaceDim.queryBounds(
    52.5,  // minLat
    52.53, // maxLat
    13.4,  // minLng
    13.42  // maxLng
);
```

**Methods**:
- `init()` - Initialize dimension (register recipes)
- `indexLocation(objectHash, {lat, lng, label?})` - Index object at location
- `queryRadius(center, radiusMeters)` - Find objects within radius
- `queryBounds(minLat, maxLat, minLng, maxLng)` - Find objects in box
- `findOrCreateLocationNode(geohash)` - Get or create node
- `getNeighborCells(geohash)` - Get adjacent cells for proximity

### LocationDimensionValue

DimensionValue specialization for location:

**Recipe** (see `src/recipes/LocationDimensionValueRecipe.ts`):
- **dimensionHash**: Hash of the "where" Dimension
- **latitude**: Latitude (-90 to 90)
- **longitude**: Longitude (-180 to 180)
- **geohash**: Geohash for indexing
- **locationNodeHash**: LocationNode this maps to
- **label**: Human-readable location name (optional)

**Storage**: Versioned ONE objects (inherits from DimensionValue)

## Geohash Concepts

### What is Geohash?

Geohash is a geocoding system that encodes lat/lng into a short string:
- **Base32 encoding**: Uses characters 0-9, b-z (excluding a, i, l, o)
- **Hierarchical**: Longer geohash = more precise location
- **Prefix matching**: All locations starting with "u4p" are near each other

### Precision Levels

| Length | Cell Width | Cell Height | Use Case |
|--------|-----------|-------------|----------|
| 1 | ±2500 km | ±5000 km | Country |
| 2 | ±630 km | ±1250 km | Large region |
| 3 | ±78 km | ±156 km | City |
| 4 | ±20 km | ±39 km | District |
| 5 | ±2.4 km | ±4.9 km | Neighborhood |
| 6 | ±610 m | ±1.2 km | Street |
| 7 | ±76 m | ±153 m | Building |
| 8 | ±19 m | ±38 m | House |
| 9 | ±2.4 m | ±4.8 m | Room |

**Default precision**: 9 characters (~5m accuracy) for most use cases

### Geohash Hierarchy

Geohashes form a natural tree:
```
u           (Root cell covering much of Europe)
├── u4      (Germany/Poland region)
│   ├── u4p (Berlin area)
│   │   ├── u4pr (Central Berlin)
│   │   │   ├── u4pru (Berlin TV Tower area)
│   │   │   │   └── u4pruydqq (Specific 5m cell)
```

### Neighbor Cells

For proximity queries, we need to check neighboring cells:
- Each geohash has 8 neighbors (N, NE, E, SE, S, SW, W, NW)
- Proximity query: check center cell + neighbors
- Ensures we don't miss objects just across cell boundary

## Geohash Utilities

### encode(lat, lng, precision)

Convert coordinates to geohash:
```typescript
import { encode } from '@cube/space.core/spatial/geohash.js';

const hash = encode(52.520007, 13.404954, 9);
// Returns: 'u4pruydqq'
```

### decode(geohash)

Convert geohash to coordinates:
```typescript
import { decode } from '@cube/space.core/spatial/geohash.js';

const {lat, lng, error} = decode('u4pruydqq');
// Returns: {lat: 52.520007, lng: 13.404954, error: {lat: ±0.0024, lng: ±0.0048}}
```

### neighbors(geohash)

Get all 8 neighboring cells:
```typescript
import { neighbors } from '@cube/space.core/spatial/geohash.js';

const adjacent = neighbors('u4pruydq');
// Returns: {n: 'u4pruydw', ne: 'u4pruydx', e: 'u4pruydz', ...}
```

## Spatial Query Strategies

### Radius Query

1. Convert center lat/lng to geohash at appropriate precision
2. Calculate which precision level covers the radius
3. Find LocationNode for that cell
4. Query reverse map for all objects in cell
5. If needed, expand to neighbor cells
6. Filter results by exact distance

```typescript
async queryRadius(center: {lat, lng}, radiusMeters: number): Promise<SHA256Hash[]> {
    // 1. Determine precision for radius
    const precision = this.selectPrecisionForRadius(radiusMeters);

    // 2. Encode center
    const centerHash = encode(center.lat, center.lng, precision);

    // 3. Get candidate cells (center + neighbors if radius large)
    const cells = radiusMeters > this.cellWidth(precision)
        ? [centerHash, ...Object.values(neighbors(centerHash))]
        : [centerHash];

    // 4. Query each cell
    const allObjects = new Set<SHA256Hash>();
    for (const cell of cells) {
        const node = await this.findLocationNode(cell);
        if (node) {
            const objects = await getReverseMap(node.hash, 'CubeObject');
            objects.forEach(obj => allObjects.add(obj.referencingHash));
        }
    }

    // 5. Filter by exact distance
    return this.filterByDistance(Array.from(allObjects), center, radiusMeters);
}
```

### Bounding Box Query

1. Find geohash cells that overlap the bounding box
2. Query all those cells
3. Filter results to exact bounds

```typescript
async queryBounds(minLat, maxLat, minLng, maxLng): Promise<SHA256Hash[]> {
    // 1. Find all geohash cells in bounds
    const cells = this.findCellsInBounds(minLat, maxLat, minLng, maxLng);

    // 2. Query each cell
    const allObjects = new Set<SHA256Hash>();
    for (const cell of cells) {
        const node = await this.findLocationNode(cell);
        if (node) {
            const objects = await getReverseMap(node.hash, 'CubeObject');
            objects.forEach(obj => allObjects.add(obj.referencingHash));
        }
    }

    return Array.from(allObjects);
}
```

## Building space.core

```bash
npm install     # Installs devDependencies only
npm run build   # Compiles TypeScript using ./packages/* for types
npm run watch   # Watch mode for development
npm test        # Build and run tests
npm run clean   # Clean generated files
```

**Output**: Compiled to `dist/` directory

## Consuming space.core

Projects use space.core via workspace reference:

```json
// cube.core/package.json
{
  "dependencies": {
    "@cube/space.core": "file:../space.core",
    "@refinio/one.core": "file:./packages/one.core",
    "@refinio/one.models": "file:./packages/one.models"
  }
}
```

At runtime:
- cube.core loads its own one.core/one.models
- space.core uses those instances (single instance across app)

## Standalone Usage

space.core can be used independently without cube.core:

```typescript
import { LocationDimension } from '@cube/space.core';
import { initInstance, storeUnversionedObject } from '@refinio/one.core';

// Initialize ONE.core
await initInstance({ /* ... */ });

// Create location dimension
const spaceDim = new LocationDimension();
await spaceDim.init();

// Index objects
const photo = await storeUnversionedObject({
    $type$: 'Photo',
    filename: 'berlin.jpg'
});
await spaceDim.indexLocation(photo.hash, {
    lat: 52.520007,
    lng: 13.404954,
    label: 'Berlin'
});

// Query nearby
const nearby = await spaceDim.queryRadius({lat: 52.52, lng: 13.405}, 1000);
```

## Performance Characteristics

### Indexing
- **Time Complexity**: O(1) - direct geohash encoding and storage
- **Space**: O(k) where k = unique geohash cells used

### Radius Queries
- **Time Complexity**: O(c + n) where c = cells checked, n = objects found
- **Optimization**: Precision selection minimizes c
- **Best Case**: Single cell check for small radius
- **Worst Case**: 9 cells (center + 8 neighbors) for large radius

### Bounding Box Queries
- **Time Complexity**: O(m × n) where m = cells in bounds, n = avg objects per cell
- **Optimization**: Use coarser precision for large bounding boxes

## Engineering Principles

From ~/.claude/CLAUDE.md:
- **No fallbacks**: Fail fast on invalid lat/lng (must be in valid ranges)
- **No delays**: Direct geohash operations, no artificial delays
- **Use what you have**: Use geohash patterns from one.geomatching.replicant
- **Fix, do not mitigate**: If location invalid, throw clear error
- **SHA256Hash branded types**: Type-safe location references

## Version Synchronization

All packages use synchronized versions:

```
Current versions:
- @refinio/one.core:   0.6.1-beta-3
- @refinio/one.models: 14.1.0-beta-5
```

When updating:
1. Update space.core/packages/ symlinks
2. Update all dependent packages (cube.core, matching.core)
3. Test across all packages

## Related Documentation

- `../cube.core/CLAUDE.md` - Main datacube architecture
- `../time.core/CLAUDE.md` - Time dimension patterns
- `../someone.core/CLAUDE.md` - Person dimension patterns
- `../../specs/001-cube/data-model.md` - Entity relationships
- `../../specs/001-cube/research.md` - Geohash decisions

## Future Enhancements

### Planned Features
- **Polygon queries**: Find objects within arbitrary polygons
- **Multi-point queries**: Closest to any of N points
- **Administrative boundaries**: City/state/country level queries
- **Elevation support**: 3D geohash with altitude
- **Movement tracking**: Path/trajectory indexing

### Extensibility
- Custom precision policies per use case
- Alternative spatial indexing (S2, H3)
- Geofencing support
- Distance calculations (haversine, vincenty)


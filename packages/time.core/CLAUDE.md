# CLAUDE.md

This file provides guidance to Claude Code when working with time.core.

## Overview

**time.core** is a platform-agnostic temporal dimension package providing sparse tree indexing for time-based queries. Part of the cube datacube ecosystem, it implements the "when" dimension using a five-level hierarchical tree (year/day/hour/second/millisecond).

## Architecture: Build-Time vs Runtime Dependencies

### Key Principle

time.core imports from `@refinio/one.core` and `@refinio/one.models` at **build-time only**. Consuming projects supply these dependencies at **runtime**.

```
BUILD TIME (TypeScript compilation):
  time.core/tsconfig.json → @refinio/* resolves to ./packages/*
  → TypeScript compiles successfully using local types

RUNTIME:
  cube.core imports time.core
  → cube.core's one.core/one.models instances are used
  → Single runtime instance (no duplicates)
```

### Directory Structure

```
time.core/
├── packages/              # Build-time only (symlinks, NOT included in runtime)
│   ├── one.core/          # @refinio/one.core@0.6.1-beta-3 (symlink)
│   └── one.models/        # @refinio/one.models@14.1.0-beta-5 (symlink)
├── src/
│   ├── recipes/           # ONE recipes
│   │   ├── TimeNodeRecipe.ts
│   │   ├── TimeDimensionValueRecipe.ts
│   │   └── index.ts
│   ├── types/             # Type definitions
│   │   └── TimeTypes.ts
│   ├── sparse-tree/       # Tree implementation
│   │   ├── TimeNode.ts
│   │   └── TimeIndex.ts
│   ├── TimeDimension.ts   # Main dimension API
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

### TimeNode

Sparse tree node representing a time period at varying granularity:

**Recipe** (see `src/recipes/TimeNodeRecipe.ts`):
- **year**: Required, identifies year (e.g., 2025)
- **day**: Optional, day of year (1-366)
- **hour**: Optional, hour (0-23)
- **second**: Optional, second (0-59)
- **millisecond**: Optional, millisecond (0-999)
- **parentHash**: Parent node hash (null for root year nodes)
- **level**: Tree level (0=year, 1=day, 2=hour, 3=second, 4=ms)

**Sparsity**: Only nodes with actual data are created. If no objects exist for 2025-day-100, that node doesn't exist.

**Storage**: Unversioned ONE objects (temporal structure is immutable)

### TimeDimension

Main API for temporal indexing and queries:

**Usage Pattern** (in consuming apps):
```typescript
import { TimeDimension } from '@cube/time.core';

const timeDim = new TimeDimension();
await timeDim.init();

// Index object with timestamp
await timeDim.indexTimestamp(objectHash, Date.now());

// Query time range
const recentObjects = await timeDim.queryRange(
    new Date('2025-10-01'),
    new Date('2025-10-28')
);
```

**Methods**:
- `init()` - Initialize dimension (register recipes)
- `indexTimestamp(objectHash, timestamp)` - Index object at timestamp
- `queryRange(start, end)` - Find all objects in time range
- `queryTimestamp(exactTime)` - Find objects at exact timestamp
- `findOrCreateTimeNode(timeSpec)` - Get or create node at granularity
- `queryTimeRange(start, end, granularity)` - Optimize by tree level

### TimeDimensionValue

DimensionValue specialization for time:

**Recipe** (see `src/recipes/TimeDimensionValueRecipe.ts`):
- **dimensionHash**: Hash of the "when" Dimension
- **timestamp**: Unix timestamp in milliseconds
- **timeNodeHash**: Leaf TimeNode this timestamp maps to
- **isoString**: ISO 8601 string for human readability (optional)

**Storage**: Versioned ONE objects (inherits from DimensionValue)

### TimeIndex

Helper for sparse tree operations:

**Methods**:
- `findTimeNodeInRange(start, end)` - Collect all nodes in range
- `createReverseMapEntry(nodeHash, objectHash)` - Link node to object
- `getReverseMap(nodeHash)` - Get all objects at this time
- `selectGranularity(start, end)` - Choose optimal tree level for query

## Sparse Tree Concepts

### Five-Level Hierarchy

```
Year Node (2025)
├── Day Node (2025, day 301)
│   ├── Hour Node (2025, day 301, hour 10)
│   │   ├── Second Node (2025, day 301, hour 10, second 30)
│   │   │   └── Millisecond Node (2025, day 301, hour 10, second 30, ms 500)
```

### Sparse Creation

Nodes are created **only when data exists**:
- If no objects exist for 2025-day-100, no node is created
- Parent nodes are created recursively when leaf nodes are added
- Empty time periods consume zero storage

### Query Optimization

Range queries can operate at different granularity levels:
- Query last year → traverse year nodes only
- Query last hour → traverse hour/second/ms nodes
- Granularity parameter optimizes tree traversal depth

### Reverse Maps

Each TimeNode has reverse map to CubeObjects:
```
reverse-maps/[timeNodeHash].H.to.CubeObject
Contains: cubeObjectHash,cubeObjectIdHash,cubeObjectHash
```

This enables efficient "find all objects at this time" queries.

## Building time.core

```bash
npm install     # Installs devDependencies only
npm run build   # Compiles TypeScript using ./packages/* for types
npm run watch   # Watch mode for development
npm test        # Build and run tests
npm run clean   # Clean generated files
```

**Output**: Compiled to `dist/` directory

## Consuming time.core

Projects use time.core via workspace reference:

```json
// cube.core/package.json
{
  "dependencies": {
    "@cube/time.core": "file:../time.core",
    "@refinio/one.core": "file:./packages/one.core",
    "@refinio/one.models": "file:./packages/one.models"
  }
}
```

At runtime:
- cube.core loads its own one.core/one.models
- time.core uses those instances (single instance across app)

## Standalone Usage

time.core can be used independently without cube.core:

```typescript
import { TimeDimension } from '@cube/time.core';
import { initInstance, storeUnversionedObject } from '@refinio/one.core';

// Initialize ONE.core
await initInstance({ /* ... */ });

// Create time dimension
const timeDim = new TimeDimension();
await timeDim.init();

// Index objects
const obj = await storeUnversionedObject({
    $type$: 'LogEntry',
    message: 'System started'
});
await timeDim.indexTimestamp(obj.hash, Date.now());

// Query
const last24Hours = await timeDim.queryRange(
    new Date(Date.now() - 24 * 60 * 60 * 1000),
    new Date()
);
```

## Time Zone Handling

Time storage uses **Unix timestamps** (UTC):
- All timestamps stored as milliseconds since epoch
- No timezone information in storage layer
- ISO 8601 strings include timezone for display
- Query times are converted to UTC internally

**Best Practice**: Store in UTC, convert to local time at display layer

## Performance Characteristics

### Indexing
- **Time Complexity**: O(log n) per level = O(5) = O(1) constant time
- **Space**: O(k) where k = unique time nodes created

### Range Queries
- **Time Complexity**: O(m + n) where m = nodes traversed, n = objects found
- **Optimization**: Granularity selection reduces m significantly
- **Example**: Query last year at year-level = single node traversal

### Sparse Tree Benefits
- No storage for empty time periods
- Efficient range queries at any granularity
- Natural hierarchical organization
- Scales to millions of objects

## Engineering Principles

From ~/.claude/CLAUDE.md:
- **No fallbacks**: Fail fast and throw - fix problems, don't mitigate
- **No delays**: Operations should be immediate or properly async
- **Use what you have**: Reuse one.core primitives (storeUnversionedObject, reverse maps)
- **Fix, do not mitigate**: Understand before implementing
- **SHA256Hash branded types**: Strings with type safety from one.core

## Version Synchronization

All packages use synchronized versions:

```
Current versions:
- @refinio/one.core:   0.6.1-beta-3
- @refinio/one.models: 14.1.0-beta-5
```

When updating:
1. Update time.core/packages/ symlinks
2. Update all dependent packages (cube.core, matching.core)
3. Test across all packages

## Related Documentation

- `../cube.core/CLAUDE.md` - Main datacube architecture
- `../someone.core/CLAUDE.md` - Person dimension patterns
- `../space.core/CLAUDE.md` - Spatial dimension patterns
- `../../specs/001-cube/data-model.md` - Entity relationships
- `../../specs/001-cube/research.md` - Technical decisions

## Future Enhancements

### Planned Features
- **Time zone support**: Store timezone info with timestamps
- **Recurring patterns**: Detect and optimize recurring events
- **Time-based aggregations**: Sum/average over time periods
- **Calendar integration**: Month/week/quarter nodes
- **Historical versioning**: Track object changes over time

### Extensibility
- Custom time resolutions (microseconds, weeks, months)
- Alternative calendar systems (lunar, fiscal years)
- Time-based retention policies
- Temporal relations (before/after/during)


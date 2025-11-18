# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

**cube.core** is the main orchestration package for the Cube multidimensional datacube system. It provides dimensional storage, query execution, and query result persistence. It coordinates dimension packages (time.core, someone.core, space.core) to enable unified multidimensional queries.

**Current Status**: Foundation implementation focused on query result storage (spec 002). The architecture supports full dimensional querying, but some advanced features (QueryBuilder, CustomDimensionManager, cost-based query optimization) are documented but not yet implemented.

## Architecture: Build-Time vs Runtime Dependencies

### Key Principle

cube.core imports from `@refinio/one.core`, `@refinio/one.models`, and dimension packages at **build-time only**. Consuming projects supply these dependencies at **runtime**.

```
BUILD TIME (TypeScript compilation):
  cube.core/tsconfig.json:
    → @refinio/* resolves to ./packages/*
    → @cube/time.core resolves to ../time.core/src
    → @cube/someone.core resolves to ../someone.core/src
    → @cube/space.core resolves to ../space.core/src
  → TypeScript compiles successfully using local types

RUNTIME:
  Application imports cube.core
  → Application's one.core/one.models instances are used
  → Application's dimension package instances are used
  → Single runtime instance across entire app
```

### Directory Structure

```
cube.core/
├── packages/              # Build-time only (symlinks, NOT included in runtime)
│   ├── one.core/          # @refinio/one.core@0.6.1-beta-3 (symlink to ../../one.core)
│   └── one.models/        # @refinio/one.models@14.1.0-beta-5 (symlink to ../../one.models)
├── src/
│   ├── recipes/           # ONE recipes (IMPLEMENTED)
│   │   ├── CubeObjectRecipe.ts
│   │   ├── DimensionRecipe.ts
│   │   ├── DimensionValueRecipe.ts
│   │   ├── QueryResultRecipe.ts
│   │   └── index.ts
│   ├── types/             # Type definitions (IMPLEMENTED)
│   │   └── CubeTypes.ts
│   ├── storage/           # Storage layer (PARTIALLY IMPLEMENTED)
│   │   ├── CubeStorage.ts          # Main orchestrator - IMPLEMENTED
│   │   └── QueryResultStorage.ts   # Query result persistence - IMPLEMENTED
│   ├── query/             # Query engine (NOT YET IMPLEMENTED)
│   │   ├── QueryBuilder.ts         # TODO
│   │   ├── QueryExecutor.ts        # TODO
│   │   └── operators/              # TODO
│   │       ├── EqualsOperator.ts
│   │       ├── RangeOperator.ts
│   │       └── ProximityOperator.ts
│   ├── dimensions/        # Dimension management (NOT YET IMPLEMENTED)
│   │   ├── DimensionRegistry.ts    # TODO
│   │   └── CustomDimensionManager.ts # TODO
│   └── index.ts           # Public exports
├── test/                  # Tests (NOT YET IMPLEMENTED)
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
  // NO @refinio/one.core, @refinio/one.models, or dimension packages
  // Consuming projects supply these at runtime
}
```

### TypeScript Resolution

**tsconfig.json**:
```json
{
  "paths": {
    "@refinio/*": ["./packages/*"],
    "@cube/time.core": ["../time.core/src"],
    "@cube/someone.core": ["../someone.core/src"],
    "@cube/space.core": ["../space.core/src"]
  }
}
```

## Core Components

### CubeStorage

Main storage and query interface:

**Usage Pattern** (in consuming apps):
```typescript
import { CubeStorage } from '@cube/cube.core';
import { TimeDimension } from '@cube/time.core';
import { PersonDimension } from '@cube/someone.core';
import { LocationDimension } from '@cube/space.core';

// Initialize dimensions
const timeDim = new TimeDimension();
const personDim = new PersonDimension(leuteModel);
const spaceDim = new LocationDimension();

// Create cube storage
const cube = new CubeStorage({
    dimensions: {
        when: timeDim,
        who: personDim,
        where: spaceDim
    }
});

await cube.init();

// Store object with dimensions
await cube.store(objectHash, {
    when: Date.now(),
    who: currentPerson.idHash,
    where: {lat: 52.52, lng: 13.405}
});

// Query by multiple dimensions
const results = await cube.query({
    who: {
        operator: 'equals',
        value: currentPerson.idHash
    },
    when: {
        operator: 'range',
        start: lastWeek,
        end: now
    },
    where: {
        operator: 'proximity',
        center: {lat: 52.52, lng: 13.405},
        radiusMeters: 5000
    }
});
```

**Methods**:
- `init()` - Initialize cube (register recipes, initialize dimensions)
- `store(objectHash, dimensions)` - Store object with dimensional metadata
- `storeWithContext(objectHash, autoCapture)` - Store with automatic metadata capture
- `storeBatch(objects[])` - Bulk storage for efficiency
- `query(criteria)` - Execute multi-dimensional query
- `queryByDimension(name, criteria)` - Single-dimension query
- `registerDimension(name, dataType)` - Register custom dimension
- `listAll()` - List all stored objects (debugging)

### CubeObject

Core entity associating a ONE object with dimensional metadata:

**Recipe** (see `src/recipes/CubeObjectRecipe.ts`):
- **oneObjectHash**: SHA256Hash - the "what" (the data object)
- **dimensionValues**: Array of DimensionValue hashes
- **created**: Unix timestamp when cube entry created
- **creator**: Person who created entry (optional)

**Storage**: Versioned ONE object (ID = oneObjectHash)

**Reverse Maps**: Created for each dimensionValue → CubeObject

### Dimension

Defines a dimension (standard or custom):

**Recipe** (see `src/recipes/DimensionRecipe.ts`):
- **name**: Dimension name (e.g., "who", "where", "when", "project")
- **dataType**: 'string' | 'number' | 'boolean' | 'hash' | 'object'
- **standard**: True for who/where/when, false for custom
- **shared**: Whether dimension syncs via CHUM
- **packageName**: Package providing dimension (e.g., "someone.core")

**Storage**: Unversioned ONE object (immutable definitions)

### DimensionValue

Stores a specific value for a dimension:

**Recipe** (see `src/recipes/DimensionValueRecipe.ts`):
- **dimensionHash**: Which dimension this value belongs to
- **value**: The actual dimension value
- **valueHash**: If value is complex, its content hash
- **created**: When value was created

**Storage**: Versioned ONE object (ID = dimensionHash + value)

## Query Engine

### QueryBuilder

Fluent API for building multi-dimensional queries:

```typescript
import { QueryBuilder } from '@cube/cube.core/query/QueryBuilder.js';

const query = new QueryBuilder()
    .dimension('who').equals(personId)
    .dimension('when').range(startDate, endDate)
    .dimension('where').proximity({lat, lng}, 1000)
    .build();

const results = await cube.query(query);
```

### QueryExecutor

Cost-based query execution engine:

**Strategy**:
1. **Analyze query**: Estimate result set size for each criterion
2. **Order by selectivity**: Run most selective query first
3. **Progressive filtering**: Filter candidates with remaining criteria
4. **Load objects**: Fetch full CubeObjects from result hashes

**Cost Estimation**:
- **Person queries**: Very selective (~100 objects per person)
- **Location queries**: Depends on geohash precision
- **Time queries**: Depends on time span
- **Custom dimensions**: Estimated based on known cardinality

```typescript
class QueryExecutor {
    async execute(query: Query): Promise<CubeObject[]> {
        // 1. Estimate costs
        const costs = await this.estimateCosts(query.criteria);

        // 2. Order by selectivity (lowest cost first)
        const ordered = this.orderBySelectivity(costs);

        // 3. Execute most selective query
        let candidates = await this.executeFirst(ordered[0]);

        // 4. Progressive refinement
        for (let i = 1; i < ordered.length; i++) {
            candidates = await this.filterCandidates(
                candidates,
                ordered[i]
            );

            // Early termination
            if (candidates.length === 0) break;
        }

        // 5. Load full objects
        return this.loadObjects(candidates);
    }
}
```

### Query Operators

**EqualsOperator** (exact match):
```typescript
{ operator: 'equals', value: 'someValue' }
```

**RangeOperator** (numeric/time ranges):
```typescript
{ operator: 'range', start: 100, end: 200 }
{ operator: 'range', start: startDate, end: endDate }
```

**ProximityOperator** (spatial queries):
```typescript
{ operator: 'proximity', center: {lat, lng}, radiusMeters: 1000 }
```

**ContainsOperator** (substring/array membership):
```typescript
{ operator: 'contains', value: 'substring' }
```

**WildcardOperator** (pattern matching):
```typescript
{ operator: 'wildcard', pattern: 'project-*' }
```

## Dimension Registry

### DimensionRegistry

Tracks all available dimensions:

```typescript
class DimensionRegistry {
    private dimensions = new Map<string, DimensionInstance>();

    registerDimension(name: string, instance: DimensionInstance): void {
        this.dimensions.set(name, instance);
    }

    getDimension(name: string): DimensionInstance | undefined {
        return this.dimensions.get(name);
    }

    listDimensions(): string[] {
        return Array.from(this.dimensions.keys());
    }
}
```

**Standard Dimensions**:
- **when**: TimeDimension from time.core
- **who**: PersonDimension from someone.core
- **where**: LocationDimension from space.core

**Custom Dimensions**: Registered at runtime via `registerDimension()`

### CustomDimensionManager

Manages custom business logic dimensions:

```typescript
class CustomDimensionManager {
    async registerDimension(name: string, dataType: string): Promise<SHA256Hash<Dimension>> {
        // 1. Create Dimension object
        const dimension = {
            $type$: 'Dimension',
            name,
            dataType,
            standard: false,
            shared: false  // Don't sync by default
        };

        // 2. Store as ONE object
        const result = await storeUnversionedObject(dimension);

        // 3. Register in local registry
        this.registry.set(name, result.hash);

        return result.hash;
    }

    async createValue(dimensionHash: SHA256Hash<Dimension>, value: any): Promise<SHA256Hash<DimensionValue>> {
        const dimension = await getObject(dimensionHash);

        // Validate value type matches dimension.dataType
        this.validateType(value, dimension.dataType);

        const dimValue = {
            $type$: 'DimensionValue',
            dimensionHash,
            value,
            created: Date.now()
        };

        const result = await storeVersionedObject(dimValue);
        return result.hash;
    }
}
```

## Storage Integration

### Dimensional Storage Flow

```
1. User calls: cube.store(objectHash, {when, who, where})
2. CubeStorage.store():
   a. For each dimension:
      - Get dimension instance from registry
      - Call dimension.indexTimestamp() / indexPerson() / indexLocation()
      - Create DimensionValue
   b. Create CubeObject with all dimensionValue hashes
   c. Store CubeObject as versioned ONE object
   d. For each dimensionValue:
      - Create reverse map: dimensionValue → CubeObject
3. Result: Object is now queryable by any dimension
```

### Automatic Metadata Capture

CubeStorage can automatically capture certain dimensions:

```typescript
// Explicit dimensions
await cube.store(objectHash, {
    when: Date.now(),
    who: specificPersonId,
    where: {lat, lng}
});

// Automatic capture
await cube.storeWithContext(objectHash, {
    autoCapture: ['when', 'who']  // Captures current time and authenticated person
});
```

## CHUM Sync Configuration

### Object Filtering

Control which dimensional metadata syncs:

```typescript
await startChumSync({
    connection: websocket,
    localPersonId: localPerson,
    remotePersonId: remotePerson,
    chumName: 'CubeDimensions',
    objectFilter: async (hash, type) => {
        // Standard dimensions sync
        if (type === 'CubeObject' ||
            type === 'DimensionValue' ||
            type === 'TimeNode' ||
            type === 'LocationNode') {
            return true;
        }

        // Custom dimensions: check if shared
        if (type === 'Dimension') {
            const dim = await getObject(hash);
            return dim.shared === true;
        }

        return false;
    }
});
```

**Default Behavior**:
- Standard dimensions (who/where/when) sync
- Custom dimensions don't sync (unless marked `shared: true`)

### setSyncPolicy

Control sync per custom dimension:

```typescript
await cube.setSyncPolicy('project', true);  // Enable sync for "project" dimension
await cube.setSyncPolicy('internal-id', false);  // Keep private
```

## Building cube.core

```bash
npm install     # Installs devDependencies only
npm run build   # Compiles TypeScript using ./packages/* for types
npm run watch   # Watch mode for development
npm test        # Build and run unit tests
npm run test:integration  # Integration tests
npm run clean   # Clean generated files
```

**Output**: Compiled to `dist/` directory

## Consuming cube.core

Applications use cube.core via workspace reference:

```json
// application/package.json
{
  "dependencies": {
    "@cube/cube.core": "file:../packages/cube.core",
    "@cube/time.core": "file:../packages/time.core",
    "@cube/someone.core": "file:../packages/someone.core",
    "@cube/space.core": "file:../packages/space.core",
    "@refinio/one.core": "file:../packages/one.core",
    "@refinio/one.models": "file:../packages/one.models"
  }
}
```

At runtime:
- Application loads its own one.core/one.models
- All cube packages use those instances
- Single instance across entire app

## Performance Characteristics

### Storage
- **Time Complexity**: O(d) where d = number of dimensions
- **Space**: O(1) per object + O(d) per CubeObject

### Queries
- **Time Complexity**: O(n1 + n2 + ... + nd) where ni = objects matching dimension i
- **Optimization**: Cost-based execution runs most selective query first
- **Best Case**: O(n) where n = final result set size
- **Worst Case**: O(n1 × d) if first dimension not selective

### Multi-Dimensional Queries
Query performance depends on selectivity order:
- Good: Person (100 objects) → Time (50 objects) → Location (10 objects) = 10 results
- Bad: Time (10,000 objects) → Location (5,000 objects) → Person (10 objects) = 10 results

Cost-based executor automatically chooses good order.

## Engineering Principles

From ~/.claude/CLAUDE.md:
- **No fallbacks**: Fail fast on invalid dimensions or queries
- **No delays**: Direct operations, no artificial delays
- **Use what you have**: Reuse dimension packages, don't reinvent
- **Fix, do not mitigate**: If dimension not found, throw clear error
- **SHA256Hash branded types**: Type-safe references throughout

## Version Synchronization

All packages use synchronized versions:

```
Current versions:
- @refinio/one.core:   0.6.1-beta-3
- @refinio/one.models: 14.1.0-beta-5
- @cube/time.core:     0.1.0
- @cube/someone.core:  0.1.0
- @cube/space.core:    0.1.0
```

When updating:
1. Update cube.core/packages/ symlinks
2. Update dimension package references
3. Test integration across all packages

## Related Documentation

- `../time.core/CLAUDE.md` - Time dimension implementation
- `../someone.core/CLAUDE.md` - Person dimension implementation
- `../space.core/CLAUDE.md` - Spatial dimension implementation
- `../matching.core/CLAUDE.md` - Demand/supply matching
- `../../specs/001-cube/data-model.md` - Complete data model
- `../../specs/001-cube/research.md` - Technical decisions
- `../../specs/001-cube/quickstart.md` - Usage examples

## Future Enhancements

### Planned Features
- **Query plan caching**: Cache and reuse cost estimates
- **Index statistics**: Track dimension cardinality for better cost estimation
- **Parallel query execution**: Run independent dimension queries in parallel
- **Result streaming**: Stream large result sets
- **Aggregate queries**: Count/sum/average by dimension
- **Dimension hierarchies**: Parent/child dimension relationships

### Extensibility
- Pluggable query operators
- Custom cost estimation strategies
- Query optimization hints API
- Result transformers and projections


## Architectural Alignment with ONE.core (January 2025)

### Core Principle: Operational Indexing, Not Data Duplication

**cube.core provides efficient lookup INTO one.core's DAG, not replacing it.**

```
┌──────────────────────────────────────────────┐
│  cube.core (Operational Layer)              │
│  - CubeObject (pointers + metadata)         │
│  - DimensionValue (index metadata)          │
│  - QueryResult (query cache)                │
│                                              │
│  Purpose: Multi-dimensional query performance│
└──────────────┬───────────────────────────────┘
               │ Points to (via SHA256Hash)
┌──────────────▼───────────────────────────────┐
│  one.core (Foundational Layer)              │
│  - DAG structure                             │
│  - Automatic reverse maps                    │
│  - Versioned objects                         │
│  - Content-addressed storage                 │
│                                              │
│  Purpose: Source of truth, graph integrity   │
└──────────────────────────────────────────────┘
```

### Data Separation

**Foundational Data** (one.core):
- Application objects (Person, Message, Topic, Assembly, etc.)
- Business data and relationships
- Immutable version history
- Automatic reverse maps on references

**Operational Data** (cube.core):
- Performance-motivated indices
- Query result caches
- Dimensional metadata for queries
- **NO duplication of foundational data**

### Recipe Architecture: Leveraging ONE.core Reverse Maps

As of January 2025, all cube.core recipes use proper ONE.core reference types:

**CubeObjectRecipe** (cube.core/src/recipes/CubeObjectRecipe.ts):
```typescript
{
    itemprop: 'oneObjectHash',
    itemtype: {
        type: 'referenceToObj',  // ✅ Creates reverse map
        allowedTypes: new Set(['*'])  // Any ONE object
    }
},
{
    itemprop: 'dimensionValues',
    itemtype: {
        type: 'array',
        item: {
            type: 'referenceToObj',  // ✅ Creates reverse map
            allowedTypes: new Set(['DimensionValue'])
        }
    }
}
```

**Benefits**:
- Automatic reverse maps: `DimensionValue → CubeObject[]`
- Type validation by ONE.core
- Graph integrity guarantees
- CHUM sync of dimensional relationships

### Dimension Implementation Patterns

#### Pattern 1: Simple Dimensions (Use Reverse Maps)

For simple dimensions, leverage ONE.core reverse maps directly:

**Example**: `examples/SimpleDimension.ts`
```typescript
// Query using ONE.core reverse maps
async query(criterion: DimensionCriterion): Promise<SHA256Hash[]> {
    // 1. Get all DimensionValues for this dimension
    const allDimValues = await getAllEntries(
        this.dimensionHash,
        'DimensionValue',
        'dimensionHash'
    );

    // 2. Filter by criterion
    const matching = allDimValues.filter(/* ... */);

    // 3. Use reverse map: DimensionValue → CubeObject
    const cubeObjects = await getAllEntries(
        dimValueHash,
        'CubeObject',
        'dimensionValues'
    );
}
```

**When to use**: Simple lookups, direct value matching.

#### Pattern 2: Specialized Indexing (Custom Implementation)

For complex queries, use specialized indexing:

**time.core/TimeDimension**:
- Sparse temporal tree for time-range queries
- Optimized for O(log n) range lookups
- Pre-computed time hierarchies

**AssemblyDimension** (in lama.core):
- Keyword-based indexing for supply/demand matching
- In-memory maps for fast keyword lookups
- Wildcard pattern matching

**When to use**: Complex queries (ranges, keywords, proximity), performance-critical paths.

### Query Result Loading

`CubeStorage.query()` now loads actual CubeObject data:

```typescript
// Load actual CubeObjects from hashes
const objects: CubeObject[] = [];
for (const hash of resultHashes) {
    const cubeObject = await getObject(hash);
    if (cubeObject?.$type$ === 'CubeObject') {
        objects.push(cubeObject as CubeObject);
    }
}

return {
    objects,  // ✅ Returns actual objects, not just count
    count: objects.length,
    executionTimeMs
};
```

### Key Principles

1. **No Data Duplication**: cube.core stores only pointers (SHA256Hash) and index metadata
2. **ONE.core is Source of Truth**: All foundational data lives in one.core DAG
3. **Reverse Maps Over Manual Indices**: Use ONE.core reverse maps when possible
4. **Specialized Indexing When Needed**: For complex queries, implement custom indices
5. **Type Safety**: Use branded SHA256Hash types throughout

### Migration from Manual Indices to Reverse Maps

Old pattern (manual indexing):
```typescript
class OldDimension {
    private index: Map<string, Set<SHA256Hash>> = new Map();

    async index(objectHash, value) {
        if (!this.index.has(value)) {
            this.index.set(value, new Set());
        }
        this.index.get(value).add(objectHash);
    }

    async query(value) {
        return Array.from(this.index.get(value) || []);
    }
}
```

New pattern (using reverse maps):
```typescript
class NewDimension {
    async index(objectHash, value) {
        // Create DimensionValue (automatic reverse map)
        const dimValue = await storeVersionedObject({
            $type$: 'DimensionValue',
            dimensionHash: this.dimensionHash,
            value
        });
        return dimValue.hash;
    }

    async query(value) {
        // Use ONE.core reverse maps
        const dimValues = await getAllEntries(/*...*/);
        const cubeObjects = await getAllEntries(/*...*/);
        return cubeObjects;
    }
}
```

### Reference Implementations

- **SimpleDimension** (`examples/SimpleDimension.ts`): Pure reverse map approach
- **TimeDimension** (`../time.core/src/TimeDimension.ts`): Specialized temporal indexing
- **AssemblyDimension** (lama.core): Keyword-based indexing

See `ARCHITECTURAL-AUDIT.md` for complete analysis and optimization details.


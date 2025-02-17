# ONE Core Utility Toolbox

## Core Utilities Overview

The `one.core` library provides a rich set of utilities for building robust, type-safe applications. These utilities are organized into several categories:

### Type System & Safety

- **type-checks.ts** - Core type checking system
  - SHA256Hash and SHA256IdHash type definitions
  - Runtime type validation
  - Generic type helpers
  - Type guards for ONE objects

- **type-checks-basic.ts** - Fundamental type checks
  - Basic JavaScript type validation
  - Primitive type guards
  - Common type predicates

### Object Manipulation

- **object.ts** - Object handling utilities
  - Object hash calculation
  - Readonly object tracking
  - Microdata conversion
  - Object type extraction

- **clone-object.ts** & **clone-one-object.ts** - Deep cloning
  - Generic object cloning
  - ONE-specific object cloning
  - Metadata preservation
  - Reference handling

- **deep-freeze.ts** - Immutability helpers
  - Recursive object freezing
  - Immutable data structures
  - Readonly type enforcement

### Data Structures

- **array.ts** & **array-reverse-iterator.ts**
  - Array manipulation utilities
  - Reverse iteration support
  - Array type helpers

- **map.ts** & **lru-map.ts**
  - Map utilities
  - LRU cache implementation
  - Type-safe map operations

- **queue.ts**
  - Queue data structure
  - FIFO operations
  - Async queue support

### Asynchronous Programming

- **promise.ts** - Promise utilities
  - Promise chain helpers
  - Error handling
  - Timeout management

- **promise-deadlock-detection.ts**
  - Deadlock detection
  - Promise chain monitoring
  - Circular dependency detection

- **semaphore.ts**
  - Concurrency control
  - Resource limiting
  - Async operation coordination

### Event Handling

- **one-event-source.ts**
  - Event source implementation
  - Event emission
  - Subscription management

### Object Traversal & Analysis

- **iterate-objects.ts**
  - Object graph traversal
  - Recursive iteration
  - Reference tracking

- **iterate-objects-merge.ts**
  - Object merging strategies
  - Conflict resolution
  - Deep merge support

- **iterate-objects-sync.ts**
  - Synchronization utilities
  - State reconciliation
  - Consistency management

### Storage & Serialization

- **storage-checks.ts**
  - Storage validation
  - Integrity checks
  - Permission verification

- **sorted-stringify.ts**
  - Deterministic JSON serialization
  - Sorted key ordering
  - Consistent hashing support

### Binary Data Handling

- **arraybuffer-to-and-from-base64.ts**
  - Base64 encoding/decoding
  - Binary data conversion
  - Buffer manipulation

- **arraybuffer-to-and-from-hex-string.ts**
  - Hex string conversion
  - Binary data formatting
  - Buffer utilities

### Recipe System

- **recipe-checks.ts**
  - Recipe validation
  - Schema checking
  - Rule enforcement

### Performance & Statistics

- **object-io-statistics.ts**
  - I/O operation tracking
  - Performance monitoring
  - Usage statistics

## Usage Examples

### Type Checking
```typescript
import { isHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks';

// Type-safe hash validation
function processHash<T>(hash: SHA256Hash<T>) {
    if (isHash(hash)) {
        // Hash is valid
    }
}
```

### Object Manipulation
```typescript
import { calculateHashOfObj } from '@refinio/one.core/lib/util/object';

// Calculate hash of an object
const hash = await calculateHashOfObj({
    $type$: 'MyType',
    $version$: 1,
    data: 'content'
});
```

### Async Operations
```typescript
import { Semaphore } from '@refinio/one.core/lib/util/semaphore';

// Limit concurrent operations
const sem = new Semaphore(5);
await sem.acquire();
try {
    // Perform limited concurrent operation
} finally {
    sem.release();
}
```

## Best Practices

1. **Type Safety**
   - Always use type guards for runtime validation
   - Leverage TypeScript's type system with utility types
   - Use SHA256Hash and SHA256IdHash for type-safe references

2. **Object Handling**
   - Use deep-freeze for immutable data
   - Prefer clone utilities over manual object copying
   - Use sorted-stringify for consistent serialization

3. **Async Operations**
   - Use semaphores for concurrency control
   - Implement proper error handling with promise utilities
   - Monitor for deadlocks in complex async operations

4. **Performance**
   - Use LRU caching for frequently accessed data
   - Monitor I/O statistics for optimization
   - Implement proper cleanup in async operations

## Integration with ONE System

These utilities form the foundation of the ONE system, providing:
- Type-safe object references
- Consistent object manipulation
- Reliable async operations
- Efficient data structures
- Robust event handling

They are designed to work together seamlessly while maintaining type safety and performance. 
# one.core Architecture Overview

## Core Design Principles

### 1. Type System (recipes.ts)
- **Zero Cyclic Dependencies**: Core type definitions avoid importing other modules
- **Extensible Types**: Uses TypeScript's declaration merging for application-specific types
- **Recipe System**: Defines object structure, validation rules, and type safety
- **Value Types**: Comprehensive type system including primitives and references

### 2. Instance Management (instance.ts)
- **Single Instance Rule**: One JavaScript runtime can only run one instance
- **Secure Storage**: Optional encryption and isolated storage per instance
- **Initialization Flow**: Careful ordering of instance, storage, and recipe initialization
- **Key Management**: Handles instance and owner keys for security

### 3. Object System (object.ts)
- **ID Objects**: Virtual attributes differentiate ID objects from regular objects
- **Microdata Format**: Structured serialization format for objects
- **Immutability Control**: Read-only object tracking with real-time property access
- **Type Safety**: Runtime type checking and validation

## Key Implementation Details

### Recipe System
```typescript
// Core recipe module avoids cyclic imports
// Type imports don't count as they don't exist at runtime
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        // Extensible through declaration merging
    }
}
```

### Instance Management
```typescript
// Single instance per runtime environment
// Each instance has isolated storage space
// Identified by Instance ID hash
interface InstanceOptions {
    name: string;
    email: string;
    secret: string;
    // ... configuration options
}
```

### Object Handling
```typescript
// ID objects use virtual attributes
// Makes ID objects distinct from regular objects
const ID_OBJECT_ATTR = 'data-id-object="true"';
```

## Important Notes

1. **Type Safety**
   - Strong TypeScript typing throughout
   - Runtime validation through recipes
   - Safe object references and ID handling

2. **Instance Isolation**
   - One instance per runtime
   - Isolated storage per instance
   - Secure key management

3. **Data Integrity**
   - Immutable object tracking
   - ID object differentiation
   - Type-safe references

4. **Extension Points**
   - Recipe system for new types
   - Declaration merging for type extensions
   - Storage system customization

## Common Issues

1. **Recipe Errors**
   - `OR-GR1: Type "undefined" not found in recipes`
   - Indicates missing type registration
   - Check recipe registration order

2. **Initialization Order**
   - Instance ID needed for storage
   - Storage needed for instance creation
   - Requires careful bootstrapping

3. **Type Safety**
   - Ensure proper type registration
   - Maintain recipe consistency
   - Follow object lifecycle rules

## Best Practices

1. **Recipe Management**
   - Register recipes before use
   - Maintain clear type hierarchies
   - Document type extensions

2. **Instance Handling**
   - Initialize instance properly
   - Manage storage carefully
   - Handle keys securely

3. **Object Lifecycle**
   - Use proper ID handling
   - Maintain immutability
   - Follow type safety rules

# one.core Utility Functions

## Core Type System

### Type Checking (`type-checks.ts`)

The type system provides several key types and validation functions:

- `SHA256Hash<T>`: An opaque type for SHA-256 hashes pointing to concrete objects
- `SHA256IdHash<T>`: An opaque type for hashes pointing to ID objects (all versions of a versioned object)
- `ElementType<T>`: Helper type to extract element types from containers (Arrays, Sets, Maps)

Key functions:
- `isHash<T>()`: Validates if a value is a valid SHA-256 hash
- `ensureHash<T>()`: Ensures a value is a valid hash or throws
- `ensureIdHash<T>()`: Ensures a value is a valid ID hash or throws
- `isEncoding()`: Validates stream encodings (binary, base64, utf8)
- `countEnumerableProperties()`: Efficiently counts object properties

### Object Utilities (`object.ts`) 

Core object manipulation functions:

- `calculateHashOfObj<T>()`: Calculates SHA-256 hash of a ONE object
- `calculateIdHashOfObj<T>()`: Calculates ID hash for versioned objects
- `getTypeFromMicrodata()`: Extracts type info from microdata HTML
- `createReadonlyTrackingObj()`: Creates read-only proxy tracking another object
- `isIdObjMicrodata()`: Checks if microdata represents an ID object

### Promise Utilities (`promise.ts`)

Advanced promise handling and control flow:

- `wait<T>()`: Creates a promise that resolves after a delay
- `timeout<T>()`: Adds timeout to a promise with proper cleanup
- `serializeWithType<T>()`: Ensures sequential execution of async functions
- `retry<T>()`: Retries failed promises with configurable backoff
- `createTrackingPromise<T>()`: Creates a promise with exposed resolve/reject for external control
- `AllSettled<T>`: Type for handling multiple promise results

Key features:
- Proper timeout handling with cleanup
- Sequential execution guarantees
- Retry with exponential backoff
- External promise control
- Type-safe promise handling

### Data Structures

- `Queue`: FIFO queue implementation
- `Semaphore`: Async semaphore for concurrency control
- `ArrayReverseIterator`: Reverse iteration over arrays
- `Map`: Extended Map implementation with additional utilities

### Object Processing

#### Object Graph Traversal (`iterate-objects.ts`)

Powerful utilities for traversing object graphs with fine-grained control:

- **Iteration Strategies**:
  - `off`: Skip iteration
  - `parallel`: Process children in parallel
  - `separate`: Process children sequentially

- **Callback System**:
  ```typescript
  interface Callbacks {
    // Primitive type handlers
    string?(args: CbArgs<string>): Promise<void>;
    integer?(args: CbArgs<number>): Promise<void>;
    boolean?(args: CbArgs<boolean>): Promise<void>;
    
    // Object reference handlers
    referenceToObj?(args: CbArgs<SHA256Hash>): Promise<IterationStrategy>;
    referenceToId?(args: CbArgs<SHA256IdHash>): Promise<IterationStrategy>;
    
    // Collection handlers
    map?(args: CbArgs<Map<string, unknown>>): Promise<void>;
    array?(args: CbArgs<unknown[]>): Promise<IterationStrategy>;
    set?(args: CbArgs<Set<unknown>>): Promise<IterationStrategy>;
    
    // After-iteration hooks
    referenceToObjAfterIter?(): Promise<void>;
    arrayAfterIter?(): Promise<void>;
    // ... other after hooks
  }
  ```

- **Iteration Options**:
  ```typescript
  interface IterateOptions {
    iterateChildObjects?: boolean;
    iterateChildIdObjects?: boolean;
    defaultIterationStrategies?: {
      referenceToObj?: IterationStrategy;
      mapValues?: IterationStrategy;
      // ... other strategies
    };
    continueOnReadErrors?: boolean;
    onValueChange?: (path: string, i: number, value: unknown) => void;
  }
  ```

#### Link Finding (`object-find-links.ts`)

Tools for discovering and analyzing object references:

- **Link Types**:
  ```typescript
  interface LinkedObjectsHashList {
    references: SHA256Hash[];        // Regular object references
    idReferences: SHA256IdHash[];    // ID object references
    blobs: SHA256Hash<BLOB>[];       // Binary data references
    clobs: SHA256Hash<CLOB>[];       // Text data references
  }
  ```

- **Enhanced Link Information**:
  ```typescript
  interface LinkedObjectsHashAndValueTypeList {
    references: Array<{
      hash: SHA256Hash;
      valueType: ReferenceToObjValue;
    }>;
    idReferences: Array<{
      hash: SHA256IdHash;
      valueType: ReferenceToIdValue;
    }>;
    // ... BLOB and CLOB references with types
  }
  ```

- **Key Functions**:
  - `findLinkedHashesInObject()`: Find all references in regular objects
  - `findLinkedHashesInIdObject()`: Find all references in ID objects
  - `findLinkedHashesWithValueTypeInObject()`: Find references with type information
  - `findLinkedHashesWithValueTypeInIdObject()`: Find typed references in ID objects

#### Child Object Processing

- **Determination Functions**:
  - `determine-children.ts`: Basic child object discovery
  - `determine-children-with-metadata.ts`: Enhanced child discovery with metadata

- **Object Cloning**:
  - `clone-object.ts`: Deep cloning with reference handling
  - `clone-one-object.ts`: Specialized cloning for ONE objects

- **Immutability**:
  - `deep-freeze.ts`: Recursive object freezing
  - Prevents modification of object graphs

## Common Patterns

1. **Object Creation & Hashing**
```typescript
const hash = await calculateHashOfObj(object);
const idHash = await calculateIdHashOfObj(versionedObject);
```

2. **Type Validation**
```typescript
if (isHash(value)) {
  // Handle valid hash
}

const hash = ensureHash(value); // Throws if invalid
```

3. **Immutable Objects**
```typescript
const readOnly = createReadonlyTrackingObj(mutableObj);
```

4. **Async Operations**
```typescript
const sem = new Semaphore(1);
await sem.acquire();
try {
  // Critical section
} finally {
  sem.release();
}
```

5. **Promise Control Flow**
```typescript
// Retry with backoff
const result = await retry(async () => {
  // Async operation that might fail
}, {
  delay: 1000,
  retries: 3,
  delayMultiplier: 2
});

// Sequential execution
await serializeWithType('resourceAccess', 
  async () => { /* first operation */ },
  async () => { /* second operation */ }
);

// External promise control
const { promise, resolve, reject } = createTrackingPromise();
someAsyncProcess.on('success', resolve);
someAsyncProcess.on('error', reject);
await promise; // Wait for external process
```

6. **Object Graph Processing**
```typescript
// Iterate object graph
await iterateObjects([myObject], {
  string: async ({ values, path }) => {
    console.log(`String at ${path}: ${values[0]}`);
  },
  referenceToObj: async ({ values, objs }) => {
    console.log(`Found object reference: ${values[0]}`);
    return 'parallel'; // Process children in parallel
  }
}, {
  iterateChildObjects: true,
  continueOnReadErrors: true
});

// Find object references
const links = findLinkedHashesInObject(myObject);
console.log('Found references:', {
  objects: links.references.length,
  idObjects: links.idReferences.length,
  blobs: links.blobs.length
});

// Deep freeze object graph
deepFreeze(myObject);
```

7. **Storage Validation**
```typescript
// Check storage integrity
const stats = await checkAllObjectHashes(
  (problem) => console.error('Storage problem:', problem),
  (stats) => console.log('Progress:', {
    total: stats.nrFilesTotal,
    processed: stats.nrFilesVisited,
    problems: stats.problems.size
  })
);
```

8. **Event Handling**
```typescript
// Create type-safe event source
const eventSource = createEventSource<{ type: string; data: any }>();

// Track listener changes
eventSource.onListenerChange = (oldCount, newCount, cb) => {
  if (oldCount === 0 && newCount > 0) {
    // First listener added - start processing
    startProcessing();
  } else if (oldCount > 0 && newCount === 0) {
    // Last listener removed - cleanup
    stopProcessing();
  }
};

// Expose only consumer interface
return {
  onEvent: eventSource.consumer
};

// Consumer usage
const cleanup = obj.onEvent.addListener(async (event) => {
  await processEvent(event);
});

// Later: cleanup
cleanup();
```

### Additional Utilities

#### Array Utilities

- **Array Operations** (`array.ts`):
  - Type-safe array manipulation
  - Efficient array operations
  - Immutable array transformations

- **Reverse Iterator** (`array-reverse-iterator.ts`):
  ```typescript
  // Create reverse iterator for array
  const reverseIter = createReverseIterator(myArray);
  for (const item of reverseIter) {
    // Process items in reverse order
  }
  ```

#### Data Conversion

- **ArrayBuffer Conversion** (`arraybuffer-to-and-from-base64.ts`):
  ```typescript
  // Convert ArrayBuffer to Base64
  const base64 = arrayBufferToBase64(buffer);
  
  // Convert Base64 back to ArrayBuffer
  const buffer = base64ToArrayBuffer(base64);
  ```

#### Recipe Validation

- **Recipe Checks** (`recipe-checks.ts`):
  - Validates recipe structure
  - Ensures recipe completeness
  - Verifies recipe compatibility
  - Checks for circular dependencies

#### Promise Deadlock Detection

- **Deadlock Detection** (`promise-deadlock-detection.ts`):
  ```typescript
  // Enable deadlock detection
  enableDeadlockDetection();
  
  // Register promise for tracking
  registerPromise(promise, 'MyOperation');
  
  // Get deadlock info if detected
  const deadlockInfo = getDeadlockInfo();
  ```

#### Map Utilities

- **Map Operations** (`map.ts`):
  ```typescript
  // Create map from entries
  const map = createMapFromEntries(entries);
  
  // Create entries from map
  const entries = createEntriesFromMap(map);
  ```

#### Sorted Stringify

- **Deterministic JSON** (`sorted-stringify.ts`):
  ```typescript
  // Convert object to sorted JSON string
  const json = sortedStringify(obj);
  
  // Parse sorted JSON string
  const obj = sortedParse(json);
  ```

## Common Patterns

1. **Object Creation & Hashing**
```typescript
const hash = await calculateHashOfObj(object);
const idHash = await calculateIdHashOfObj(versionedObject);
```

2. **Type Validation**
```typescript
if (isHash(value)) {
  // Handle valid hash
}

const hash = ensureHash(value); // Throws if invalid
```

3. **Immutable Objects**
```typescript
const readOnly = createReadonlyTrackingObj(mutableObj);
```

4. **Async Operations**
```typescript
const sem = new Semaphore(1);
await sem.acquire();
try {
  // Critical section
} finally {
  sem.release();
}
```

5. **Promise Control Flow**
```typescript
// Retry with backoff
const result = await retry(async () => {
  // Async operation that might fail
}, {
  delay: 1000,
  retries: 3,
  delayMultiplier: 2
});

// Sequential execution
await serializeWithType('resourceAccess', 
  async () => { /* first operation */ },
  async () => { /* second operation */ }
);

// External promise control
const { promise, resolve, reject } = createTrackingPromise();
someAsyncProcess.on('success', resolve);
someAsyncProcess.on('error', reject);
await promise; // Wait for external process
```

6. **Object Graph Processing**
```typescript
// Iterate object graph
await iterateObjects([myObject], {
  string: async ({ values, path }) => {
    console.log(`String at ${path}: ${values[0]}`);
  },
  referenceToObj: async ({ values, objs }) => {
    console.log(`Found object reference: ${values[0]}`);
    return 'parallel'; // Process children in parallel
  }
}, {
  iterateChildObjects: true,
  continueOnReadErrors: true
});

// Find object references
const links = findLinkedHashesInObject(myObject);
console.log('Found references:', {
  objects: links.references.length,
  idObjects: links.idReferences.length,
  blobs: links.blobs.length
});

// Deep freeze object graph
deepFreeze(myObject);
```

7. **Storage Validation**
```typescript
// Check storage integrity
const stats = await checkAllObjectHashes(
  (problem) => console.error('Storage problem:', problem),
  (stats) => console.log('Progress:', {
    total: stats.nrFilesTotal,
    processed: stats.nrFilesVisited,
    problems: stats.problems.size
  })
);
```

8. **Event Handling**
```typescript
// Create type-safe event source
const eventSource = createEventSource<{ type: string; data: any }>();

// Track listener changes
eventSource.onListenerChange = (oldCount, newCount, cb) => {
  if (oldCount === 0 && newCount > 0) {
    // First listener added - start processing
    startProcessing();
  } else if (oldCount > 0 && newCount === 0) {
    // Last listener removed - cleanup
    stopProcessing();
  }
};

// Expose only consumer interface
return {
  onEvent: eventSource.consumer
};

// Consumer usage
const cleanup = obj.onEvent.addListener(async (event) => {
  await processEvent(event);
});

// Later: cleanup
cleanup();
```

9. **Array Processing**
```typescript
// Use reverse iterator for efficient reverse traversal
const reverseIter = createReverseIterator(array);
for (const item of reverseIter) {
  // Process in reverse order
}

// Convert data safely
const base64 = arrayBufferToBase64(binaryData);
```

10. **Recipe Validation**
```typescript
// Validate recipe before use
const problems = validateRecipe(recipe);
if (problems.length > 0) {
  console.error('Invalid recipe:', problems);
  return;
}
```

11. **Deadlock Prevention**
```typescript
// Track promises for deadlock detection
enableDeadlockDetection();
registerPromise(promise, 'CriticalOperation');

// Check for deadlocks periodically
const deadlockInfo = getDeadlockInfo();
if (deadlockInfo) {
  console.error('Deadlock detected:', deadlockInfo);
}
```

## Best Practices

1. Always use type parameters with hash functions to maintain type safety
2. Use validation functions to ensure data integrity
3. Leverage immutability features to prevent bugs
4. Use async utilities for concurrent operations
5. Consider object relationships when processing data
6. Use event system for loose coupling
7. Leverage promise utilities for robust async flows
8. **Object Graph Processing**
   - Use appropriate iteration strategy for performance
   - Handle errors during traversal
   - Consider memory usage for large graphs
   - Cache results when processing same graph multiple times
   - Use type information for better control
9. **Link Management**
   - Track both direct and indirect references
   - Handle missing references gracefully
   - Consider reference cycles
   - Use value types for better type safety
   - Cache reference lookups when possible
10. **Storage Management**
    - Validate storage integrity regularly
    - Monitor I/O statistics for anomalies
    - Handle storage errors gracefully
    - Implement cleanup strategies
    - Use appropriate storage formats
11. **Event Handling**
    - Use type-safe event sources
    - Clean up listeners properly
    - Handle async events correctly
    - Track listener lifecycle
    - Consider memory implications
12. **Array Operations**
    - Use reverse iterator for large arrays
    - Prefer immutable operations
    - Handle empty arrays gracefully
    - Use type-safe array methods
13. **Data Conversion**
    - Validate input before conversion
    - Handle encoding errors
    - Use appropriate encoding for data type
    - Consider performance implications
14. **Recipe Management**
    - Validate recipes early
    - Handle validation errors gracefully
    - Document recipe requirements
    - Test recipe variations
15. **Deadlock Prevention**
    - Enable detection in development
    - Monitor promise dependencies
    - Document promise relationships
    - Handle deadlocks gracefully 
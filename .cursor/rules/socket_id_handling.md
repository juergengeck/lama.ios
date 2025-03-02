# Socket ID Handling Rule

## Rule Description

When working with socket IDs in networking code, always ensure consistent handling of socket identifiers regardless of their source format. Socket IDs may be returned as numbers, strings, or objects depending on the native implementation, and our code must handle all formats consistently.

## Guidelines

1. **Type Consistency**: Always store socket IDs as strings in maps, collections, and tracking structures.

2. **Format Conversion**: When receiving a socket ID from a native module:
   - If it's a number, convert it to a string
   - If it's a string, use it directly
   - If it's an object with an ID property, extract and use that property as a string
   - If it's an object without an ID property, stringify the object

3. **Comparison Safety**: When comparing socket IDs, always convert both sides to strings before comparison.

4. **Logging Format**: When logging socket IDs, include both the original format and the normalized string format to aid debugging.

5. **Error Handling**: Include the socket ID format in error messages when socket-related errors occur.

## Implementation

When implementing socket management code:

```typescript
// Example of safe socket ID handling
function handleSocketId(socketId: any): string {
  if (typeof socketId === 'number') {
    return socketId.toString();
  } else if (typeof socketId === 'string') {
    return socketId;
  } else if (socketId && typeof socketId === 'object') {
    if ('id' in socketId) {
      return String(socketId.id);
    }
    return JSON.stringify(socketId);
  }
  throw new Error(`Invalid socket ID format: ${typeof socketId}`);
}

// Using the handler in a socket map
const sockets = new Map<string, Socket>();

// When storing a socket
const normalizedId = handleSocketId(nativeSocketId);
sockets.set(normalizedId, socket);

// When retrieving a socket
const socket = sockets.get(handleSocketId(lookupId));
```

## Examples

### Example 1: Handling numeric IDs

```typescript
// Native module returns a numeric ID
const socketId = 12345;
const normalizedId = socketId.toString(); // "12345"
```

### Example 2: Handling object IDs

```typescript
// Native module returns an object with an ID
const socketId = { id: "socket_12345", address: "192.168.1.1" };
const normalizedId = socketId.id; // "socket_12345"
```

### Example 3: Handling mixed ID formats in events

```typescript
// Event handler receiving different ID formats
function onSocketEvent(event) {
  const socketId = event.socketId;
  const normalizedId = handleSocketId(socketId);
  const socket = sockets.get(normalizedId);
  
  if (!socket) {
    console.error(`Socket not found for ID: ${normalizedId} (original: ${JSON.stringify(socketId)})`);
    return;
  }
  
  // Process event with the socket
}
```

## Resolution Strategies

1. **Centralized Conversion**: Implement a single utility function for socket ID normalization and use it consistently.

2. **Type Guards**: Use TypeScript type guards to handle different socket ID formats safely.

3. **Defensive Programming**: Always check for the existence of a socket before attempting operations on it.

4. **Documentation**: Document the expected socket ID format in function signatures and comments.

5. **Testing**: Test socket ID handling with all possible formats returned by native modules.

## Benefits

1. **Resilience**: The code becomes resilient to changes in native module implementations.

2. **Debugging**: Easier debugging of socket-related issues by having consistent ID formats in logs.

3. **Maintainability**: Reduces the risk of bugs when native modules are updated or changed.

4. **Cross-Platform Compatibility**: Ensures code works consistently across different platforms that may return different socket ID formats. 
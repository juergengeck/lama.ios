# UDP Networking for React Native

## Overview

This document provides comprehensive documentation for the UDP networking modules implemented for iOS in our React Native application. The implementation consists of two complementary modules:

1. **UDPModule** - A traditional React Native native module that provides basic UDP functionality through the standard bridge
2. **UDPDirectModule** - A high-performance JSI-based module that enables direct memory access for UDP operations

These modules replace the deprecated `react-native-udp` package with a modern, efficient implementation that leverages native networking APIs and React Native's TurboModule system.

## Architecture

### Components Overview

![UDP Module Architecture](../docs/images/udp-architecture.svg)

```
+------------------------------------------------------------------------------+
|                        UDP NETWORKING ARCHITECTURE                            |
+------------------------------------------------------------------------------+
|                                                                              |
|  +----------------------------------+  +----------------------------------+  |
|  |      React Native Application    |  |          JSI Interface           |  |
|  | (DeviceEventEmitter, Promises)   |  | (Direct Memory Access, Buffers)  |  |
|  +----------------------------------+  +----------------------------------+  |
|                     |                                   |                    |
|                     v                                   |                    |
|  +----------------------------------+                   |                    |
|  |         React Native Bridge      |                   |                    |
|  +----------------------------------+                   |                    |
|                     |                                   |                    |
|                     v                                   v                    |
|  +----------------------------------+  +----------------------------------+  |
|  |           UDPModule              |  |        UDPDirectModule           |  |
|  |  +--------------------------+    |  |  +--------------------------+    |  |
|  |  | - UDPModule.mm           |    |  |  | - UDPDirectModule.mm    |    |  |
|  |  | - UDPSocketManager       |    |  |  | - SharedBufferHostObject|    |  |
|  |  | - RCTEventEmitter        |    |  |  | - Buffer Management     |    |  |
|  |  | - UDPModuleConstants     |    |  |  | - C++ Memory Management |    |  |
|  |  +--------------------------+    |  |  +--------------------------+    |  |
|  +----------------------------------+  +----------------------------------+  |
|                     |                                   |                    |
|                     v                                   v                    |
|  +----------------------------------+----------------------------------+     |
|  |              iOS Networking APIs (Network.framework)                |     |
|  +--------------------------------------------------------------------------+
```

The UDP implementation consists of the following key components:

#### UDPModule (Bridge-based)

- **UDPModule.h/mm** - Main module implementation that interfaces with React Native
- **UDPSocketManager.h/mm** - Manages socket creation, binding, and I/O operations
- **UDPModuleConstants.h/mm** - Defines constants used throughout the module
- **UDPModuleCompat.h/mm** - Compatibility layer for different React Native versions
- **UDPCXXCompat.h** - C++ compatibility macros for libc++ features

#### UDPDirectModule (JSI-based)

- **UDPDirectModule.h/mm** - High-performance JSI implementation
- **SharedBufferHostObject.h/mm** - Manages direct memory access between JS and native
- **UDPDirectModuleCompat.h/mm** - Compatibility layer specific to the direct module
- **UDPDirectModuleRegister.mm** - Handles JSI registration and setup

### Communication Flow

1. JavaScript calls UDP methods on either module
2. For UDPModule, calls go through the React Native bridge
3. For UDPDirectModule, calls go directly to native code via JSI
4. Native code handles socket operations and memory management
5. Events flow back to JavaScript through event emitters

## C++ Compatibility

### Background

The UDP modules use C++ features that require specific configuration to work properly with libc++ and React Native. This is particularly important because of differences between C++11, C++14, and C++17 features, and React Native's use of libc++.

### Centralized Configuration

All C++ compatibility macros are centralized in `UDPCXXCompat.h` to avoid ABI inconsistencies and potential ODR (One Definition Rule) violations. The key macros are:

```cpp
// Enable deprecated C++17 features needed for compatibility
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1

// Add support for newer allocator_traits implementation
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT

// Support for vector<bool> specialization
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
```

### Usage Guidelines

1. **Always include UDPCXXCompat.h first** in any C++ translation unit (.mm or .cpp files)
2. **Never define these macros locally** in individual translation units
3. **Use the same macros in build settings** through the Expo config plugin
4. **Follow the same compatibility pattern** when creating new C++ code

## Buffer Management

### Shared Memory Buffers

The UDPDirectModule provides a high-performance shared memory buffer system that allows JavaScript to directly access native memory buffers without copying data across the bridge.

Key components:

1. **SharedBufferHostObject** - A JSI host object that wraps native memory
2. **Buffer Pooling** - Optimizes memory usage by reusing buffers
3. **Direct Memory Access** - Eliminates data copying overhead

### Usage Example

```javascript
// Create a buffer
const bufferId = await UDPDirectModule.createSharedArrayBuffer(1024);

// Write data to the buffer
await UDPDirectModule.writeToSharedArrayBuffer(bufferId, data, 0);

// Send data directly from the buffer
await UDPDirectModule.sendFromArrayBuffer(
  socketId, 
  bufferId, 
  0, 
  data.length, 
  port, 
  address
);

// Release the buffer when done
await UDPDirectModule.releaseSharedArrayBuffer(bufferId);
```

## Event Handling

### Event Types

Both modules emit several types of events:

1. **Message Events** - Data received on a socket
2. **Error Events** - Socket or operational errors
3. **Status Events** - Socket state changes (e.g., binding, closing)

### Event Structure

Events have a standard structure:

```javascript
{
  type: "message" | "error" | "status",
  socketId: number,
  // Event-specific fields follow
  data?: string,       // For message events
  address?: string,    // Remote address
  port?: number,       // Remote port
  error?: {            // For error events
    code: number,
    message: string
  }
}
```

### Event Naming

Events use a consistent naming pattern:

- Generic events: `udpDirect`, `udp-data`, `udp-error`
- Socket-specific events: `directMessage-{socketId}`, `message-{socketId}`

## IPv6 Support

The UDP modules fully support both IPv4 and IPv6:

1. **Socket Creation** - Specify `ipv6: true` in options
2. **Address Handling** - Properly handles IPv6 addresses in all methods
3. **Dual-Stack Support** - Optional via `v6Only: false` setting
4. **IPv6 Options** - Support for IPv6-specific socket options

## Usage Guidelines

### Basic UDP Socket Operations

```javascript
// Create a socket
const socketId = await UDPModule.createSocket({ type: 'udp4' });

// Bind to a port
await UDPModule.bind(socketId, 8080, '0.0.0.0');

// Send data
await UDPModule.send(socketId, base64Data, 8081, '192.168.1.100');

// Listen for messages
DeviceEventEmitter.addListener('message-' + socketId, (event) => {
  console.log('Received:', event.data, 'from', event.address, event.port);
});

// Close when done
await UDPModule.close(socketId);
```

### High-Performance Operations

```javascript
// Create a socket
const socketId = await UDPDirectModule.createSocket({ type: 'udp4' });

// Create a shared buffer
const bufferId = await UDPDirectModule.createBufferWithSize(1024);

// Send data directly
const bytesSent = await UDPDirectModule.sendDirect(
  socketId, 
  bufferId, 
  '192.168.1.100', 
  8081
);

// Clean up
await UDPDirectModule.closeSocket(socketId);
await UDPDirectModule.releaseBufferWithId(bufferId);
```

## Best Practices

1. **Socket Lifecycle Management**
   - Always close sockets when no longer needed
   - Don't create multiple sockets on the same port
   - Check for errors on all operations

2. **Memory Management**
   - Release shared buffers when done
   - Reuse buffers for repeated operations
   - Be mindful of buffer sizes to avoid memory pressure

3. **Error Handling**
   - Listen for error events on all sockets
   - Implement proper error recovery strategies
   - Check operation return values

4. **Performance Optimization**
   - Use UDPDirectModule for high-throughput operations
   - Use shared buffers for large or frequent transfers
   - Minimize unnecessary data conversion

## Troubleshooting

### Common Issues

1. **"Address already in use" errors**
   - Cause: Multiple sockets binding to the same port
   - Solution: Ensure only one socket binds to a specific port

2. **Memory leaks**
   - Cause: Unreleased sockets or buffers
   - Solution: Always close sockets and release buffers

3. **Event handling issues**
   - Cause: Missing event listeners or incorrect event names
   - Solution: Use consistent event naming and verify listeners

### Diagnostic Tools

The modules provide several diagnostic methods:

```javascript
// Check module health
const diagnostics = await UDPModule.diagnosticTest();

// Test event emission
await UDPDirectModule.testEventEmission();

// Check network permissions
const permissions = await UDPModule.checkNetworkPermissions();
```

## Migration from react-native-udp

This implementation provides compatibility with the react-native-udp API while offering improved performance and reliability. Key differences:

1. **Enhanced error handling** - More detailed error information
2. **Better IPv6 support** - Full IPv6 implementation
3. **Direct memory access** - Higher performance for large transfers
4. **Modern API design** - Promise-based API with TypeScript support

## Internal Implementation Details

### Socket Management

The UDPSocketManager maintains a dictionary of active sockets indexed by ID:

```objc
@implementation UDPSocketManager {
  NSMutableDictionary<NSNumber *, UDPSocket *> *_sockets;
  NSInteger _nextSocketId;
}
```

Each socket operation is validated before execution:

1. Socket ID validation
2. Parameter validation
3. Resource availability checks
4. Permission verification

### Memory Safety

The implementation uses several techniques to ensure memory safety:

1. **Automatic Reference Counting (ARC)** - For Objective-C objects
2. **Smart Pointers** - For C++ resources
3. **Explicit Resource Cleanup** - For system resources like sockets
4. **Thread Safety** - Synchronized access to shared resources

### TurboModule Integration

The UDPDirectModule integrates with React Native's TurboModule system:

```objc
@interface UDPDirectModuleObjC : RCTEventEmitter <RCTTurboModule>
```

This provides:

1. **Type Safety** - Strongly typed method signatures
2. **Performance** - Direct native calls without serialization
3. **JSI Integration** - Direct memory access capabilities

## Future Improvements

1. **Zero-copy data transfer** - Further optimize buffer handling
2. **Enhanced buffer pooling** - More sophisticated pooling strategies
3. **QUIC protocol integration** - Higher-level protocol support
4. **Cross-platform consistency** - Harmonize with Android implementation
5. **Automated testing** - Comprehensive test coverage 
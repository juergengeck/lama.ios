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
|  |  +--------------------------+    |  |  | - UDPDirectModule.mm    |    |  |
|  |  | - UDPModule.mm           |    |  |  | - UDPSocketManager       |    |  |
|  |  | - UDPSocketManager       |    |  |  | - RCTEventEmitter        |    |  |
|  |  | - RCTEventEmitter        |    |  |  | - UDPModuleConstants     |    |  |
|  |  | - UDPModuleConstants     |    |  |  | - UDPModuleCompat.h/mm   |    |  |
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

### `UDPDirectModule not found` at Runtime

**Symptom:**
Your JavaScript code throws an error similar to `UDPDirectModule not found - this is a critical requirement` or `NativeModules.UDPDirectModule is undefined`, even though the native iOS code for the module compiles successfully and appears in the linked libraries.

**Cause:**
This typically occurs when the TurboModule provider class (e.g., `UDPDirectModuleTurboProvider` for this module) is not correctly exported to the Objective-C runtime. Without the `RCT_EXPORT_MODULE()` macro in the provider's `.mm` implementation file, React Native's TurboModule system cannot discover or instantiate your native module. The native code is built, but the bridge doesn't know how to load it.

**Solution:**
1.  **Locate your TurboModule Provider:** Find the `.mm` file that implements your TurboModule provider. For this `UDPDirectModule`, this is likely `UDPModuleTurbo.mm` containing the `UDPDirectModuleTurboProvider` class.
2.  **Add RCT_EXPORT_MODULE:** Ensure that this file includes the `RCT_EXPORT_MODULE()` macro. It can be `RCT_EXPORT_MODULE(YourModuleName);` if the JavaScript name is different from the Objective-C class name, or simply `RCT_EXPORT_MODULE();` if the JS name should match the Objective-C class name of the provider. For example, in `UDPModuleTurbo.mm`:

    ```objectivec
    #import "UDPModuleTurbo.h"
    #import "UDPDirectModule.h"
    // ... other imports ...

    // THIS LINE IS CRUCIAL
    RCT_EXPORT_MODULE(UDPDirectModule); // Or RCT_EXPORT_MODULE(); if provider class name is UDPDirectModule

    @implementation UDPDirectModuleTurboProvider
    // ... rest of the implementation ...
    @end
    ```
    *Note: The `RCT_EXPORT_MODULE` macro should typically be associated with the class that implements the `RCTBridgeModule` protocol and acts as the entry point or provider for the TurboModule, which is `UDPDirectModuleTurboProvider` in this case, not the `UDPDirectModule` (event emitter) itself, if you intend for the TurboModule path to be primary.* If `UDPDirectModule` is intended to be the JS-facing name for the TurboModule, then exporting `UDPDirectModuleTurboProvider` as `UDPDirectModule` is correct: `RCT_EXPORT_MODULE(UDPDirectModule);` in `UDPModuleTurbo.mm`.

3.  **Clean and Rebuild:**
    *   Run `npx expo prebuild --clean` (or `npm run prebuild --clean` / `yarn prebuild --clean`).
    *   Rebuild your development client: `eas build -p ios --profile development` (or your usual build command).
    *   Install the new build on a device/simulator.

**Verification:**
After rebuilding and launching the app, you can verify from JavaScript that the module is now available:
```javascript
import { NativeModules } from 'react-native';

// Check if the module is present
console.log('UDPDirectModule available:', !!NativeModules.UDPDirectModule);

// You can also try to access it
if (NativeModules.UDPDirectModule) {
  console.log('UDPDirectModule constants:', NativeModules.UDPDirectModule.getConstants());
} else {
  console.error('UDPDirectModule is still not available in NativeModules.');
}
```
This should now log `true` and print the constants if the registration was successful.

### Unused Function Warning for `convertNSDataToArrayBuffer`

**Symptom:**
During the iOS build process, you might see a warning:
`unused function 'convertNSDataToArrayBuffer' [-Wunused-function]` in `SharedBufferHostObject.mm`.

**Cause:**
This function was likely part of an earlier implementation or a utility function that is no longer directly called within `SharedBufferHostObject.mm` after refactoring or changes in how data is passed or converted.

**Solution:**
1.  **Verify Usage:** Double-check if `convertNSDataToArrayBuffer` is truly unused. Search for its calls within the `UDPDirectModule` codebase, particularly in `SharedBufferHostObject.mm` or related C++/Objective-C++ files.
2.  **Remove if Unused:** If the function is confirmed to be unused and not planned for immediate future use, it's safe to remove its definition from `SharedBufferHostObject.mm` (and its declaration from `SharedBufferHostObject.h` if it exists there) to eliminate the warning and keep the codebase clean.
3.  **Comment Out if Uncertain:** If you are unsure whether it might be needed later, you can comment out the function definition instead of deleting it entirely.

Remember to always test thoroughly after removing or modifying code.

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
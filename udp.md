# Modern UDP Module for React Native

## Overview

This document outlines the design and implementation of the modern UDP system for React Native using native networking APIs directly, replacing the outdated `react-native-udp` package and its dependency on `CocoaAsyncSocket`.

> **Note**: The previously redundant UDP implementation located at `src/platform/udp/index.ts` has been removed. The current implementation is `UDPModule`, which is accessed through `UDPManager` class.

## Implementation

We've created a modern UDP implementation using:

1. **iOS**: Network.framework (introduced in iOS 12, but requires iOS 15+ for full functionality)
2. **C++ TurboModule**: For better performance and type safety
3. **TypeScript Interface**: For a clean, minimal API

## Features

- Modern implementation using Network.framework on iOS and DatagramSocket on Android
- Implemented as a TurboModule for better performance
- TypeScript support with full type definitions
- Compatible API with react-native-udp for easy migration
- No dependency on unmaintained third-party libraries
- Improved error handling and debugging capabilities
- Minimal JavaScript layer that delegates most operations to native code
- Standard event naming with payload-based socket identification

## Files Organization

### iOS Native Implementation

- `ios-custom-modules/UDPModule/UDPModuleSpec.h` - TurboModule specification
- `ios-custom-modules/UDPModule/UDPModule.mm` - C++ implementation using Network.framework
- `ios-custom-modules/UDPModule/UDPModulePackage.h` - TurboModule package header
- `ios-custom-modules/UDPModule/UDPModulePackage.mm` - TurboModule package implementation

### Android Native Implementation

- `android-custom-modules/src/main/java/one/refinio/lama/UDPModule.kt` - Kotlin implementation

### JavaScript Interface

- `src/models/quic/UDPManager.ts` - Lightweight wrapper around the native UDP module
- `src/models/quic/types.ts` - TypeScript type definitions

## Architecture

The UDP system follows a native-first architecture:

1. **Native Module**: Handles all socket lifecycle and UDP operations
2. **JavaScript Wrapper**: Provides a thin abstraction layer with proper type conversion
3. **Event Bridge**: Maps native events to JavaScript callbacks through a standardized event system

### Native Module Interface

The native module interface follows a consistent promise-based pattern across both iOS and Android:

```typescript
// Create a socket
createSocket(options?: UDPSocketOptions): Promise<number>;

// Socket operations
bind(socketId: number, port: number, address: string): Promise<void>;
send(socketId: number, data: string, port: number, address: string): Promise<void>;
close(socketId: number): Promise<void>;
setBroadcast(socketId: number, flag: boolean): Promise<void>;
setDataEventHandler(socketId: number): Promise<void>;

// Additional socket operations
addMembership(socketId: number, multicastAddress: string, interfaceAddress?: string): Promise<void>;
dropMembership(socketId: number, multicastAddress: string, interfaceAddress?: string): Promise<void>;
setTTL(socketId: number, ttl: number): Promise<void>;
setMulticastTTL(socketId: number, ttl: number): Promise<void>;
setMulticastLoopback(socketId: number, flag: boolean): Promise<void>;
getAddress(socketId: number): Promise<{ address: string, port: number, family: string }>;
```

### Parameter Order 

**Important Note**: The native implementations expect parameters in the following order:

- `bind(socketId, port, address)` - Not `(socketId, address, port)`
- `send(socketId, data, port, address)` - Not `(socketId, data, address, port)`

This order must be maintained when implementing or calling these methods to ensure proper functionality.

### Event System

The native module emits standard events with socketId in the payload:

```typescript
// The native module emits standard events:
// 'udp-data', 'udp-error', 'udp-listening', 'udp-close'
{
  socketId: number;   // The numeric identifier of the socket
  data?: string;      // Base64 encoded data (for 'udp-data' events)
  address?: string;   // Source IP address (for 'udp-data' events)
  port?: number;      // Source port (for 'udp-data' events)
  error?: string;     // Error message (for 'udp-error' events)
}
```

#### Native to JavaScript Event Bridge

The JavaScript layer listens for events from the native module and:

1. Maps the event to the appropriate socket instance based on the socketId in the payload
2. Extracts the data and converts from base64
3. Forms a remoteInfo object with address, port, family, and size information
4. Passes the data and remoteInfo to the registered message handler

The event system follows this flow:
1. UDP packet received by native code
2. Native code creates event with standardized format and includes socketId
3. Native code emits standard event (e.g., 'udp-data')
4. JavaScript layer receives event, extracts socketId, and routes to the appropriate handler
5. Handler processes the event data and invokes user callbacks

This standardized event approach offers several advantages:
- Uses semantic event names that clearly indicate the event type
- Scales to support any number of sockets without predefined limits
- Follows React Native's convention for native event handling
- Simplifies cross-platform compatibility

### Error Handling Strategy

The UDP module implements a comprehensive error handling strategy:

1. **Promise-based Error Handling**:
   - All native operations return Promises that reject with clear error messages
   - JavaScript layer converts errors to appropriate Error objects with detailed information

2. **Event-based Error Notifications**:
   - Native module emits 'udp-error' events for asynchronous errors
   - Each event includes socketId for proper routing

3. **Graceful Degradation**:
   - Module detects missing or unavailable functionality
   - Provides clear error messages when operations cannot be completed

4. **Detailed Logging**:
   - Debug logging throughout the module for troubleshooting
   - Clear distinction between warnings and errors

## Recent Changes and Fixes

### Latest Improvements (2023)

We've improved the UDPManager to follow a more efficient, native-focused approach:

1. **Standardized Event Handling**:
   - Using semantic event names: 'udp-data', 'udp-error', 'udp-listening', 'udp-close'
   - Including socketId in the event payload for routing
   - Filtering events in JavaScript based on socketId

2. **Enhanced Typings and Error Handling**:
   - Improved TypeScript typing of event handlers
   - Better error propagation from native to JavaScript layer
   - More consistent error handling patterns

3. **Comprehensive Logging**:
   - Added detailed packet tracing capabilities
   - Enhanced error reporting with context information
   - Better diagnostic information for network issues

4. **Testing and Diagnostics**:
   - Added loopback test functionality
   - Added connectivity testing capabilities
   - Better reporting of network permissions and interfaces

### Changes in JavaScript Implementation

The major improvements in the implementation include:

```typescript
// Socket creation sets up listeners for standard events
const socket = await manager.createSocket({ type: 'udp4' });

// Event listeners filter events based on socketId
this.eventEmitter.addListener('udp-data', (event) => {
  if (event.socketId === socketId) {
    // Process message event
    this.handleMessage(socketId, event);
  }
});

this.eventEmitter.addListener('udp-error', (event) => {
  if (event.socketId === socketId) {
    // Process error event
    this.handleError(socketId, event);
  }
});

// Message handlers process events for their socket
private handleMessage(socketId: number, event: any) {
  const socket = this.sockets.get(socketId.toString());
  if (socket && socket._events['message']) {
    // Call registered message handlers with data and remote info
    const buffer = Buffer.from(event.data, 'base64');
    const rinfo = {
      address: event.address,
      port: event.port,
      family: event.family || 'IPv4',
      size: buffer.length
    };
    socket.emit('message', buffer, rinfo);
  }
}
```

### Performance Considerations

The standard event system with payload-based routing provides several benefits:

1. **Semantic Clarity**:
   - Event names clearly indicate their purpose
   - Standard naming conventions are easier to understand and debug

2. **Scalability**:
   - No arbitrary limits on the number of sockets
   - System can handle any number of simultaneous connections

3. **Flexibility**:
   - Events can carry additional metadata as needed
   - New event types can be added without changing the core architecture

4. **Cross-Platform Consistency**:
   - Same event system works on both iOS and Android
   - Follows React Native conventions for native event handling

## Socket ID Handling

The UDP module uses socket IDs to track and manage socket instances:

1. **Native Module**: 
   - Creates numeric socket IDs for internal tracking
   - Includes socket ID in all event payloads

2. **JavaScript Layer**: 
   - Maps socket IDs to socket objects for event routing
   - Filters events based on socket ID
   - Normalizes socket IDs between string and number formats as needed

### Socket ID Scalability

The event system is designed to support any number of simultaneous sockets:

- Socket IDs can be any valid numeric identifier
- No predefined limit on the number of supported sockets
- Events are filtered in JavaScript based on the socketId property
- The socketId is included in every event payload for proper routing

This approach provides better scalability and removes artificial limitations on the number of concurrent connections.

## API Usage Example

```typescript
import { UDPManager } from './models/quic/UDPManager';

const manager = new UDPManager();

async function example() {
  try {
    // Create a socket
    const socket = await manager.createSocket({ type: 'udp4' });
    
    // Listen for incoming data
    socket.on('message', (data, rinfo) => {
      console.log(`Received data from ${rinfo.address}:${rinfo.port}`);
    });
    
    // Bind to a port
    await socket.bind(8080, '0.0.0.0');
    console.log('Socket bound successfully');
    
    // Send a message
    const message = Buffer.from('Hello UDP');
    await socket.send(message, 8080, '192.168.1.255');
    console.log('Message sent successfully');
    
    // When done
    await socket.close();
  } catch (error) {
    console.error('UDP error:', error);
  }
}
```

## Best Practices

1. **Error Handling**: Always register error handlers for sockets to catch asynchronous errors
   ```typescript
   socket.on('error', (err) => {
     console.error('Socket error:', err);
   });
   ```

2. **Socket Cleanup**: Always close sockets when they're no longer needed
   ```typescript
   try {
     // Use socket...
   } finally {
     await socket.close();
   }
   ```

3. **Parameter Types**: Ensure parameters are of the correct type before calling methods
   ```typescript
   // Convert port to number if it might be a string
   await socket.bind(Number(port), address);
   ```

4. **Event Listener Cleanup**: Remove event listeners when no longer needed
   ```typescript
   const messageHandler = (msg, rinfo) => { /* ... */ };
   socket.on('message', messageHandler);
   // Later:
   socket.removeListener('message', messageHandler);
   ```

5. **Diagnostics**: Use the built-in testing and diagnostics methods for troubleshooting
   ```typescript
   const result = await manager.testUDPLoopback();
   console.log('UDP working?', result.success);
   ```

## Future Improvements

1. **Unified API**: Consider unifying the API between `create` and `createSocket` to avoid duplication.

2. **Type Safety**: Improve type safety by using more specific types than `any` for options.

3. **Consistent Error Handling**: Standardize error handling in all callback functions to follow the Node.js error-first callback pattern.

4. **Performance Optimizations**: Optimize buffer handling for large UDP packets.

5. **Testing**: Add comprehensive unit and integration tests for the UDP module.

## Open Issues / Errors

The UDP module currently has several known issues that need to be addressed:

1. **TypeScript Type Refinements**: Some areas of the code use generic types that could be made more specific for better type safety.

2. **Event Handler Type Issues**: The `_events` property in the UDPSocket interface needs refinement to handle both single functions and arrays of functions.

3. **Socket Lifecycle Tracking**: There's no comprehensive tracking of socket states (creating, bound, closed), leading to potential race conditions.

4. **Memory Management**: Event listeners created for socket-specific events need to be properly cleaned up when sockets are closed.

5. **Inefficient Buffer Handling**: The current implementation converts buffers to base64 strings when crossing the bridge, which is inefficient for large packets.

### Recommended Future Improvements

To address the TypeScript typing issues, consider updating the `_events` property in the `UDPSocket` interface:

```typescript
interface UDPSocket {
  // ...
  
  /**
   * Event handlers map
   * Each key is an event name, and the value is either a function or an array of functions
   */
  _events: Record<string, ((...args: any[]) => void) | Array<((...args: any[]) => void)>>;
  
  // ...
}
```

For the event listener cleanup, ensure that all listeners are removed when a socket is closed:

```typescript
// When closing a socket:
this.eventEmitter.removeListener(`message-${socketId}`, this.messageHandlers.get(socketId));
this.eventEmitter.removeListener(`error-${socketId}`, this.errorHandlers.get(socketId));
// etc.
```

## ESP32 Compatibility

The UDP module has been enhanced to ensure compatibility with ESP32 devices. The ESP32 firmware implements a discovery protocol that uses UDP broadcasts to announce its presence on the network.

### Discovery Protocol

The ESP32 discovery protocol works as follows:

1. **Port**: The ESP32 uses port `49497` as its primary discovery port, with a fallback to `49498` if it can't bind to the primary port.

2. **Packet Formats**: The ESP32 sends two types of discovery packets:
   - **Binary Format**: A packet starting with "ONECORE_DISCOVERY" header, followed by a version byte (1) and the device's MAC address (6 bytes).
   - **JSON Format**: A JSON packet containing device information including deviceId, MAC address, type, version, capabilities, and timestamp.

3. **Broadcast Interval**: The ESP32 broadcasts discovery packets every 12 seconds.

4. **Reception**: The ESP32 checks for incoming discovery packets every 100ms.

### Enhanced Discovery Handling

Our discovery implementation has been enhanced to:

1. **Detect Binary Format**: The code now specifically checks for the "ONECORE_DISCOVERY" header in binary packets and extracts the MAC address.

2. **Support Both Formats**: The discovery listener can handle both binary and JSON formats from ESP32 devices.

3. **Send Test Packets**: New methods have been added to send discovery packets to ESP32 devices for testing:
   - `sendDiscoveryPacket(address, port)`: Sends a binary format discovery packet
   - `sendJsonDiscoveryPacket(address, port)`: Sends a JSON format discovery packet

### Socket ID Limitations

The native UDP module only supports socket IDs from 1 to 5. The UDPManager enforces this limitation by preventing the creation of more than 5 sockets and properly managing socket IDs.

### Testing ESP32 Communication

To test communication with an ESP32 device:

1. Start the discovery listener:
   ```typescript
   import { ESP32DiscoveryListener } from './platform/discovery';
   
   const listener = new ESP32DiscoveryListener({ debug: true });
   await listener.start();
   ```

2. Send a discovery packet to the ESP32's IP address:
   ```typescript
   await listener.sendDiscoveryPacket('192.168.1.100');
   ```

3. Listen for discovery events:
   ```typescript
   listener.on('discovery', (event) => {
     console.log('Discovered device:', event);
   });
   ```
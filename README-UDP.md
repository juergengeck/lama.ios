# Modern UDP Module for React Native

A modern, high-performance UDP implementation for React Native using native networking APIs directly.

> **Note**: The previously redundant UDP implementation located at `src/platform/udp/index.ts` has been removed. The current implementation is `UDPModule`, which is accessed through the `UDPManager` class.

## Recent Updates

We've made several improvements to the iOS native module implementation:

1. **Fixed Method Compatibility**:
   - Added an alias for the `create` method that forwards to `createSocket` to match JavaScript expectations
   - Updated TurboModule provider to correctly register all methods with proper signatures
   - Fixed compilation errors in the TurboModule implementation

2. **Enhanced Event Handling**:
   - Native module now emits both legacy events (`udp-data`) and socket-specific events (`message-1`)
   - Updated `supportedEvents` method to properly declare all events
   - Improved event payloads for better compatibility

3. **Debugging Improvements**:
   - Added comprehensive logging throughout the native module
   - Implemented test methods to verify event emission

These changes provide better compatibility with the JavaScript layer and improve reliability.

## Features

- Modern implementation using Network.framework on iOS and native DatagramSocket on Android
- Implemented as a TurboModule for better performance
- TypeScript support with full type definitions
- Compatible API with react-native-udp for easy migration
- No dependency on unmaintained third-party libraries
- Improved error handling and debugging capabilities
- Minimal JavaScript layer that delegates most operations to native code

## Installation

1. Add the native files to your iOS project:
   - `ios-custom-modules/UDPModule/UDPModuleSpec.h`
   - `ios-custom-modules/UDPModule/UDPModule.mm`
   - `ios-custom-modules/UDPModule/UDPModulePackage.h`
   - `ios-custom-modules/UDPModule/UDPModulePackage.mm`

2. Register the TurboModule in your AppDelegate.mm:

```objective-c
#import "UDPModulePackage.h"

// In your AppDelegate.mm
- (std::shared_ptr<facebook::react::TurboModuleManagerDelegate>)getTurboModuleManagerDelegate {
  return std::make_shared<facebook::react::MainTurboModuleManagerDelegate>(
    _bridge,
    _delegate,
    [](const std::string &name) -> std::shared_ptr<facebook::react::TurboModule> {
      // Check if it's our UDP module
      if (name == "UDPModule") {
        return std::make_shared<facebook::react::UDPModulePackage>()->getModule(name, _jsInvoker);
      }
      
      // Return other modules
      return nullptr;
    }
  );
}
```

3. Add the TypeScript files to your project:
   - `src/models/quic/UDPManager.ts`
   - `src/models/quic/types.ts`

## Architecture

The UDP system follows a native-first architecture:

1. **Native Module**: Handles all socket lifecycle and UDP operations
2. **JavaScript Wrapper**: Provides a thin abstraction layer with proper type conversion
3. **Event Bridge**: Maps native events to JavaScript callbacks

### Performance Benefits

The native-first approach provides several performance benefits:

1. **Reduced Bridge Crossing**: Only essential data crosses the bridge
2. **Efficient Resource Management**: Native code handles memory and socket lifecycle
3. **Faster Event Handling**: Direct mapping of events to handlers
4. **Type Conversion Optimization**: Parameters are converted once at the boundary

## Usage

### Basic Usage

```typescript
import { UDPManager } from './models/quic/UDPManager';

const manager = new UDPManager();

async function example() {
  // Create a socket
  const socket = await manager.createSocket({ type: 'udp4' });
  
  // Listen for incoming data
  socket.on('message', (data, rinfo) => {
    console.log(`Received data from ${rinfo.address}:${rinfo.port}`);
  });
  
  // Bind to a port
  socket.bind(8080, '0.0.0.0', (error) => {
    if (error) {
      console.error('Bind error:', error);
      return;
    }
    
    // Send a message
    const message = Buffer.from('Hello UDP');
    socket.send(message, 8080, '192.168.1.255', (error) => {
      if (error) {
        console.error('Send error:', error);
      }
    });
  });
  
  // When done
  await socket.close();
}
```

### API Reference

#### UDPManager

```typescript
createSocket(options?: UDPSocketOptions): Promise<UDPSocket>;
getSockets(): UDPSocket[];
shutdown(): Promise<void>;
```

#### UDPSocket Methods

```typescript
// Socket properties
id: number;
options: UDPSocketOptions;

// Socket methods
bind(port?: number, address?: string, callback?: (error?: Error) => void): void;
send(msg: Buffer | string | Uint8Array, port: number, address: string, callback?: (error?: Error) => void): void;
close(): Promise<void>;
addMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
dropMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
setBroadcast(flag: boolean): Promise<void>;
address(): { address: string; port: number; family: string } | null;
setTTL(ttl: number): Promise<void>;
setMulticastTTL(ttl: number): Promise<void>;
setMulticastLoopback(flag: boolean): Promise<void>;

// Event methods
on(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): UDPSocket;
addListener(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): UDPSocket;
removeListener(event: string, listener: (...args: any[]) => void): UDPSocket;
once(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): UDPSocket;
```

#### UDPSocket Events

- `message`: Emitted when data is received, with parameters:
  - `msg`: Buffer containing the message data
  - `rinfo`: Object with information about the sender (address, port, family, size)

#### Types

```typescript
interface UDPSocketOptions {
  type?: string;     // The socket type ("udp4" or "udp6")
  debug?: boolean;   // Whether to enable debug logging
  debugLabel?: string; // Label to use for debug logs
}

interface UDPRemoteInfo {
  address: string;  // The sender's IP address
  port: number;     // The sender's port
  family: string;   // The IP family ("IPv4" or "IPv6")
  size: number;     // The size of the received data in bytes
}
```

## Important Implementation Notes

### Parameter Order for Native Methods

The native UDP module expects parameters in a specific order:

```typescript
// CORRECT parameter order for bind
udpModule.bind(socketId, port, address);

// CORRECT parameter order for send
udpModule.send(socketId, data, port, address);
```

Using incorrect parameter order (e.g., `socketId, address, port`) will result in errors like:
"Argument 2 (0.0.0.0) of UDPModule.bind could not be processed. Aborting method call."

### Parameter Type Handling

All parameters must be properly converted to primitive types before passing to native methods:

```typescript
// Convert socket ID to a number
const socketIdNum = parseInt(String(socketId), 10);

// Convert port to a number
const portNum = Number(port);

// Convert address to a string
const addressStr = String(address);

// Now call the native method with primitive types
UDPModule.bind(socketIdNum, portNum, addressStr);
```

## Best Practices

1. **Parameter Types**: Always ensure parameters are of the correct type before calling methods
2. **Error Handling**: Always provide callback handlers to catch errors
3. **Resource Management**: Close sockets when no longer needed
4. **Event Listeners**: Clean up event listeners to prevent memory leaks
5. **Debugging**: Enable debug logging for troubleshooting

## Common Issues and Solutions

### Broadcast Permissions

To send broadcast messages, you must explicitly enable broadcast mode:

```typescript
await socket.setBroadcast(true);
```

### Network Permissions

Ensure your app has proper network permissions:

```xml
<!-- Info.plist -->
<key>NSLocalNetworkUsageDescription</key>
<string>This app uses the local network to discover and communicate with nearby devices.</string>

<!-- AndroidManifest.xml -->
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
```

### Data Format

When sending data, it must be properly formatted:

```typescript
// Convert message to base64 string if it's a Buffer or Uint8Array
let data: string;
if (Buffer.isBuffer(msg)) {
  data = msg.toString('base64');
} else if (msg instanceof Uint8Array) {
  data = Buffer.from(msg).toString('base64');
} else {
  data = Buffer.from(msg).toString('base64');
}
```

### Debugging

Enable verbose debug logging to help diagnose issues:

```typescript
// Enable verbose debug logging
Debug.enable('one:udp:*,one:quic:*');
```

## Migration from react-native-udp

This module provides a compatibility layer with the same API as react-native-udp:

```typescript
// Before
import dgram from 'react-native-udp';
const socket = dgram.createSocket('udp4');

// After - Using direct UDPManager
import { UDPManager } from './models/quic/UDPManager';
const manager = new UDPManager();
const socket = await manager.createSocket({ type: 'udp4' });
```

## License

MIT 
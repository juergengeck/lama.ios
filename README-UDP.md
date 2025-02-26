# Modern UDP Module for React Native

A modern, high-performance UDP implementation for React Native using native networking APIs directly.

## Features

- Modern implementation using Network.framework on iOS
- Implemented as a TurboModule for better performance
- TypeScript support with full type definitions
- Compatible API with react-native-udp for easy migration
- No dependency on unmaintained third-party libraries

## Installation

1. Add the native files to your iOS project:
   - `ios/UDPModule/UDPModuleSpec.h`
   - `ios/UDPModule/UDPModule.mm`
   - `ios/UDPModule/UDPModulePackage.h`
   - `ios/UDPModule/UDPModulePackage.mm`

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
   - `src/UDPModule.ts`
   - `src/events.d.ts`

## Usage

### Basic Usage

```typescript
import UDPModule from './src/UDPModule';

// Create a socket
const socket = UDPModule.createSocket({ type: 'udp4' });

// Listen for events
socket.on('listening', () => {
  console.log('Socket is listening');
});

socket.on('message', (data, rinfo) => {
  console.log(`Received message: ${data.toString()} from ${rinfo.address}:${rinfo.port}`);
});

socket.on('error', (err) => {
  console.error('Socket error:', err);
});

socket.on('close', () => {
  console.log('Socket closed');
});

// Bind to a port
await socket.bind(8080);

// Send a message
await socket.send('Hello UDP!', 8080, '127.0.0.1');

// Close the socket when done
await socket.close();
```

### API Reference

#### UDPModule.createSocket(options)

Creates a new UDP socket.

- `options.type`: Socket type ('udp4' or 'udp6')
- `options.debug`: Enable debug logging

Returns a `UDPSocket` instance.

#### UDPSocket Methods

- `bind(port, address?)`: Binds the socket to a port and address
- `send(data, port, address)`: Sends data to a specific destination
- `close()`: Closes the socket
- `addMembership(multicastAddress, interfaceAddress?)`: Adds membership to a multicast group
- `dropMembership(multicastAddress, interfaceAddress?)`: Drops membership from a multicast group
- `setBroadcast(flag)`: Sets broadcast mode

#### UDPSocket Events

- `listening`: Emitted when the socket is bound and ready
- `message`: Emitted when data is received
- `error`: Emitted when an error occurs
- `close`: Emitted when the socket is closed

## Example

See `src/UDPExample.tsx` for a complete example of how to use the UDP module.

## Migration from react-native-udp

This module provides a compatibility layer that implements the same API as react-native-udp, making migration easy:

```typescript
// Before
import dgram from 'react-native-udp';
const socket = dgram.createSocket('udp4');

// After
import UDPModule from './src/UDPModule';
const socket = UDPModule.createSocket('udp4');
```

## License

MIT 
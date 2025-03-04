# UDPDirectModule

A native module for React Native that provides zero-copy buffer handling for UDP communication in the Lama application.

## Overview

The UDPDirectModule extends the functionality of the standard UDPModule by adding support for direct buffer access, which eliminates unnecessary data conversions and copies when sending and receiving UDP packets. This results in significantly improved performance for high-throughput UDP communication.

## Features

- Zero-copy buffer handling for UDP communication
- Direct memory access via JSI (JavaScript Interface)
- Shared buffer pool for efficient memory management
- Seamless integration with the existing UdpModel

## Architecture

The UDPDirectModule consists of the following components:

1. **Native Module**: Implemented in C++ for both iOS and Android platforms, providing direct memory access via JSI.
2. **Shared Buffer Pool**: A pool of pre-allocated memory buffers that can be reused to minimize memory allocation overhead.
3. **JavaScript Interface**: TypeScript wrapper that provides a clean API for JavaScript code to interact with the native module.
4. **Integration with UdpModel**: Extensions to the existing UdpModel to support direct buffer operations.

## Usage

```typescript
import { UdpModel, DirectBuffer } from '@lama/network';

// Create a UDP socket with direct buffer support
const socket = UdpModel.instance.createDirectSocket({
  type: 'udp4',
  reusePort: true,
  direct: true
});

// Create a direct buffer
const buffer = await UdpModel.instance.createDirectBuffer(1024);

// Write data to the buffer
buffer.writeUInt32LE(0x12345678, 0);

// Send data using the direct buffer
await socket.sendDirect(buffer, 4, '192.168.1.100', 8080);

// Register for direct buffer messages
socket.registerDirectMessages();

// Listen for direct buffer messages
socket.on('directMessage', (buffer, rinfo) => {
  const value = buffer.readUInt32LE(0);
  console.log(`Received value: ${value} from ${rinfo.address}:${rinfo.port}`);
});

// Clean up when done
socket.unregisterDirectMessages();
UdpModel.instance.releaseDirectBuffer(buffer);
socket.close();
```

## Installation

This module is automatically included in the Lama application build process via the Expo config plugin system.

## Development

For development and testing, you can build the module locally:

```bash
cd udp-direct-module
npm run build
```

## Native Implementation

The native implementation details can be found in the `direct.md` file, which provides comprehensive instructions for implementing the native side (iOS and Android) with a focus on performance and minimal conversions. 
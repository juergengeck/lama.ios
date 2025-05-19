# UDP Direct Module - TurboModule Architecture

## Overview

This document outlines the TurboModule architecture for the UDPDirectModule, which provides direct buffer access for UDP networking in React Native. The implementation follows React Native 0.79's New Architecture patterns, utilizing TurboModules and JSI for optimal performance.

## Architecture

The module implements a pure TurboModule approach:

1. **Native Module Specification**: TypeScript interface defining the contract between JS and native
2. **JSI Bindings**: Direct JSI integration through dedicated JSI bindings handler 
3. **Direct Buffer Access**: Uses JSI for zero-copy buffer sharing between JS and native

## Implementation Components

### TypeScript Specification (JS)

The TypeScript interface defines all available methods:

```typescript
export interface Spec extends TurboModule {
  // Direct Buffer Methods
  createDirectBuffer: (size: number) => object;
  releaseDirectBuffer: (buffer: object) => void;
  
  // Socket Management
  createSocket: (options: {...}) => Promise<number>;
  // ...other methods
}
```

### Native Components (iOS)

#### UDPDirectModule

Core native module implementing UDP functionality with:
* Socket creation/management
* Buffer pool management
* Direct memory access via JSI

#### UDPDirectModuleJSIBindings

Handles JSI binding installation:
* Registers JavaScript functions
* Creates JSI host objects for direct buffer access
* Manages JSI lifetime

#### UDPDirectModuleTurboProvider 

TurboModule provider that:
* Implements TurboModule protocol
* Coordinates JSI binding installation
* Bridges between React Native and JSI

## Memory Management

The architecture uses a buffer pooling strategy to minimize memory allocation overhead:
* Buffers are created once and reused
* Direct access from JavaScript without copying
* Explicit release mechanism to prevent memory leaks

## Performance Considerations

* No serialization/deserialization overhead
* Zero-copy buffer access
* Native socket operations with minimal JS bridge traffic

## Usage from JavaScript

```javascript
import UDPDirectModule from 'react-native-udp-direct';

// Create a buffer directly accessible from JS
const buffer = UDPDirectModule.createDirectBuffer(1024);

// Socket operations use direct buffer references
const socketId = await UDPDirectModule.createSocket({ ipv6: false });
``` 
# Modern UDP Module Integration for React Native

## Overview

This document outlines the design and implementation of our UDP integration with `one.core`, leveraging its modern UDP system for React Native, which uses native networking APIs directly and replaces the outdated `react-native-udp` package.

> **Note**: We've simplified our architecture by directly utilizing `one.core`'s UDP implementation through `UDPSingleton` which wraps the functionality provided by `@refinio/one.core/lib/system/UDPModule`.

## Implementation

Our implementation leverages one.core's modern UDP module, which uses:

1. **iOS**: Network.framework (introduced in iOS 12, requires iOS 15+ for full functionality)
2. **C++ TurboModule**: For better performance and type safety
3. **TypeScript Interface**: For a clean, minimal API

## Features

- Modern implementation using one.core's UDP module
- Enhanced reliability with initialization checks and recovery mechanisms
- TypeScript support with full type definitions
- Compatible API with react-native-udp for easy migration
- Improved error handling and debugging capabilities
- Clear separation of concerns between UDP socket management and higher-level functionality

## Recent Native Module Updates (iOS)

We've made several improvements to the iOS implementation:

1. **Fixed Method Compatibility**:
   - Added aliases for key methods to ensure JavaScript function calls map correctly to native implementations
   - For example, added `create` method that forwards to `createSocket` implementation
   - Updated TurboModule provider to register all methods with correct signatures

2. **Enhanced Event Handling**:
   - Improved the event emission system to support both legacy and modern event naming conventions
   - Native module now emits socket-specific events (e.g., `message-1`, `error-1`) and generic events (e.g., `udp-data`, `udp-error`)
   - Updated `supportedEvents` method to properly declare all emitted events

3. **TurboModule Compatibility**:
   - Fixed the C++ wrapper implementation to properly interface with the Objective-C module
   - Removed invalid `override` keyword and added proper logging
   - Ensured method map includes all necessary methods with correct parameter counts

4. **Diagnostic Improvements**:
   - Added comprehensive logging throughout the native module
   - Implemented test methods to verify event emission and socket functionality
   - Added utilities for verifying network permissions and capabilities

These changes provide better compatibility with the JavaScript layer and improve the reliability of UDP communication on iOS devices. The module now properly handles the TurboModule architecture requirements while maintaining backward compatibility.

## Architecture and Separation of Concerns

The UDP system follows a strict hierarchy with clear separation of concerns:

1. **UDPSingleton** (Lowest Level): 
   - Wraps one.core's UDPModule functionality
   - Performs availability checks and initialization of the UDP subsystem
   - Provides a stable interface for UDP socket creation
   - Handles error recovery and dynamic imports if needed

2. **QuicModel** (Middle Layer):
   - Single centralized owner of discovery sockets
   - Uses UDPSingleton to access UDP functionality
   - Provides authenticated communication
   - Creates and maintains the discovery socket used by all application components
   - Offers higher-level networking APIs for other components

3. **DeviceDiscoveryManager** (High Level):
   - Uses QuicModel's existing transport layer and discovery socket
   - Never creates its own sockets independently
   - Focuses on discovery business logic without duplicating socket management

This hierarchy ensures there are no resource conflicts (like port binding collisions) and enforces proper separation of concerns.

### Socket Ownership Rules

To maintain the proper architecture:

1. **Only UDPSingleton directly interfaces with one.core's UDPModule**
2. **Only QuicModel creates and manages discovery sockets**
3. **DeviceDiscoveryManager must use QuicModel's transport facilities**
4. **All UDP testing tools should check for existing sockets before creating new ones**

This prevents the "Address already in use" errors caused by multiple components trying to bind to the same port.

### Error Handling Strategy

Our implementation adds a comprehensive error handling strategy on top of one.core's UDP module:

1. **Availability Detection**:
   - `UDPSingleton` includes methods to check if native UDP functionality is available
   - Tries alternative approaches when the primary initialization fails
   - Provides detailed error information for debugging

2. **Graceful Degradation**:
   - The system detects missing or unavailable functionality
   - Provides clear error messages when operations cannot be completed
   - Attempts recovery through dynamic imports when possible

3. **Detailed Logging**:
   - Debug logging throughout the module for troubleshooting
   - Clear distinction between warnings and errors

## Recent Improvements

We've improved the architecture to ensure proper separation of concerns:

1. **Simplified Implementation**:
   - Removed unnecessary proxy implementations
   - Directly leverage one.core's UDP module through UDPSingleton
   - Eliminated redundant code by focusing on integration rather than reimplementation

2. **Centralized Socket Management**:
   - `QuicModel` now owns the discovery socket exclusively
   - `DeviceDiscoveryManager` uses QuicModel's socket instead of creating its own
   - Test components now check for and reuse existing sockets

3. **Enhanced Robustness**:
   - Added initialization status tracking and error reporting
   - Implemented recovery mechanisms for UDP module initialization
   - Improved detection of UDP availability

4. **Comprehensive Logging**:
   - Added detailed initialization tracing
   - Enhanced error reporting with context information
   - Better diagnostic information for network issues

5. **Native Module Fixes**:
   - Corrected method naming inconsistencies between JavaScript and native code
   - Improved event handling with consistent event name patterns
   - Fixed iOS TurboModule implementation for better compatibility

## Usage Within the Application

The proper way to access UDP functionality is through this hierarchy:

```typescript
// High-level components should use QuicModel's functionality
const quicModel = QuicModel.getInstance();
await quicModel.initQuicTransport();

// If you need to check UDP availability:
const isUDPAvailable = quicModel.isUDPAvailable();
if (!isUDPAvailable.available) {
  console.error('UDP is not available:', isUDPAvailable.error);
}

// Only in specialized cases where you need direct UDP access:
const udpSingleton = UDPSingleton.getInstance();
await udpSingleton.initialize();
const socket = udpSingleton.createSocket({ type: 'udp4', debug: true });
```

## Best Practices

1. **Follow the Hierarchy**: Always use the highest-level component appropriate for your needs
2. **Check Availability**: Always check UDP availability before relying on it for critical functionality
3. **Handle Errors**: Implement proper error handling for network operations
4. **Resource Management**: Close sockets when no longer needed
5. **Shared Resources**: Never create multiple sockets on the same port

By following these guidelines, you'll ensure reliable UDP functionality while avoiding common pitfalls like port conflicts and resource leaks.

## Debugging Native UDP Implementation

If you encounter issues with the UDP module's native implementation, you can use these techniques:

1. **Enable Debug Logging**:
   ```typescript
   const socket = udpSingleton.createSocket({ type: 'udp4', debug: true });
   ```

2. **Run Diagnostic Tests**:
   ```typescript
   // Via UDPSingleton
   await udpSingleton.runDiagnostics();
   
   // Or directly if needed (not recommended for general use)
   import { NativeModules } from 'react-native';
   await NativeModules.UDPModule.diagnosticTest();
   ```

3. **Check Native Event Emission**:
   ```typescript
   // Test if native events are being properly emitted
   await NativeModules.UDPModule.testEventEmission();
   ```

4. **Verify Network Permissions**:
   ```typescript
   const permissions = await NativeModules.UDPModule.checkNetworkPermissions();
   console.log('Network permissions status:', permissions);
   ```

These tools can help identify issues in the native UDP implementation layer.
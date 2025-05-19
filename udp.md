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

## Recent Bug Fixes

### TurboModule Promise Resolution Fix

We recently resolved a critical issue in the TurboModule implementation where methods like `createSocket()` were returning `undefined` instead of proper Promises, causing the JavaScript layer to encounter errors like:

```
Failed to create UDP socket: Cannot read property 'socketId' of undefined
```

**Root Cause**: The C++ implementation in `UDPDirectModuleCxxImpl.mm` was returning placeholder values synchronously rather than properly bridging asynchronous operations to JavaScript Promises.

**Fix Applied**:
1. Added proper Promise creation utilities: `#import <ReactCommon/TurboModuleUtils.h>`
2. Reimplemented `createSocket()` to return a real JSI Promise
3. Properly bridged the Objective-C promise callbacks to the JSI Promise

This pattern needs to be applied to all TurboModule methods that use promises. Methods to review:
- `bind()`
- `close()`
- `send()`
- Any other methods that return promises to JavaScript

**Identifying Similar Issues**:
- JavaScript errors mentioning "Cannot read property X of undefined" when awaiting native module calls
- Native methods returning `undefined` when expected to return Promise results
- Functions working properly in legacy NativeModule system but failing in TurboModule

**Fix Pattern for Other Methods**:
```cpp
jsi::Value UDPDirectModuleCxxImpl::methodName(jsi::Runtime &rt, /* params */) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(
      rt, [](jsi::Runtime &rt, std::shared_ptr<facebook::react::Promise> promise) {
        promise->reject("UDPDirectModule not available");
      });
  }
  
  // Convert JS params to Objective-C types
  
  return facebook::react::createPromiseAsJSIValue(
    rt, [this, /* captured params */](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
      // Create Objective-C resolve/reject blocks that bridge to the JSI promise
      RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
        // Convert result and resolve JSI promise
        promise->resolve(convertedResult);
      };
      
      RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
        promise->reject(errorMessage);
      };
      
      // Call the actual Objective-C method
      [objcModule_ methodName:params resolve:resolve reject:reject];
    });
}
```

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

## Implementation Plan (v0.9 → v1.0)

The current UDP stack works *just enough* for discovery on iOS, but it relies on
several hacks ("random port" auto-bind, half-implemented C++ shim, mismatched
JS expectations).  The goal of this plan is to promote the module from its
current "v0.9 beta" state to a stable **v1.0** that satisfies the following
quality gates:

* 100 % typed Promise API – no `undefined` fall-throughs
* Deterministic socket lifecycle (explicit *create → bind → receive/send → close*)
* Zero-copy buffer path fully exercised for **both** TX and RX
* Consistent error propagation across ObjC ↔ C++ ↔ JSI ↔ TS
* Parity with the legacy `react-native-udp` feature set (plus multicast helpers)
* 100 % Jest + Detox coverage for the JavaScript facade
* Basic XCTests for the ObjC layer (socket open/close, send/receive loop-back)

Below is the high-level work-breakdown.  **Bold** tasks are blockers for 1.0;
*italic* tasks are stretch-goals that can ship in 1.1 if schedule is tight.

### 0. House-keeping
1. Delete the auto-bind hack introduced on 2025-05-19.
2. Remove all `TODO/UNIMPLEMENTED` markers – convert each to a tracked GitHub
   issue so that the code stays clean.

### 1. Objective-C Layer (UDPDirectModule.mm)
**1.1** Split `createSocket` into two code-paths:
  • `createSocket(options)` – *pure allocation*; **no** `beginReceiving` call.
  • `bind(socketId, port, address)` – performs the actual `bindToPort` **and**
    `beginReceiving`.

**1.2** Add `connect(socketId, host, port)` helper to support connected UDP.

**1.3** Return structured errors – use a small enum (`ERR_SOCKET_NOT_FOUND`,
`ERR_ALREADY_BOUND`, …) instead of generic codes.

**1.4** Audit all delegate callbacks – make sure they never crash on missing
socket mappings.

*1.5* Optional: expose `setReusePort`/`v6Only` flags in `bind` options.

### 2. C++ TurboModule Shim (UDPDirectModuleCxxImpl.mm)
**2.1** Implement full Promise bridging for every exported method:
  `bind`, `close`, `closeAllSockets`, `send`, `setBroadcast`, …

**2.2** Replace stub returns with real conversions (NSDictionary ⇄ jsi::Object).

**2.3** Factor out repetitive *resolve/reject* lambdas into a small helper
(`bridgePromise(rt, ^{ /* ObjC call */ });`).

**2.4** Unit-test with `jsi::RuntimeStub` to catch missing conversions.

### 3. JavaScript / TypeScript Facade
**3.1** Update `UdpModel`:
  • Call `createSocket` then `bind` **explicitly**.
  • Remove retry-with-random-port logic – let caller supply fallback strategy.

**3.2** Revise QuicTransport initialisation to honour the two-phase flow.

**3.3** Add `await native.closeAllSockets()` in global teardown to avoid leaks
between Jest tests and fast-refreshes.

*3.4* Provide a thin RxJS wrapper that converts event-emitter callbacks into
observables for advanced consumers.

### 4. Zero-copy Buffers
**4.1** Document the *host-object lifecycle* clearly (state-diagram already in
README – ensure code matches it).

**4.2** Stress-test with 64 KiB datagrams @1 kpps for 60 s – verify no leaks.

### 5. Cross-platform Parity
**5.1** Port iOS work to Android (Kotlin + `DatagramChannel`).  Mirror the API.

*5.2* Implement Windows (UWP) shim once RN Windows updates to 0.79.

### 6. CI / QA
**6.1** Add Detox E2E test that spins two JS runtimes in the same simulator and
verifies loop-back echo.

**6.2** Add GitHub Action that runs iOS XCTests on `macOS-14` and Android
instrumentation tests on API 34.

### 7. Documentation & Migration Guide
**7.1** Update this README with code-samples once API stabilises.

**7.2** Write *Migration from react-native-udp* guide (focus: legacy projects).

---

### Release Target
* Code freeze: **2025-06-07**
* RC build on TestFlight & Play Internal: **2025-06-10**
* Public v1.0 tag: **2025-06-14**

Anything not merged by the freeze date automatically bumps to v1.1.
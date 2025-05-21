# UDPDirectModule Architecture

This document outlines the architecture of the `UDPDirectModule`, covering its Objective-C, C++, and JSI/TurboModule layers, focusing on its use of `GCDAsyncUdpSocket` for robust UDP operations and zero-copy buffer handling.

## 1. Objective-C Layer (`UDPDirectModule.h`, `UDPDirectModule.mm`)

The Objective-C layer forms the native core of the module, leveraging `GCDAsyncUdpSocket` for all UDP socket operations.

**Key Responsibilities:**

*   **Native UDP Socket Operations with `GCDAsyncUdpSocket`**:
    *   Manages instances of `GCDAsyncUdpSocket` for creating, binding, sending, and closing UDP sockets.
    *   Handles socket options (e.g., broadcast, multicast membership) through `GCDAsyncUdpSocket`'s API.
*   **Asynchronous Data Reception via `GCDAsyncUdpSocketDelegate`**:
    *   Implements `GCDAsyncUdpSocketDelegate` methods, primarily `udpSocket:didReceiveData:fromAddress:withFilterContext:`, to handle incoming UDP packets asynchronously.
    *   When data is received, it's stored in a new native buffer.
*   **Buffer Management for Zero-Copy**:
    *   Manages a pool of `NSMutableData` objects (identified by `bufferId`) for efficient sending and receiving.
    *   Provides methods to create (`createSharedArrayBuffer`), retrieve for received data (`getReceivedDataBuffer`), and release (`releaseSharedArrayBuffer`, `jsDidReleaseBufferId:`) these buffers.
*   **React Native Bridging (TurboModule)**:
    *   Exposes itself as a native module to React Native via `RCTTurboModule`.
    *   All JavaScript interactions occur through the TurboModule interface (`NativeModules.UDPDirectModule`), which calls methods defined in the C++ spec (`UDPModuleSpec.mm`), which in turn invoke the Objective-C methods on the `UDPDirectModule` singleton instance.
*   **Event Emission**:
    *   Inherits from `RCTEventEmitter` to send events from native to JavaScript.
    *   Key event: `didReceiveZeroCopyUDPData`. This event is emitted when new UDP data is received.
        *   Payload: `{ bufferId: number, host: string, port: number }`.
        *   JavaScript uses the `bufferId` from this event to call `getReceivedDataBuffer(bufferId)` to obtain a `SharedBufferHostObject` for zero-copy access to the data.
*   **Singleton Instance**: Provides a shared singleton instance (`+ (instancetype)sharedInstance`).

**JSI Exported Methods (to JavaScript via TurboModule):**

*   `createSocket(options: object): Promise<{socketId: string}>`: Creates a UDP socket using `GCDAsyncUdpSocket`.
    *   `options` (NSDictionary): (e.g., `port` for initial bind attempt, `reuseAddress`, `ipv6Only`).
    *   Returns an object `{ socketId: string }` via Promise. The `socketId` is a string.
*   `closeSocket(socketId: number): Promise<void>`: Closes the specified `GCDAsyncUdpSocket`.
*   `bind(socketId: number, port: number, address: string): Promise<void>`: Binds `GCDAsyncUdpSocket` to port and address.
*   `sendFromArrayBuffer(socketId: number, sharedBufferHostObject: SharedBufferHostObject, offset: number, length: number, port: number, address: string): Promise<void>`: Sends data from a `SharedBufferHostObject`'s underlying native buffer using `GCDAsyncUdpSocket`.
*   `createSharedArrayBuffer(size: number): Promise<SharedBufferHostObject>`: Allocates a native `NSMutableData` buffer.
    *   Returns a `SharedBufferHostObject` (wrapping the `bufferId`) via Promise.
*   `releaseSharedArrayBuffer(bufferId: number): Promise<void>`: Marks a native buffer (identified by `bufferId`) as no longer actively used by JavaScript. The actual memory might be pooled or released based on internal logic and JS garbage collection of the associated `ArrayBuffer`.
*   `joinMulticastGroup(socketId: number, multicastAddress: string): Promise<void>`: Joins an IPv4 or IPv6 multicast group using `GCDAsyncUdpSocket`.
*   `leaveMulticastGroup(socketId: number, multicastAddress: string): Promise<void>`: Leaves a multicast group using `GCDAsyncUdpSocket`.
*   `setBroadcast(socketId: number, flag: boolean): Promise<void>`: Enables/disables `SO_BROADCAST` option on the `GCDAsyncUdpSocket`.
*   `getReceivedDataBuffer(bufferId: number): Promise<SharedBufferHostObject>`: Retrieves a `SharedBufferHostObject` for a given `bufferId` (typically obtained from `didReceiveZeroCopyUDPData` event), allowing zero-copy access to received data.
*   `getDiagnostics(): Promise<object>`: Retrieves diagnostic information about sockets and buffers.
    *   Returns `NSDictionary` via Promise.

## 2. C++ Layer (`UDPModuleSpec.mm`, `SharedBufferHostObject.h/mm`)

The C++ layer serves as the bridge between JavaScript (via the TurboModule interface) and the Objective-C native implementation.

**Key Components:**

*   **`UDPModuleSpec.mm`**: Defines the C++ TurboModule specification.
    *   Inherits from `ObjCTurboModule`.
    *   Maps JavaScript method names to C++ static host functions that use `invokeObjCMethod(...)` to call the corresponding Objective-C methods in `UDPDirectModule`.
    *   The `createSharedArrayBuffer` and `getReceivedDataBuffer` methods resolve their JavaScript Promises with a `SharedBufferHostObject` instance.
    *   The `sendFromArrayBuffer` method expects a `SharedBufferHostObject` as its second argument, extracting the `bufferId` for the Objective-C layer.

*   **`SharedBufferHostObject.h/mm`**: Implements a JSI `HostObject`.
    *   Wraps a native buffer (identified by `bufferId_`) managed by `UDPDirectModule`.
    *   Exposes `bufferId` (number) and `getDirectArrayBuffer()` (function) properties to JavaScript.
    *   `getDirectArrayBuffer()`: When called from JS, this method:
        1.  Retrieves the native `NSMutableData*` from `UDPDirectModule` using `bufferId_`.
        2.  Creates and returns a JSI `jsi::ArrayBuffer` that points directly to the native buffer's memory.
        3.  This `jsi::ArrayBuffer` includes a **finalizer lambda function**.
    *   **Finalizer Logic**: When the JavaScript `ArrayBuffer` (returned by `getDirectArrayBuffer()`) is garbage collected, its finalizer is executed. This finalizer captures the `UDPDirectModule` instance and the `bufferId_`, and dispatches a call to `[moduleInstance jsDidReleaseBufferId:@(capturedBufferId)]` on the module's method queue. This notifies the Objective-C layer that JavaScript no longer holds a direct reference to this specific memory view, allowing the native side to manage the buffer's lifecycle (e.g., return to a pool, mark as free).
    *   JavaScript can also explicitly signal a buffer is no longer needed by calling `NativeModules.UDPDirectModule.releaseSharedArrayBuffer(hostObject.bufferId)`.

## 3. JSI/TurboModule Layer (`UDPModuleTurbo.mm/h`, `UDPDirectModuleRegister.mm/h`)

This layer connects the C++ TurboModule specification to the React Native runtime.

**Key Components & Flow:**

*   **`UDPModuleTurbo.h/mm` (`UDPDirectModuleTurboProvider`):**
    *   Acts as the **TurboModule Provider**. Implements `RCTBridgeModule` and `RCTTurboModule`.
    *   `+ (NSString *)moduleName` returns `\"UDPDirectModule\"`.
    *   `- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params` calls the C++ factory `facebook::react::createUDPDirectModuleModule(params)` (in `UDPModuleSpec.mm`) to get an instance of `UDPDirectModuleSpecJSI`.

*   **`UDPDirectModuleRegister.h/mm` (`UDPDirectModuleRegister`):**
    *   Its main role is to ensure the `UDPDirectModuleTurboProvider` and `UDPDirectModule` singletons are created if any explicit registration step is invoked. The primary mechanism for TurboModule availability relies on React Native's TurboModule system.

**Overall Flow:**

1.  **Module Registration**: RN's TurboModule manager discovers `UDPDirectModuleTurboProvider`.
2.  **TurboModule Provision**: React Native's TurboModule manager calls `[provider getTurboModule:params]`, returning the `UDPDirectModuleSpecJSI` C++ instance.
3.  **JavaScript Interaction**: JS calls to `NativeModules.UDPDirectModule.methodName()` go through the `UDPDirectModuleSpecJSI` C++ layer, which uses `invokeObjCMethod` to call methods in `UDPDirectModule.mm`.

## 4. Zero-Copy Data Flow

**Sending Data:**

1.  JS calls `NativeModules.UDPDirectModule.createSharedArrayBuffer(size)` to get a `Promise<SharedBufferHostObject>`.
2.  JS populates the buffer using the `ArrayBuffer` obtained via `hostObject.getDirectArrayBuffer()`.
3.  JS calls `NativeModules.UDPDirectModule.sendFromArrayBuffer(socketId, hostObject, offset, length, port, address)`.
4.  The C++ layer extracts `bufferId` from `hostObject`.
5.  Objective-C layer sends data directly from the native buffer.
6.  JS calls `NativeModules.UDPDirectModule.releaseSharedArrayBuffer(hostObject.bufferId)` when done with the buffer for sending purposes. The JSI `ArrayBuffer` finalizer will also call `jsDidReleaseBufferId` upon GC.

**Receiving Data:**

1.  Native `GCDAsyncUdpSocket` receives a UDP packet.
2.  `UDPDirectModule` (delegate) stores the `NSData` into a new native buffer, gets a `newBufferId`.
3.  `UDPDirectModule` emits a `didReceiveZeroCopyUDPData` event to JS with `{ bufferId: newBufferId, host: senderHost, port: senderPort }`.
4.  JS event handler calls `NativeModules.UDPDirectModule.getReceivedDataBuffer(newBufferId)` to get a `Promise<SharedBufferHostObject>`.
5.  JS accesses the received data zero-copy via `receivedHostObject.getDirectArrayBuffer()`.
6.  When JS is done with the `ArrayBuffer` view, its garbage collection triggers the finalizer in `SharedBufferHostObject.mm`.
7.  The finalizer calls `[moduleInstance jsDidReleaseBufferId:bufferId]` on the Objective-C `UDPDirectModule`, allowing the native buffer to be potentially reused or deallocated. JS can also explicitly call `releaseSharedArrayBuffer(bufferId)`.

---

## Future Enhancements & Considerations

1.  **Zero-Copy for Received Data**: Implemented using the event-driven `didReceiveZeroCopyUDPData` and `getReceivedDataBuffer` mechanism, providing JS with a `SharedBufferHostObject` for direct `ArrayBuffer` access.

2.  **JSI `ArrayBuffer` Finalizer Logic**: Implemented. The finalizer for JSI `ArrayBuffer`s created by `SharedBufferHostObject` now correctly calls `jsDidReleaseBufferId:` on `UDPDirectModule`, notifying the native layer when JavaScript no longer references a specific buffer view. This works in conjunction with explicit `releaseSharedArrayBuffer` calls from JS.

3.  **Comprehensive Testing & Profiling**: Critical after these significant architectural changes, especially for data integrity, buffer lifecycle, and performance under load.

4.  **Advanced Error Handling & Propagation**: Ensure errors from `GCDAsyncUdpSocket` and buffer operations are consistently and clearly propagated to JavaScript promises.

5.  **Buffer Resizing**: Currently not supported directly via JSI. Buffers are fixed size upon creation.

6.  **Review `UDPDirectModuleRegister` Necessity**: Further investigate if this class is strictly necessary or if React Native's TurboModule auto-discovery is sufficient.

---

## 5. Current Build Issue (React Native 0.79 / iOS)

### Symptom

Xcode fails to compile `UDPModuleSpec.mm` with the following diagnostics (excerpt):

```
no member named 'Promise' in namespace 'facebook::jsi'
use of undeclared identifier 'jsPromise'
```

Even after explicitly including `jsi/jsi.h`, fully-qualifying the type as `facebook::jsi::Promise`,
and testing alternative promise-construction patterns, the compiler does **not** recognise the
`Promise` symbol inside the `facebook::jsi` namespace for this translation unit.

### Investigation Summary

1. **Header Visibility** – `React-jsi` headers are present in the pods _and_ visible to other
   units in the same build (e.g. Expo's `EXJSIUtils.mm`).  We inspected the on-disk header
   `Pods/Headers/Public/React-jsi/jsi/jsi.h` and confirmed that `class Promise` **is** forward-
   declared in `namespace facebook::jsi`.
2. **Include Attempt** – `UDPModuleSpec.mm` now starts with
   `#include <jsi/jsi.h>` (explicit) in addition to the usual React headers.  IntelliSense can
   navigate to `Promise`, yet clang cannot.
3. **Header Search Paths** – `UDPDirectModule.podspec` was amended to add explicit paths for
   JSI headers:

   ```ruby
   "$(PODS_TARGET_SRCROOT)/../../ReactCommon/ReactCommon/jsi"
   "$(PODS_ROOT)/Headers/Public/React-jsi"
   ```
   After `pod install` the error persisted.
4. **Objective-C++ Interaction** – The failure only occurs inside this **Objective-C++** file.
   Other pure-C++ sources in the same build (e.g. React codegen) compile and link fine against
   `jsi::Promise`.  This hints at a subtle interaction between module-map based imports and
   the Objective-C++ language mode.
5. **Reduced Test** – We replaced the problematic code with a minimal check:
   ```cpp
   #include <jsi/jsi.h>
   using namespace facebook;
   bool _tmp = std::is_class_v<jsi::Promise>; // <- still fails: Promise not found
   ```
   The error remains, confirming the missing symbol is unrelated to our logic.

### Hypothesis

*Clang is compiling `UDPModuleSpec.mm` in a module-aware Objective-C++ mode where the public
module map for `React-jsi` is **not** imported automatically, despite the header search path
being correct.*  This causes the `jsi.h` umbrella header _visible_ on disk but *hidden* behind a
module boundary, leading to an incomplete view of the `facebook::jsi` namespace.

### Options Being Evaluated

1. **Import the module explicitly**
   ```objc
   @import React_jsi; // or @import jsi;
   ```
   Module names vary – needs discovery via `xcrun swift-ide-test`.  If successful, the symbol
   table would populate before the C++ code executes.
2. **Switch file to pure C++ (`.cpp`) and add a thin C wrapper** (avoids ObjC++ module rules
   altogether).  Drawback: considerably more boilerplate.
3. **Force header-only include** by adding
   `-fmodule-map-file=` to disable Clang modules for this file via
   `pod_target_xcconfig['OTHER_CPLUSPLUSFLAGS']`.
4. **Move JSI-heavy code to a dedicated `JSIBridge.cpp`** which compiles fine, and keep
   `UDPModuleSpec.mm` focused solely on translating to Objective-C.

### Next Steps

We will prototype option 1 (explicit `@import React_jsi`) first as it is the least intrusive.
If that fails we will proceed with option 4 which maintains the cleanest architecture while
sidestepping the ObjC++ module boundary.

**Update:** This issue concerning `jsi::Promise` in `UDPModuleSpec.mm` (a file not currently found in the source tree) appears to be resolved or no longer directly applicable. The primary JSI bridge logic resides in `UDPDirectModuleCxxImpl.mm`, which now uses `#import <ReactCommon/TurboModuleUtils.h>`. This header provides `facebook::react::createPromiseAsJSIValue`, correctly defining and enabling `jsi::Promise` usage throughout the C++ JSI implementation.

## 6. TurboModule Promise Return Bug Fix

### Issue

A critical runtime bug was discovered in the TurboModule C++ implementation where the JavaScript side received `undefined` instead of a proper Promise result from `createSocket()`. This manifested as the error:

```
Failed to create UDP socket: Cannot read property 'socketId' of undefined
```

The problem occurred because the C++ implementation in `UDPDirectModuleCxxImpl.mm` was returning placeholder values synchronously rather than properly bridging to JavaScript Promises.

### Root Cause

In the initial implementation of `UDPDirectModuleCxxImpl::createSocket()`, the method attempted to simulate asynchronous behavior by:

1. Creating local blocks for Objective-C promise resolution/rejection
2. Calling the Objective-C method synchronously 
3. Returning a value (or undefined) immediately without waiting for the asynchronous operation to complete

This approach fundamentally breaks the Promise contract expected by the JavaScript caller, which expected to receive a real Promise object that would later resolve with the socket information.

### Solution

The fix involved:

1. Adding `#import <ReactCommon/TurboModuleUtils.h>` to gain access to Promise creation utilities
2. Reimplementing `createSocket()` to properly return a JSI Promise via `facebook::react::createPromiseAsJSIValue()`
3. Capturing the Objective-C promise callbacks and properly bridging them to resolve/reject the JSI Promise

The updated implementation:

```cpp
jsi::Value UDPDirectModuleCxxImpl::createSocket(jsi::Runtime &rt, jsi::Object options) {
  if (!objcModule_) {
    // Return a rejected promise indicating module not available
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [](jsi::Runtime &rt, std::shared_ptr<facebook::react::Promise> promise) {
          promise->reject("UDPDirectModule Objective-C instance not available");
        });
  }

  NSDictionary *optionsDict = convertJSIObjectToNSDictionary(rt, options);

  // Wrap the Objective-C promise API into a JSI promise
  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this, optionsDict](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        // Bridge to Objective-C async method
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
          if ([resolvedValue isKindOfClass:[NSDictionary class]]) {
            jsi::Object jsObj = convertNSDictionaryToJSIObject(rtPromise, (NSDictionary *)resolvedValue);
            promise->resolve(std::move(jsObj));
          } else {
            // Fallback to undefined if unexpected type
            promise->resolve(jsi::Value::undefined());
          }
        };

        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          std::string errMsg;
          if (message) {
            errMsg = [message UTF8String];
          } else if (error) {
            errMsg = [[error localizedDescription] UTF8String];
          } else {
            errMsg = "Unknown error";
          }
          promise->reject(errMsg);
        };

        [objcModule_ createSocket:optionsDict resolve:resolve reject:reject];
      });
}
```

### Impact and Next Steps

After this fix, the JavaScript `await NativeModules.UDPDirectModule.createSocket(...)` call now correctly receives a Promise that resolves with the expected `{ socketId }` object (where `socketId` is a string).

The same `facebook::react::createPromiseAsJSIValue` pattern has been reviewed and applied to all other promise-returning methods in this TurboModule as defined by the JSI spec (`NativeUdpModule.ts`). This includes `bind()`, `close()` (single socket), `closeAllSockets()`, `send()`, `address()`, `setBroadcast()`, `setTTL()`, `setMulticastTTL()`, `setMulticastLoopback()`, `addMembership()`, `dropMembership()`, `getDiagnostics()`, `forciblyReleasePort()`, and `setDataEventHandler()`. These methods now correctly return JSI Promises, resolving the issue where they might have returned `undefined` synchronously.

---

## 7. C++ JSI Stub Implementation Rationale

This section provides notes on the C++ JSI (`UDPDirectModuleCxxImpl.mm`) layer and its interaction with the Objective-C (`UDPDirectModule.mm`) implementation for the `UDPDirectModule`, specifically concerning JSI methods that are implemented as minimal stubs. It clarifies why these stubs are generally sufficient based on the current Objective-C architecture.

### 7.1. `addListener(eventName: string): void` and `removeListeners(count: number): void`

*   **C++ JSI Implementation**: These are currently no-op (empty) functions in `UDPDirectModuleCxxImpl.mm`.
*   **Objective-C Interaction**: The `UDPDirectModule.mm` (which inherits from `RCTEventEmitter`) uses the standard `startObserving` and `stopObserving` methods to set an internal `_hasListeners` flag. This flag is checked by the event sending logic (`sendUDPEvent`, `sendUDPErrorEvent`) before attempting to send an event to JavaScript.
*   **Conclusion**: The no-op C++ stubs are appropriate. The React Native bridge and `RCTEventEmitter` base class handle listener counting. The Objective-C module's event emission relies on the `_hasListeners` flag, which is correctly managed by the `RCTEventEmitter` lifecycle, not by custom logic within an Objective-C `addListener` or `removeListeners` method that the C++ side would need to call.

### 7.2. `setDataEventHandler(socketId: string): Promise<void>`

*   **C++ JSI Implementation**: This method in `UDPDirectModuleCxxImpl.mm` returns an immediately resolved promise.
*   **Objective-C Interaction**: In `UDPDirectModule.mm`, the process of enabling data reception for a socket is handled within the `bind:port:address:resolve:reject:` method. Specifically, after a socket is successfully bound, `[udpSocket beginReceiving:&error]` is called. This call registers the socket with the system to start listening for incoming UDP datagrams. When data arrives, the `GCDAsyncUdpSocketDelegate` method `udpSocket:didReceiveData:fromAddress:withFilterContext:` is automatically invoked, which then prepares the data and emits an event to JavaScript.
*   **Conclusion**: The C++ JSI stub for `setDataEventHandler` (resolving a promise) is functionally sufficient. There is no separate Objective-C method that needs to be explicitly called by `setDataEventHandler` to "enable" or "prepare" event handling for a specific socket after it has been bound. The event handling mechanism is active as soon as `beginReceiving` is successful. The JSI method primarily fulfills the interface contract defined in the TypeScript spec.

### 7.3. `getConstants(): { VERSION: string; TURBO_ENABLED: boolean; }`

*   **C++ JSI Implementation**: This method in `UDPDirectModuleCxxImpl.mm` returns hardcoded constants.
*   **Objective-C Interaction**: The `UDPDirectModule.mm` file does not implement the optional `constantsToExport` method (from the `RCTBridgeModule` protocol).
*   **Conclusion**: The C++ implementation is the sole provider of these constants to the JSI layer. This is acceptable and by design, as there are no constants being dynamically exported from the Objective-C side for this specific module.

### 7.4. `forciblyReleasePort?(port: number): Promise<{ success: boolean }>`

*   **C++ JSI Implementation**: This method in `UDPDirectModuleCxxImpl.mm` returns a rejected promise, indicating it's not implemented.
*   **Objective-C Interaction**: There is no corresponding implementation for forcibly releasing a port in `UDPDirectModule.mm`.
*   **Conclusion**: The C++ stub correctly reflects that this optional JSI method is not implemented in the native module, aligning with its optional status in the JSI specification.

These notes should help in understanding the current state of the C++ JSI stubs and their relationship with the Objective-C backend. 
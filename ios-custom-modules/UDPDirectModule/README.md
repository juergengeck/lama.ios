# UDPDirectModule Architecture

This document outlines the architecture of the `UDPDirectModule`, a high-performance networking module for React Native that provides UDP socket functionality with a zero-copy buffer system for efficient data transfer.

## 1. Core Architecture

The module is composed of three main layers that work together to bridge JavaScript calls to native UDP operations.

### Component Responsibilities

1.  **`UDPSocketManager` (Objective-C)**
    *   **The Workhorse:** This class is the core of all native UDP operations.
    *   It uses the robust `GCDAsyncUdpSocket` library to manage the lifecycle of sockets (create, bind, send, close).
    *   It implements the `GCDAsyncUdpSocketDelegate` to handle asynchronous events like receiving data or socket closures.
    *   **Crucially, it manages the native memory buffers** used for the zero-copy system. It allocates, tracks, and releases these buffers.

2.  **`UDPDirectModuleCxxImpl` (C++)**
    *   **The JSI Bridge:** This C++ class implements the JavaScript Interface (JSI). It's the direct link between the JavaScript world and the native C++ world.
    *   It receives calls from JavaScript (e.g., `createSocket`, `send`, `createSharedArrayBuffer`).
    *   It translates these calls and forwards them to the `UDPSocketManager` instance to perform the actual work.
    *   It is responsible for constructing JSI objects (like the `{ bufferId: ... }` handle) to return to JavaScript.

3.  **`UDPDirectModuleTurboProvider` (Objective-C)**
    *   **The Module Provider & Event Emitter:** This class is responsible for two things:
        1.  It registers the module with React Native's TurboModule system, making it available in JavaScript as `NativeModules.UDPDirectModule`.
        2.  It acts as the event bridge from native to JavaScript. It inherits from `RCTEventEmitter` to safely send events (like incoming messages) to the JavaScript layer.

---

## 2. Event Flow (Native to JavaScript)

The module uses a robust, decoupled event system to safely communicate from background native threads to the JavaScript thread.

1.  **Data Received:** `UDPSocketManager` receives a UDP packet on a background thread via `GCDAsyncUdpSocket`.
2.  **Internal Notification:** `UDPDirectModuleCxxImpl` is notified of the event via a callback from the manager. To avoid unsafe direct JSI calls from a background thread, it posts a notification to the standard iOS `NSNotificationCenter`. The notification payload contains the event details (e.g., `eventName`, `socketId`, `bufferId`, etc.).
3.  **Event Emission:** `UDPDirectModuleTurboProvider`, running on the main thread, is subscribed to these notifications. When it receives one, it uses its `RCTEventEmitter` capabilities to emit the event (e.g., `'message'`) to JavaScript with the appropriate data payload.

This architecture ensures thread safety and avoids common crashes associated with direct JSI calls from background threads.

---

## 3. Zero-Copy Buffer Management

The module's key feature is its "zero-copy" buffer system, which allows JavaScript to access data received on the native side without incurring the performance cost of copying it across the bridge.

### How It Works

It's important to understand that the module does **not** create a true JavaScript `SharedArrayBuffer` object. Instead, it provides a **handle** to memory that is managed natively.

**Creation / Sending Flow:**
1.  **JS Call:** JavaScript code calls `UDPDirectModule.createSharedArrayBuffer(size)`.
2.  **Native Allocation:** The `UDPDirectModuleCxxImpl` receives the call and instructs `UDPSocketManager` to allocate a native `NSMutableData` buffer of the requested size. The manager tracks this buffer with a unique `bufferId`.
3.  **Handle Returned to JS:** The native module returns a simple JavaScript object to the caller: `{ bufferId: 123 }`. This `bufferId` is the handle that JavaScript will use to refer to this native buffer.
4.  **JS Sends Data:** To send data, JS calls `sendFromArrayBuffer(socketId, bufferId, ...)`. The native layer uses the `bufferId` to find the corresponding native memory and sends its contents.

**Receiving Flow:**
1.  **Native Reception:** `UDPSocketManager` receives a UDP packet and places the data into a new, managed native buffer.
2.  **Event with Handle:** It then triggers the event flow described above, which sends a `'message'` event to JavaScript. The payload of this event includes the `bufferId` for the buffer containing the new data.
3.  **JS Access:** The JavaScript event listener receives the event, extracts the `bufferId`, and can then use other module methods if necessary to interact with that data. (Note: The current implementation sends the data as a base64 string in the event payload for simplicity. A future enhancement could add a `getBufferData` method to read directly from the buffer).

**Lifecycle Management:**
*   When JavaScript is finished with a buffer, it **must** call `UDPDirectModule.releaseSharedArrayBuffer(bufferId)`.
*   This call signals to the `UDPSocketManager` that the native memory associated with the `bufferId` can be safely deallocated or returned to a pool for reuse. Failure to release buffers will result in memory leaks.

---

## 4. API and Usage

### JavaScript Interface (`NativeUdpModule.ts`)

The public API is defined in the TypeScript interface. Key methods include:

*   `createSocket(options)`: Creates a new UDP socket.
*   `bind(socketId, port, address)`: Binds the socket to a port and address.
*   `send(socketId, base64Data, port, address)`: Sends a base64 encoded string.
*   `createSharedArrayBuffer(size)`: Creates a native buffer and returns a handle: `Promise<{ bufferId: number }>`.
*   `releaseSharedArrayBuffer(bufferId)`: Releases the native buffer.
*   `addListener(eventName)` / `removeListeners(count)`: Standard `EventEmitter` methods for listening to events like `'message'`, `'error'`, and `'close'`.

### Example Usage

```typescript
import { NativeModules, DeviceEventEmitter } from 'react-native';
const { UDPDirectModule } = NativeModules;

// Listen for incoming messages
DeviceEventEmitter.addListener('message', (event) => {
  console.log('Received UDP message:', event);
  // event contains: { socketId, data, address, port, bufferId }
  // The 'data' is a base64 string in the current implementation.
});

async function setupAndSend() {
  try {
    const { socketId } = await UDPDirectModule.createSocket({ 
      type: 'udp4', 
      reuseAddr: true,
      broadcast: true 
    });

    await UDPDirectModule.bind(socketId, 12345, '0.0.0.0');
    console.log(`Socket ${socketId} bound.`);

    const message = 'Hello, UDP!';
    const base64Message = Buffer.from(message).toString('base64');
    
    await UDPDirectModule.send(socketId, base64Message, 12345, '255.255.255.255');
    console.log('Message sent!');

    // Using zero-copy buffers (for sending)
    const { bufferId } = await UDPDirectModule.createSharedArrayBuffer(1024);
    // TODO: Need a 'writeToSharedArrayBuffer' method to fill it from JS
    // await UDPDirectModule.sendFromArrayBuffer(socketId, bufferId, ...);
    await UDPDirectModule.releaseSharedArrayBuffer(bufferId);

  } catch (e) {
    console.error('UDP Error:', e);
  }
} 
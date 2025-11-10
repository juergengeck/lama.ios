# Mobile App Migration to Unified Plan System

**Status**: Draft
**Created**: 2025-11-07
**Author**: Claude Code
**Target**: `./lama` (React Native/Expo mobile app)

## Executive Summary

This document specifies the migration of the `./lama` React Native mobile app to the unified plan-based architecture. The mobile app currently uses direct model access via `AppModelProvider` and `useAppModel()`. After migration, it will use the same `lama.ui` components and `TransportAdapter` pattern as other platforms, enabling 80% code reuse and consistent behavior across Electron, browser, and mobile.

## Current Architecture Analysis

### Model-Based Direct Access Pattern

The mobile app currently uses a **model-based architecture** with direct access:

```typescript
// Current pattern: Direct model access via React Context
const { model } = useAppModel();
const messages = model?.topicModel.getMessages(topicId);
```

**Key characteristics:**
- **AppModelProvider** provides AppModel instance via React Context
- **useModelState** hook tracks model initialization (Uninitialised → Initialising → Initialised)
- **Direct method calls** on models: `topicModel.sendMessage()`, `leuteModel.addSomeoneElse()`
- **OEvent system** for reactive updates: `model.onUpdated.listen(callback)`
- **Three-phase initialization**: Platform setup → Authentication → Model creation

### Dependencies on Models

The mobile app extensively uses these models:

1. **LeuteModel** - Identity, contacts, Person/Profile management
2. **ChannelManager** - CHUM channel communication
3. **TopicModel** - Chat/messaging functionality
4. **TransportManager** - Multi-transport networking (WebSocket, UDP, QUIC, BLE)
5. **DeviceDiscoveryModel** - P2P device discovery
6. **LLMManager** - Local AI processing
7. **AIAssistantModel** - AI assistant functionality
8. **ConnectionsModel** - Device pairing and connection management

**Usage examples from codebase:**
- 100+ files use `useAppModel()` or `appModel.`
- Direct access to `topicModel`, `leuteModel`, `channelManager`
- Event subscriptions to `onUpdated`, `onMessagesUpdated`
- State checks using `useModelState(model, 'ModelName')`

## Target Architecture

### Plan-Based Transport Pattern

After migration, the mobile app will use the unified plan system:

```typescript
// Target pattern: Plan invocation via TransportAdapter
const client = useLamaClient();
const result = await client.chat.sendMessage({ topicId, content });
```

**Key characteristics:**
- **TransportProvider** wraps app with React Native bridge adapter
- **useLamaClient** hook provides type-safe client for operations
- **Plan invocation** via `client.domain.method(request)` → returns `Promise<response>`
- **Server-side execution**: Plans run in Node.js backend with ONE.core access
- **Event subscriptions** via optional `adapter.subscribe(event, callback)`

### Benefits for Mobile

1. **Code Reuse**: Use existing `lama.ui` components unchanged (same as Electron/browser)
2. **Simplified UI**: No model state management in React Native layer
3. **Type Safety**: Same typed request/response interfaces across platforms
4. **Consistent Behavior**: Same business logic execution as other platforms
5. **Easier Testing**: Test plans independently, test transport separately

## Architecture Design

### Overall System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│ React Native Layer (JavaScript)                             │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ lama.ui Components                                   │   │
│  │  - Chat UI                                           │   │
│  │  - Contact List                                      │   │
│  │  - Settings                                          │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │ useLamaClient()                        │
│  ┌──────────────────▼──────────────────────────────────┐   │
│  │ ReactNativeBridgeTransportAdapter                   │   │
│  │  - invoke(operation, request)                       │   │
│  │  - subscribe(event, callback)                       │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │                                        │
└─────────────────────┼────────────────────────────────────────┘
                      │ NativeModules.LamaAPI.invoke()
┌─────────────────────▼────────────────────────────────────────┐
│ Native Layer (iOS/Android)                                   │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ LamaAPI Native Module (Turbo Module)                │   │
│  │  - Swift (iOS) / Kotlin (Android)                   │   │
│  │  - Manages Node.js process lifecycle                │   │
│  │  - Routes calls to Node.js backend                  │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │ IPC (MessagePort or similar)           │
└─────────────────────┼────────────────────────────────────────┘
                      │
┌─────────────────────▼────────────────────────────────────────┐
│ Node.js Backend (Embedded in Native App)                     │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │ PlanRegistry                                         │   │
│  │  - invoke(operation, request, context)               │   │
│  │  - register(metadata)                                │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │                                        │
│  ┌──────────────────▼──────────────────────────────────┐   │
│  │ ReactNativeBridgeTransportPlan                      │   │
│  │  - Listens to native module calls                   │   │
│  │  - Routes to PlanRegistry.invoke()                  │   │
│  │  - Returns results to native layer                  │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │                                        │
│  ┌──────────────────▼──────────────────────────────────┐   │
│  │ Business Logic Plans                                 │   │
│  │  - ChatPlan (chat.core)                             │   │
│  │  - ContactsPlan (chat.core)                         │   │
│  │  - ExportPlan (chat.core)                           │   │
│  │  - AIAssistantPlan (lama.core)                      │   │
│  └──────────────────┬──────────────────────────────────┘   │
│                     │                                        │
│  ┌──────────────────▼──────────────────────────────────┐   │
│  │ ONE.core + ONE.models                                │   │
│  │  - AppModel                                          │   │
│  │  - LeuteModel, ChannelManager, TopicModel           │   │
│  │  - TransportManager, DeviceDiscoveryModel           │   │
│  │  - Versioned object storage, CHUM sync              │   │
│  └─────────────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────────────────┘
```

### Communication Flow

**Invocation flow (React Native → Node.js → Response):**

```
1. UI Component
   ↓ await client.chat.sendMessage({ topicId, content })

2. ReactNativeBridgeTransportAdapter
   ↓ adapter.invoke('chat:sendMessage', request)

3. Native Module (LamaAPI)
   ↓ NativeModules.LamaAPI.invoke('chat:sendMessage', request)

4. Native Code (Swift/Kotlin)
   ↓ Send IPC message to Node.js process

5. Node.js Backend (ReactNativeBridgeTransportPlan)
   ↓ registry.invoke('chat:sendMessage', request)

6. PlanRegistry
   ↓ Route to registered plan

7. ChatPlan.sendMessage(request)
   ↓ Business logic with ONE.core

8. Response flows back up the chain
   ← { success: true, result: { messageId, timestamp } }
```

**Event subscription flow (Node.js → React Native):**

```
1. UI Component
   ↓ useLamaEvents('topicUpdated', callback)

2. ReactNativeBridgeTransportAdapter
   ↓ adapter.subscribe('topicUpdated', callback)

3. Native Module subscribes to Node.js events

4. Node.js emits event via TransportPlan
   ↓ transportPlan.emit('topicUpdated', { topicId, timestamp })

5. Native Module receives event
   ↓ Forward to React Native via DeviceEventEmitter

6. Adapter callback fires
   ↓ callback({ topicId, timestamp })

7. UI updates
```

## Implementation Plan

### Phase 1: Infrastructure Setup

#### 1.1. Create React Native Bridge Transport Adapter (Client-Side)

**File**: `lama.ui/src/transport/ReactNativeBridgeTransportAdapter.ts`

```typescript
/**
 * ReactNativeBridgeTransportAdapter - React Native client-side transport
 *
 * Provides transport from React Native UI to Node.js backend via native module bridge.
 */

import type { TransportAdapter, OperationResponse } from './TransportAdapter.js';
import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

/**
 * Native module interface (exposed by iOS/Android native module)
 */
interface LamaAPIModule {
  invoke(operation: string, request: any): Promise<OperationResponse<any>>;
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * React Native Bridge Transport Adapter
 *
 * Communicates with Node.js backend via native module bridge.
 */
export class ReactNativeBridgeTransportAdapter implements TransportAdapter {
  private nativeModule: LamaAPIModule;
  private eventEmitter: NativeEventEmitter;
  private listeners: Map<string, Set<(data: any) => void>> = new Map();

  constructor() {
    // Access LamaAPI native module
    if (!NativeModules.LamaAPI) {
      throw new Error(
        'ReactNativeBridgeTransportAdapter requires LamaAPI native module'
      );
    }

    this.nativeModule = NativeModules.LamaAPI;
    this.eventEmitter = new NativeEventEmitter(NativeModules.LamaAPI);
  }

  /**
   * Initialize the adapter (start Node.js backend if needed)
   */
  async initialize(): Promise<void> {
    await this.nativeModule.initialize();
  }

  /**
   * Shutdown the adapter (stop Node.js backend)
   */
  async shutdown(): Promise<void> {
    // Clean up all listeners
    this.listeners.clear();
    await this.nativeModule.shutdown();
  }

  /**
   * Invoke a plan operation via native bridge
   *
   * @param operation - Operation name (domain:method)
   * @param request - Request payload
   * @returns Promise resolving to response
   * @throws Error if operation fails
   */
  async invoke<TRequest = any, TResponse = any>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const response = await this.nativeModule.invoke(operation, request);

    if (!response.success) {
      const error = new Error(response.error?.message || 'Operation failed');
      (error as any).code = response.error?.code;
      (error as any).details = response.error?.details;
      throw error;
    }

    return response.result as TResponse;
  }

  /**
   * Subscribe to events from Node.js backend
   *
   * @param event - Event name
   * @param callback - Event handler
   * @returns Unsubscribe function
   */
  subscribe(event: string, callback: (data: any) => void): () => void {
    // Add callback to listeners set
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);

    // Subscribe to native event emitter (once per event type)
    if (this.listeners.get(event)!.size === 1) {
      this.eventEmitter.addListener(event, (data: any) => {
        const callbacks = this.listeners.get(event);
        if (callbacks) {
          callbacks.forEach(cb => cb(data));
        }
      });
    }

    // Return unsubscribe function
    return () => {
      const callbacks = this.listeners.get(event);
      if (callbacks) {
        callbacks.delete(callback);

        // If no more listeners, remove native listener
        if (callbacks.size === 0) {
          this.eventEmitter.removeAllListeners(event);
          this.listeners.delete(event);
        }
      }
    };
  }
}
```

#### 1.2. Create Native Module (iOS)

**File**: `lama/ios/LamaAPI.swift`

```swift
import Foundation
import React

@objc(LamaAPI)
class LamaAPI: RCTEventEmitter {
  private var nodeProcess: Process?
  private var messagePort: MessagePort?
  private var isInitialized = false

  // MARK: - RCTEventEmitter

  override static func requiresMainQueueSetup() -> Bool {
    return false
  }

  override func supportedEvents() -> [String]! {
    return [
      "topicUpdated",
      "messageReceived",
      "contactAdded",
      "connectionEstablished"
    ]
  }

  // MARK: - Initialization

  @objc
  func initialize(_ resolve: @escaping RCTPromiseResolveBlock,
                  rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard !isInitialized else {
      resolve(nil)
      return
    }

    DispatchQueue.global(qos: .userInitiated).async {
      do {
        // Start Node.js process with backend code
        try self.startNodeBackend()
        self.isInitialized = true
        resolve(nil)
      } catch {
        reject("INIT_ERROR", "Failed to initialize backend: \(error)", error)
      }
    }
  }

  @objc
  func shutdown(_ resolve: @escaping RCTPromiseResolveBlock,
                rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard isInitialized else {
      resolve(nil)
      return
    }

    // Stop Node.js process
    nodeProcess?.terminate()
    nodeProcess = nil
    messagePort = nil
    isInitialized = false
    resolve(nil)
  }

  // MARK: - Operation Invocation

  @objc
  func invoke(_ operation: String,
              request: [String: Any],
              resolver resolve: @escaping RCTPromiseResolveBlock,
              rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard isInitialized else {
      reject("NOT_INITIALIZED", "Backend not initialized", nil)
      return
    }

    // Send message to Node.js backend via IPC
    let message: [String: Any] = [
      "type": "invoke",
      "operation": operation,
      "request": request,
      "id": UUID().uuidString
    ]

    messagePort?.send(message) { response, error in
      if let error = error {
        reject("IPC_ERROR", "Failed to invoke operation: \(error)", error)
        return
      }

      if let response = response {
        resolve(response)
      } else {
        reject("NO_RESPONSE", "No response from backend", nil)
      }
    }
  }

  // MARK: - Node.js Backend Management

  private func startNodeBackend() throws {
    // Get path to bundled Node.js backend code
    guard let backendPath = Bundle.main.path(forResource: "backend", ofType: "js") else {
      throw NSError(domain: "LamaAPI", code: -1,
                    userInfo: [NSLocalizedDescriptionKey: "Backend code not found"])
    }

    // Start Node.js process
    nodeProcess = Process()
    nodeProcess?.executableURL = URL(fileURLWithPath: "/usr/local/bin/node")
    nodeProcess?.arguments = [backendPath]

    // Setup IPC communication (MessagePort or similar)
    messagePort = MessagePort()
    messagePort?.onMessage = { [weak self] event, data in
      // Forward events to React Native
      if event != "response" {
        self?.sendEvent(withName: event, body: data)
      }
    }

    try nodeProcess?.run()
  }
}

// Helper class for IPC communication
private class MessagePort {
  var onMessage: ((String, [String: Any]) -> Void)?

  func send(_ message: [String: Any], completion: @escaping ([String: Any]?, Error?) -> Void) {
    // Implementation: Send message to Node.js process via stdin/stdout or socket
    // Wait for response, call completion handler
  }
}
```

#### 1.3. Create Native Module (Android)

**File**: `lama/android/app/src/main/java/one/lama/LamaAPIModule.kt`

```kotlin
package one.lama

import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.UUID

class LamaAPIModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private var nodeProcess: Process? = null
    private var messagePort: MessagePort? = null
    private var isInitialized = false

    override fun getName(): String = "LamaAPI"

    @ReactMethod
    fun initialize(promise: Promise) {
        if (isInitialized) {
            promise.resolve(null)
            return
        }

        try {
            // Start Node.js process with backend code
            startNodeBackend()
            isInitialized = true
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("INIT_ERROR", "Failed to initialize backend: ${e.message}", e)
        }
    }

    @ReactMethod
    fun shutdown(promise: Promise) {
        if (!isInitialized) {
            promise.resolve(null)
            return
        }

        // Stop Node.js process
        nodeProcess?.destroy()
        nodeProcess = null
        messagePort = null
        isInitialized = false
        promise.resolve(null)
    }

    @ReactMethod
    fun invoke(operation: String, request: ReadableMap, promise: Promise) {
        if (!isInitialized) {
            promise.reject("NOT_INITIALIZED", "Backend not initialized")
            return
        }

        // Send message to Node.js backend via IPC
        val message = mapOf(
            "type" to "invoke",
            "operation" to operation,
            "request" to request.toHashMap(),
            "id" to UUID.randomUUID().toString()
        )

        messagePort?.send(message) { response, error ->
            if (error != null) {
                promise.reject("IPC_ERROR", "Failed to invoke operation: ${error.message}", error)
                return@send
            }

            if (response != null) {
                promise.resolve(Arguments.makeNativeMap(response))
            } else {
                promise.reject("NO_RESPONSE", "No response from backend")
            }
        }
    }

    // Node.js Backend Management
    private fun startNodeBackend() {
        // Get path to bundled Node.js backend code
        val backendPath = reactApplicationContext.assets.open("backend.js")

        // Start Node.js process
        val processBuilder = ProcessBuilder("node", "-")
        nodeProcess = processBuilder.start()

        // Copy backend code to stdin
        nodeProcess?.outputStream?.write(backendPath.readBytes())
        nodeProcess?.outputStream?.flush()

        // Setup IPC communication
        messagePort = MessagePort()
        messagePort?.onMessage = { event, data ->
            // Forward events to React Native
            if (event != "response") {
                sendEvent(event, Arguments.makeNativeMap(data))
            }
        }
    }

    private fun sendEvent(eventName: String, params: WritableMap?) {
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
    }
}

// Helper class for IPC communication
private class MessagePort {
    var onMessage: ((String, Map<String, Any>) -> Unit)? = null

    fun send(message: Map<String, Any>, completion: (Map<String, Any>?, Exception?) -> Unit) {
        // Implementation: Send message to Node.js process via stdin/stdout or socket
        // Wait for response, call completion handler
    }
}
```

### Phase 2: Server-Side Transport Plan

#### 2.1. Create React Native Bridge Transport Plan (Server-Side)

**File**: `packages/refinio.api/src/transports/ReactNativeBridgeTransportPlan.ts`

```typescript
/**
 * ReactNativeBridgeTransportPlan - Server-side React Native bridge transport
 *
 * Handles communication from React Native native module to PlanRegistry.
 * Receives messages via IPC (stdin/stdout or MessagePort) and routes to registry.
 */

import type { PlanRegistry } from '../PlanRegistry.js';
import type { PlanContext } from '../types/context.js';
import { PlanError } from '../errors.js';

/**
 * Message from native layer
 */
interface NativeMessage {
  type: 'invoke' | 'subscribe' | 'unsubscribe';
  operation?: string;
  request?: any;
  event?: string;
  id: string;
}

/**
 * Response to native layer
 */
interface NativeResponse {
  success: boolean;
  result?: any;
  error?: {
    code: string;
    message: string;
    details?: Record<string, any>;
    stack?: string;
  };
  id: string;
}

/**
 * React Native Bridge Transport Plan
 *
 * Routes native module calls to PlanRegistry.
 */
export class ReactNativeBridgeTransportPlan {
  private eventSubscriptions = new Map<string, Set<string>>(); // event -> Set<connectionId>

  constructor(private registry: PlanRegistry) {}

  /**
   * Start listening to native module IPC
   *
   * Reads messages from stdin, writes responses to stdout.
   */
  start(): void {
    console.log('[ReactNativeBridgeTransportPlan] Starting...');

    // Read messages from stdin (JSON lines)
    process.stdin.setEncoding('utf8');
    let buffer = '';

    process.stdin.on('data', (chunk: string) => {
      buffer += chunk;

      // Process complete lines
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
        const line = buffer.substring(0, newlineIndex);
        buffer = buffer.substring(newlineIndex + 1);

        if (line.trim()) {
          try {
            const message: NativeMessage = JSON.parse(line);
            this.handleMessage(message);
          } catch (error) {
            console.error('[ReactNativeBridgeTransportPlan] Failed to parse message:', error);
          }
        }
      }
    });

    process.stdin.on('end', () => {
      console.log('[ReactNativeBridgeTransportPlan] Stdin closed, shutting down...');
      process.exit(0);
    });

    console.log('[ReactNativeBridgeTransportPlan] Started and listening on stdin');
  }

  /**
   * Handle incoming message from native layer
   */
  private async handleMessage(message: NativeMessage): Promise<void> {
    try {
      switch (message.type) {
        case 'invoke':
          await this.handleInvoke(message);
          break;
        case 'subscribe':
          await this.handleSubscribe(message);
          break;
        case 'unsubscribe':
          await this.handleUnsubscribe(message);
          break;
        default:
          throw new PlanError(
            `Unknown message type: ${(message as any).type}`,
            'UNKNOWN_MESSAGE_TYPE'
          );
      }
    } catch (error) {
      this.sendErrorResponse(message.id, error);
    }
  }

  /**
   * Handle operation invocation
   */
  private async handleInvoke(message: NativeMessage): Promise<void> {
    if (!message.operation || !message.id) {
      throw new PlanError('Missing operation or id', 'INVALID_MESSAGE');
    }

    console.log(`[ReactNativeBridgeTransportPlan] Invoking: ${message.operation}`);

    // Create context (could include auth info from message)
    const context: PlanContext = {
      auth: {
        type: 'instance-owner', // Mobile app always runs as instance owner
        instanceId: '', // Set from initialized ONE.core
        capabilities: ['read', 'write', 'admin']
      }
    };

    try {
      // Invoke operation via registry
      const result = await this.registry.invoke(
        message.operation,
        message.request || {},
        context
      );

      // Send success response
      this.sendSuccessResponse(message.id, result);
    } catch (error) {
      this.sendErrorResponse(message.id, error);
    }
  }

  /**
   * Handle event subscription
   */
  private async handleSubscribe(message: NativeMessage): Promise<void> {
    if (!message.event || !message.id) {
      throw new PlanError('Missing event or id', 'INVALID_MESSAGE');
    }

    console.log(`[ReactNativeBridgeTransportPlan] Subscribe: ${message.event}`);

    // Add subscription
    if (!this.eventSubscriptions.has(message.event)) {
      this.eventSubscriptions.set(message.event, new Set());
    }
    this.eventSubscriptions.get(message.event)!.add(message.id);

    // Send success response
    this.sendSuccessResponse(message.id, { subscribed: true });
  }

  /**
   * Handle event unsubscription
   */
  private async handleUnsubscribe(message: NativeMessage): Promise<void> {
    if (!message.event || !message.id) {
      throw new PlanError('Missing event or id', 'INVALID_MESSAGE');
    }

    console.log(`[ReactNativeBridgeTransportPlan] Unsubscribe: ${message.event}`);

    // Remove subscription
    const subscribers = this.eventSubscriptions.get(message.event);
    if (subscribers) {
      subscribers.delete(message.id);
      if (subscribers.size === 0) {
        this.eventSubscriptions.delete(message.event);
      }
    }

    // Send success response
    this.sendSuccessResponse(message.id, { unsubscribed: true });
  }

  /**
   * Emit event to all subscribers
   *
   * Called by business logic when events occur.
   */
  emit(event: string, data: any): void {
    const subscribers = this.eventSubscriptions.get(event);
    if (!subscribers || subscribers.size === 0) {
      return;
    }

    console.log(`[ReactNativeBridgeTransportPlan] Emitting event: ${event} to ${subscribers.size} subscribers`);

    const eventMessage = {
      type: 'event',
      event,
      data
    };

    this.sendToStdout(eventMessage);
  }

  /**
   * Send success response to native layer
   */
  private sendSuccessResponse(id: string, result: any): void {
    const response: NativeResponse = {
      success: true,
      result,
      id
    };

    this.sendToStdout(response);
  }

  /**
   * Send error response to native layer
   */
  private sendErrorResponse(id: string, error: any): void {
    const response: NativeResponse = {
      success: false,
      error: {
        code: error.code || 'UNKNOWN_ERROR',
        message: error.message || 'An error occurred',
        details: error.details,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
      },
      id
    };

    this.sendToStdout(response);
  }

  /**
   * Write JSON message to stdout
   */
  private sendToStdout(message: any): void {
    const json = JSON.stringify(message);
    process.stdout.write(json + '\n');
  }
}
```

### Phase 3: Mobile Backend Initialization

#### 3.1. Create Mobile Backend Entry Point

**File**: `lama/backend/index.ts`

```typescript
/**
 * Mobile Backend - Node.js backend for React Native app
 *
 * Runs embedded in mobile app (via native module).
 * Initializes ONE.core, creates models, registers plans, starts transport.
 */

import { PlanRegistry } from '@refinio/api/PlanRegistry.js';
import { ReactNativeBridgeTransportPlan } from '@refinio/api/transports/ReactNativeBridgeTransportPlan.js';
import { initNodeOneCore } from '../src/initialization/index.js';
import { AppModel } from '../src/models/AppModel.js';

// Import plans
import { ChatPlan } from '@chat/core/plans/ChatPlan.js';
import { ContactsPlan } from '@chat/core/plans/ContactsPlan.js';
import { ExportPlan } from '@chat/core/plans/ExportPlan.js';
import { FeedForwardPlan } from '@chat/core/plans/FeedForwardPlan.js';

/**
 * Initialize backend
 */
async function initializeBackend(): Promise<void> {
  console.log('[MobileBackend] Initializing...');

  // 1. Initialize ONE.core (same as mobile app currently does)
  const nodeOneCore = await initNodeOneCore();
  console.log('[MobileBackend] ONE.core initialized');

  // 2. Create AppModel (orchestrator for all models)
  const appModel = new AppModel(nodeOneCore);
  await appModel.init();
  console.log('[MobileBackend] AppModel initialized');

  // 3. Create PlanRegistry
  const registry = new PlanRegistry({
    devMode: __DEV__,
    enableMetrics: true
  });
  console.log('[MobileBackend] PlanRegistry created');

  // 4. Register plans with dependency injection
  const chatPlan = new ChatPlan(
    nodeOneCore,
    appModel, // Provide AppModel as dependency
    appModel.topicModel,
    appModel.channelManager
  );

  const contactsPlan = new ContactsPlan(
    nodeOneCore,
    appModel.leuteModel,
    appModel.connectionsModel
  );

  const exportPlan = new ExportPlan(
    nodeOneCore,
    appModel.topicModel,
    appModel.leuteModel
  );

  const feedForwardPlan = new FeedForwardPlan(
    nodeOneCore,
    appModel.channelManager
  );

  // Register all operations
  registry.register({
    domain: 'chat',
    method: 'sendMessage',
    plan: chatPlan,
    description: 'Send a message to a topic'
  });

  registry.register({
    domain: 'chat',
    method: 'getHistory',
    plan: chatPlan,
    description: 'Get message history for a topic'
  });

  registry.register({
    domain: 'chat',
    method: 'exportHistory',
    plan: exportPlan,
    description: 'Export topic history'
  });

  registry.register({
    domain: 'contacts',
    method: 'list',
    plan: contactsPlan,
    description: 'List all contacts'
  });

  registry.register({
    domain: 'contacts',
    method: 'create',
    plan: contactsPlan,
    description: 'Create a new contact'
  });

  // ... register more operations

  console.log(`[MobileBackend] Registered ${registry.size} operations`);

  // 5. Create and start React Native bridge transport
  const transport = new ReactNativeBridgeTransportPlan(registry);
  transport.start();

  console.log('[MobileBackend] Backend ready');

  // 6. Setup event forwarding from models to transport
  setupEventForwarding(appModel, transport);
}

/**
 * Forward model events to React Native via transport
 */
function setupEventForwarding(appModel: AppModel, transport: ReactNativeBridgeTransportPlan): void {
  // Forward topic updates
  appModel.topicModel?.onMessagesUpdated.listen((topicId) => {
    transport.emit('topicUpdated', { topicId, timestamp: Date.now() });
  });

  // Forward contact additions
  appModel.leuteModel?.onSomeoneAdded?.listen((personIdHash) => {
    transport.emit('contactAdded', { personIdHash, timestamp: Date.now() });
  });

  // Forward connection establishment
  appModel.connectionsModel?.onConnectionEstablished?.listen((connection) => {
    transport.emit('connectionEstablished', {
      remotePersonId: connection.remotePersonId,
      timestamp: Date.now()
    });
  });

  console.log('[MobileBackend] Event forwarding configured');
}

// Start backend
initializeBackend().catch((error) => {
  console.error('[MobileBackend] Failed to initialize:', error);
  process.exit(1);
});
```

### Phase 4: Mobile App Integration

#### 4.1. Update App Entry Point

**File**: `lama/app/_layout.tsx`

```typescript
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { ReactNativeBridgeTransportAdapter } from '@lama/ui/transport/ReactNativeBridgeTransportAdapter';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

// Create adapter instance (singleton)
const adapter = new ReactNativeBridgeTransportAdapter();

export default function RootLayout() {
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    // Initialize backend
    adapter.initialize()
      .then(() => setIsReady(true))
      .catch(setError);

    // Cleanup on unmount
    return () => {
      adapter.shutdown();
    };
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Text>Failed to initialize: {error.message}</Text>
      </View>
    );
  }

  if (!isReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
        <Text>Initializing...</Text>
      </View>
    );
  }

  return (
    <TransportProvider adapter={adapter}>
      {/* Rest of app layout */}
      <Stack />
    </TransportProvider>
  );
}
```

#### 4.2. Update Components to Use useLamaClient

**Before** (direct model access):

```typescript
// lama/src/components/chat/Chat.tsx
import { useAppModel } from '@src/hooks/useAppModel';
import { useModelState } from '@src/hooks/useModelState';

export function Chat({ topicId }) {
  const { model } = useAppModel();
  const { isReady, error } = useModelState(model, 'AppModel');

  if (!isReady) return <Loading />;

  const sendMessage = async (content: string) => {
    await model.topicModel.sendMessage(topicId, content);
  };

  const messages = model.topicModel.getMessages(topicId);

  return <ChatUI messages={messages} onSend={sendMessage} />;
}
```

**After** (plan invocation):

```typescript
// lama/src/components/chat/Chat.tsx (using lama.ui)
import { useLamaClient, useLamaEvents } from '@lama/ui/hooks/useLamaClient';
import { useState, useEffect } from 'react';

export function Chat({ topicId }) {
  const client = useLamaClient();
  const [messages, setMessages] = useState([]);

  // Load initial messages
  useEffect(() => {
    client.chat.getHistory({ topicId }).then(setMessages);
  }, [topicId]);

  // Subscribe to real-time updates
  useLamaEvents('topicUpdated', (event) => {
    if (event.topicId === topicId) {
      client.chat.getHistory({ topicId }).then(setMessages);
    }
  });

  const sendMessage = async (content: string) => {
    await client.chat.sendMessage({ topicId, content });
  };

  return <ChatUI messages={messages} onSend={sendMessage} />;
}
```

## Migration Strategy

### Incremental Migration Approach

Rather than migrating the entire app at once, we recommend an incremental approach:

1. **Phase 1**: Add transport infrastructure (adapters, native module, backend)
2. **Phase 2**: Migrate one domain at a time (start with exports, then chat, then contacts)
3. **Phase 3**: Keep both patterns working simultaneously during migration
4. **Phase 4**: Complete migration and remove old AppModelProvider

### Dual-Mode Operation

During migration, support both patterns:

```typescript
// AppProvider.tsx - Support both patterns
export function AppProvider({ children }) {
  // Old pattern: AppModelProvider
  const [appModel, setAppModel] = useState<AppModel | null>(null);

  // New pattern: TransportProvider
  const [adapter] = useState(() => new ReactNativeBridgeTransportAdapter());

  useEffect(() => {
    // Initialize backend
    adapter.initialize().then(() => {
      // For backwards compatibility, still create AppModel
      // (will be removed after migration complete)
      initNodeOneCore().then((oneCore) => {
        const model = new AppModel(oneCore);
        model.init().then(() => setAppModel(model));
      });
    });
  }, []);

  return (
    <TransportProvider adapter={adapter}>
      <AppModelContext.Provider value={{ model: appModel, initialized: !!appModel }}>
        {children}
      </AppModelContext.Provider>
    </TransportProvider>
  );
}
```

### Migration Checklist

**Per component migration:**

- [ ] Identify all `useAppModel()` calls
- [ ] Map model operations to plan operations
- [ ] Replace with `useLamaClient()` calls
- [ ] Replace event listeners with `useLamaEvents()`
- [ ] Remove `useModelState()` calls
- [ ] Test functionality end-to-end
- [ ] Remove old model dependencies

**Per domain migration:**

- [ ] Create plan class in `*.core/plans/`
- [ ] Register plan operations in backend `index.ts`
- [ ] Update TypeScript interfaces in `lama.ui`
- [ ] Migrate all components using that domain
- [ ] Add integration tests
- [ ] Document breaking changes

## Plan Operations Mapping

### Chat Domain

| Current Model Operation | Plan Operation | Request | Response |
|------------------------|----------------|---------|----------|
| `topicModel.sendMessage(topicId, content)` | `chat:sendMessage` | `{ topicId, content, attachments? }` | `{ messageId, timestamp }` |
| `topicModel.getMessages(topicId)` | `chat:getHistory` | `{ topicId, limit?, before? }` | `{ messages, hasMore, nextCursor? }` |
| `exportPlan.exportHistory(topicId, format)` | `chat:exportHistory` | `{ topicId, format }` | `{ data, filename }` |

### Contacts Domain

| Current Model Operation | Plan Operation | Request | Response |
|------------------------|----------------|---------|----------|
| `leuteModel.others()` | `contacts:list` | `{}` | `{ contacts: Contact[] }` |
| `leuteModel.addSomeoneElse(personIdHash)` | `contacts:create` | `{ personIdHash }` | `{ contact: Contact }` |
| `inviteManager.generateInvite()` | `contacts:createInvite` | `{ type: 'iop' \| 'iom' }` | `{ inviteUrl, qrCode }` |
| `connectionsModel.pairing.connectUsingInvitation(url)` | `contacts:acceptInvite` | `{ inviteUrl }` | `{ remotePersonId, remoteInstanceId }` |

### AI Domain

| Current Model Operation | Plan Operation | Request | Response |
|------------------------|----------------|---------|----------|
| `aiAssistant.sendMessage(content, context)` | `ai:generateResponse` | `{ topicId, content, context }` | `{ response, analysis }` |
| `llmManager.chat(messages, options)` | `ai:chat` | `{ messages, model, options }` | `{ response, tokenCount }` |

## Testing Strategy

### Unit Tests

Test plans independently without transport:

```typescript
// chat.core/plans/__tests__/ChatPlan.test.ts
import { ChatPlan } from '../ChatPlan.js';

describe('ChatPlan', () => {
  let chatPlan: ChatPlan;
  let mockOneCore: any;
  let mockTopicModel: any;

  beforeEach(() => {
    mockOneCore = createMockOneCore();
    mockTopicModel = createMockTopicModel();
    chatPlan = new ChatPlan(mockOneCore, null, mockTopicModel, null);
  });

  it('should send message', async () => {
    const result = await chatPlan.sendMessage({
      topicId: 'topic-123',
      content: 'Hello world'
    });

    expect(result.messageId).toBeDefined();
    expect(mockTopicModel.sendMessage).toHaveBeenCalledWith('topic-123', 'Hello world');
  });
});
```

### Integration Tests

Test full stack from React Native → Native Module → Backend → Response:

```typescript
// lama/__tests__/integration/chat-integration.test.tsx
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { ReactNativeBridgeTransportAdapter } from '@lama/ui/transport/ReactNativeBridgeTransportAdapter';
import { Chat } from '@src/components/chat/Chat';

describe('Chat Integration', () => {
  let adapter: ReactNativeBridgeTransportAdapter;

  beforeEach(async () => {
    adapter = new ReactNativeBridgeTransportAdapter();
    await adapter.initialize();
  });

  afterEach(async () => {
    await adapter.shutdown();
  });

  it('should send and receive messages', async () => {
    const { getByPlaceholderText, getByText } = render(
      <TransportProvider adapter={adapter}>
        <Chat topicId="topic-123" />
      </TransportProvider>
    );

    // Type and send message
    const input = getByPlaceholderText('Type a message...');
    fireEvent.changeText(input, 'Hello world');
    fireEvent.press(getByText('Send'));

    // Wait for message to appear
    await waitFor(() => {
      expect(getByText('Hello world')).toBeTruthy();
    });
  });
});
```

## Performance Considerations

### Native Module Overhead

**Challenge**: Every plan invocation crosses multiple boundaries:
- React Native → Native Module (JS → Swift/Kotlin)
- Native Module → Node.js (IPC)
- Node.js → Plan execution
- Response flows back

**Optimization strategies:**

1. **Batch operations**: Group multiple operations into single call
2. **Cache aggressively**: Cache frequently accessed data in React Native layer
3. **Use events**: For real-time updates, use event subscriptions instead of polling
4. **Optimize serialization**: Use binary formats (Protobuf) instead of JSON for large payloads

### Memory Management

**Challenge**: Two runtime environments (React Native + Node.js) consume memory.

**Mitigation strategies:**

1. **Lazy initialization**: Don't start Node.js backend until after authentication
2. **Memory limits**: Set Node.js `--max-old-space-size` appropriately
3. **Cleanup**: Properly shutdown backend when app backgrounds/terminates
4. **Monitor**: Track memory usage in both environments

### Startup Time

**Challenge**: Backend initialization adds to app startup time.

**Optimization strategies:**

1. **Deferred init**: Show login screen while backend initializes
2. **Progressive hydration**: Load critical data first, defer non-critical
3. **Preload**: Keep backend running in background (iOS/Android background tasks)

## Risks and Mitigation

### Risk 1: Native Module Stability

**Risk**: Native module crashes could crash entire app.

**Mitigation**:
- Extensive testing on multiple devices/OS versions
- Error boundaries in React Native
- Graceful degradation (offline mode)
- Automatic backend restart on crash

### Risk 2: IPC Complexity

**Risk**: Complex IPC communication may be hard to debug.

**Mitigation**:
- Comprehensive logging at each layer
- Debug mode with message tracing
- Integration tests covering all paths
- Fallback to simpler IPC mechanism if needed

### Risk 3: Platform Differences

**Risk**: iOS and Android native modules may behave differently.

**Mitigation**:
- Test on both platforms early
- Abstract platform-specific code
- Use React Native community modules where possible
- Maintain platform parity through tests

### Risk 4: Performance Degradation

**Risk**: Extra IPC hops may slow down operations.

**Mitigation**:
- Profile early and often
- Benchmark against current implementation
- Optimize hot paths (message sending)
- Use batching and caching aggressively

## Success Criteria

The migration will be considered successful when:

1. **Functional parity**: All features work exactly as before
2. **Code reuse**: 80%+ of UI code shared with `lama.ui`
3. **Performance**: No noticeable performance degradation (<100ms added latency)
4. **Stability**: No increase in crash rate
5. **Maintainability**: Reduced codebase size due to shared components
6. **Test coverage**: 80%+ coverage of plan operations

## Timeline Estimate

**Phase 1: Infrastructure** (2-3 weeks)
- Create transport adapters
- Implement native modules
- Setup backend initialization
- Integration testing

**Phase 2: Plan Migration** (3-4 weeks)
- Create plan classes for all domains
- Register operations
- Map current operations
- Unit tests

**Phase 3: Component Migration** (4-6 weeks)
- Migrate components incrementally
- Replace AppModel calls with useLamaClient
- Update state management
- Integration tests

**Phase 4: Cleanup** (1-2 weeks)
- Remove AppModelProvider
- Remove unused model code
- Documentation
- Final testing

**Total**: 10-15 weeks for complete migration

## Conclusion

Migrating the mobile app to the unified plan system is a significant but worthwhile effort. The benefits of code reuse, consistent behavior, and maintainability outweigh the complexity of the migration. By following an incremental approach and maintaining dual-mode operation during migration, we can minimize risk while achieving the architectural goals.

The key insights are:

1. **Plans are universal** - Same business logic works everywhere
2. **Transport is an adapter** - Native module + IPC is just another transport
3. **UI is shared** - `lama.ui` components work unchanged
4. **Migration is incremental** - Domain by domain, component by component
5. **Testing is critical** - Comprehensive tests at every layer

This migration positions the mobile app to benefit from all future improvements to the unified plan system, including new features, performance optimizations, and architectural enhancements.

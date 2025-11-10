# Technology Decisions: Unified Plan System Architecture

**Feature**: 008-unified-plan-system
**Date**: 2025-11-07
**Status**: Phase 0 Complete

## Overview

This document captures technology decisions for the Unified Plan System Architecture refactoring. All decisions align with LAMA engineering principles: fail fast (no fallbacks), use what you have first, platform-agnostic core, and fix don't mitigate.

---

## 1. Plan Registration Pattern

### Decision
**Explicit registry calls with metadata objects** - no decorators

```typescript
// packages/refinio.api/src/PlanRegistry.ts
export class PlanRegistry {
  private plans = new Map<string, PlanMetadata>();

  register(metadata: PlanMetadata): void {
    const { domain, method, plan, requestSchema, responseSchema } = metadata;
    const operationName = `${domain}:${method}`;

    if (this.plans.has(operationName)) {
      throw new Error(`Operation collision: ${operationName} already registered`);
    }

    this.plans.set(operationName, metadata);
  }

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const metadata = this.plans.get(operation);
    if (!metadata) {
      throw new Error(`Unknown operation: ${operation}`);
    }

    // Runtime validation
    metadata.requestSchema.parse(request);

    // Invoke plan method
    const result = await metadata.plan[metadata.method](request);

    // Validate response
    return metadata.responseSchema.parse(result);
  }
}

// Platform initialization (e.g., lama.electron/main/index.ts)
const registry = new PlanRegistry();
const chatPlan = new ChatPlan(nodeOneCore);

registry.register({
  domain: 'chat',
  method: 'sendMessage',
  plan: chatPlan,
  requestSchema: SendMessageRequestSchema, // Zod schema
  responseSchema: SendMessageResponseSchema
});
```

### Rationale
1. **Aligns with existing refinio.api HandlerRegistry** - LAMA already uses explicit registration
2. **Fail-fast collision detection** - throws on duplicate registration
3. **Runtime validation** - catches type errors at transport boundary
4. **No decorator magic** - explicit, traceable, debuggable
5. **Platform-agnostic** - works in all JS environments (Node.js, browser, React Native)

### Alternatives Considered
- **Decorators (@operation)**: Rejected - requires experimental TypeScript features, magic behavior, harder to debug
- **Automatic discovery**: Rejected - implicit, fragile, violates "fail fast" principle

### Implementation Notes
- Enforce `domain:method` naming convention via registration validation
- Store metadata including schemas for runtime type checking
- Support operation introspection via `registry.list()` for debugging and CLI help

---

## 2. Type Safety Across Transports

### Decision
**Shared TypeScript interfaces + Zod schemas for runtime validation**

```typescript
// packages/refinio.api/src/types/operations.ts
import { z } from 'zod';
import type { SHA256IdHash } from '@refinio/one.core';

export const SendMessageRequestSchema = z.object({
  topicId: z.string(), // SHA256IdHash<Topic> branded type
  content: z.string(),
  attachments: z.array(z.string()).optional()
});

export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const SendMessageResponseSchema = z.object({
  messageId: z.string(), // SHA256IdHash<Message>
  timestamp: z.number()
});

export type SendMessageResponse = z.infer<typeof SendMessageResponseSchema>;

// lama.ui can import these types directly
import type { SendMessageRequest, SendMessageResponse } from '@refinio/api/types/operations';
```

### Rationale
1. **Leverages existing pattern** - All LAMA plans already use TypeScript interfaces
2. **Runtime safety** - Zod validates at transport boundary (HTTP, IPC)
3. **Single source of truth** - Types and validation from same schemas
4. **Fail fast** - Invalid requests rejected before reaching business logic
5. **Developer experience** - IDE autocomplete, type errors at compile time

### Alternatives Considered
- **Generate TypeScript from OpenAPI**: Rejected - OpenAPI would be secondary artifact, adds build step
- **No runtime validation**: Rejected - violates "fail fast" (HTTP clients are untrusted)
- **JSON Schema**: Rejected - Zod provides better TypeScript integration

### Implementation Notes
- Place shared types in `packages/refinio.api/src/types/operations.ts`
- Export both Zod schemas (for validation) and inferred types (for TypeScript)
- Transport plans validate requests before invoking business logic

---

## 3. Error Handling Strategy

### Decision
**Throw exceptions with structured error classes**

```typescript
// packages/refinio.api/src/errors.ts
export class PlanError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: Record<string, any>
  ) {
    super(message);
    this.name = 'PlanError';
  }
}

export class ValidationError extends PlanError {
  constructor(message: string, details?: Record<string, any>) {
    super(message, 'VALIDATION_ERROR', details);
    this.name = 'ValidationError';
  }
}

// Chat plan (chat.core/plans/ChatPlan.ts)
async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
  const topic = await this.oneCore.getTopic(request.topicId);
  if (!topic) {
    throw new PlanError(
      `Topic not found: ${request.topicId}`,
      'TOPIC_NOT_FOUND',
      { topicId: request.topicId }
    );
  }
  // ... rest of implementation
}

// Transport plan (refinio.api/transports/HTTPTransportPlan.ts)
app.post('/api/:operation', async (req, res) => {
  try {
    const result = await this.registry.invoke(req.params.operation, req.body);
    res.json({ success: true, result });
  } catch (error) {
    if (error instanceof PlanError) {
      res.status(400).json({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          details: process.env.NODE_ENV === 'development' ? error.details : undefined,
          stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        }
      });
    } else {
      // Unexpected error
      res.status(500).json({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred',
          stack: process.env.NODE_ENV === 'development' ? (error as Error).stack : undefined
        }
      });
    }
  }
});
```

### Rationale
1. **Matches existing LAMA code** - 100% of existing plans throw exceptions
2. **Fail fast principle** - No silent failures, no Result<T, E> wrapping
3. **Clean business logic** - Plans don't handle transport-specific error formatting
4. **Structured errors** - Error codes enable client-side error handling
5. **Development friendly** - Stack traces in dev mode, sanitized in production

### Alternatives Considered
- **Result<T, E> pattern**: Rejected - Not used anywhere in LAMA, requires wrapping all async operations
- **Error codes in responses**: Rejected - Loses stack traces, violates TypeScript error handling patterns

### Implementation Notes
- Define error hierarchy in `refinio.api/src/errors.ts`
- Transport plans catch exceptions and format per protocol (HTTP status codes, IPC rejections)
- Coordination plans can catch and retry or rollback on specific error codes

---

## 4. Streaming Support

### Decision
**AsyncIterator for streaming responses + EventEmitter for progress events**

```typescript
// Atomic plan with streaming (lama.core/handlers/AIAssistantHandler.ts - existing pattern)
async *generateResponse(request: GenerateRequest): AsyncIterableIterator<string> {
  const stream = await this.llmManager.streamCompletion(request.prompt);

  for await (const chunk of stream) {
    yield chunk.content;
  }
}

// Coordination plan that emits progress
import { EventEmitter } from 'events';

export class ConversationPlan extends EventEmitter {
  constructor(private api: PlanRegistry, private oneCore: any) {
    super();
  }

  async sendWithAnalysis(request: ConversationRequest): Promise<ConversationResponse> {
    this.emit('progress', { step: 'sending', percent: 0 });

    const chatResult = await this.api.invoke('chat:sendMessage', {
      topicId: request.topicId,
      content: request.content
    });

    this.emit('progress', { step: 'analyzing', percent: 33 });

    const analysis = await this.api.invoke('topicAnalysis:analyze', {
      topicId: request.topicId,
      messageId: chatResult.messageId
    });

    this.emit('progress', { step: 'generating', percent: 66 });

    // Stream AI response
    for await (const chunk of this.api.invoke('ai:generateStream', { context: analysis })) {
      this.emit('ai:chunk', chunk);
    }

    this.emit('progress', { step: 'complete', percent: 100 });

    return { chatResult, analysis };
  }
}

// HTTP transport adapts to Server-Sent Events
app.get('/api/stream/:operation', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');

  const stream = this.registry.invoke(req.params.operation, req.query);

  for await (const chunk of stream) {
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  }

  res.end();
});

// WebWorker transport adapts to postMessage
worker.onmessage = async (e) => {
  const { id, operation, request } = e.data;

  if (operation.endsWith(':stream')) {
    const stream = await registry.invoke(operation, request);
    for await (const chunk of stream) {
      postMessage({ id, type: 'chunk', data: chunk });
    }
    postMessage({ id, type: 'complete' });
  } else {
    const result = await registry.invoke(operation, request);
    postMessage({ id, type: 'result', data: result });
  }
};
```

### Rationale
1. **Builds on existing AIPlan streaming** - AI assistant already uses AsyncIterator
2. **AsyncIterator for data streams** - Natural fit for AI generation, large data transfers
3. **EventEmitter for progress** - Coordination plans report multi-step progress
4. **Transport-agnostic** - Each transport adapts to native streaming (SSE, postMessage, etc.)
5. **Clean cancellation** - AsyncIterator supports `return()` for early termination

### Alternatives Considered
- **Observable (RxJS)**: Rejected - Heavy dependency, overkill for use case
- **EventEmitter only**: Rejected - Awkward for data streams, no backpressure
- **Callbacks**: Rejected - Hard to compose, error-prone

### Implementation Notes
- Streaming operations use suffix convention (e.g., `ai:generateStream`)
- HTTP transport uses Server-Sent Events for browser compatibility
- WebWorker transport buffers chunks in postMessage
- React Native bridge may need special handling (evaluate in Phase 5)

---

## 5. State Management

### Decision
**Platform-specific state management + stateless transport adapters**

```typescript
// lama.ui components are platform-specific, not shared
// Electron renderer (lama.electron/renderer/src/App.tsx)
import { create } from 'zustand';

interface AppState {
  currentTopicId: string | null;
  setCurrentTopic: (id: string) => void;
}

const useAppStore = create<AppState>((set) => ({
  currentTopicId: null,
  setCurrentTopic: (id) => set({ currentTopicId: id })
}));

// Transport adapter is stateless (lama.ui/transport/IPCTransportAdapter.ts)
export class IPCTransportAdapter implements TransportAdapter {
  // No state - just forwards operations
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    return window.electronAPI.invoke(operation, request);
  }
}

// Connection state management in adapter (if needed)
export class HTTPTransportAdapter implements TransportAdapter {
  private connectionState: 'connected' | 'disconnected' | 'reconnecting' = 'connected';
  private offlineQueue: Array<{ operation: string; request: any; resolve: Function; reject: Function }> = [];

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    if (this.connectionState === 'disconnected') {
      // Queue for offline support
      return new Promise((resolve, reject) => {
        this.offlineQueue.push({ operation, request, resolve, reject });
      });
    }

    try {
      const response = await fetch(`${this.baseUrl}/api/${operation}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request)
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const { success, result, error } = await response.json();

      if (!success) {
        throw new PlanError(error.message, error.code, error.details);
      }

      return result;
    } catch (error) {
      this.handleConnectionError(error);
      throw error;
    }
  }

  private handleConnectionError(error: any): void {
    if (error.message.includes('fetch')) {
      this.connectionState = 'reconnecting';
      // Start exponential backoff reconnection
      this.scheduleReconnect();
    }
  }
}

// Plans in refinio.api are stateless (or manage state via ONE.core)
export class ChatPlan {
  constructor(private oneCore: any) {} // State lives in ONE.core

  async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
    // All state operations via ONE.core
    const message = await storeVersionedObject({
      $type$: 'Message',
      content: request.content,
      // ...
    });

    return { messageId: message.idHash, timestamp: Date.now() };
  }
}
```

### Rationale
1. **Reflects current architecture** - lama.ui is not actually shared (each platform has custom UI)
2. **Platform-specific optimizations** - Electron can use different state management than browser
3. **Stateless transport adapters** - Connection state is adapter concern, not business logic
4. **ONE.core for data state** - All persistent state lives in content-addressed storage
5. **Fail fast on offline** - HTTP adapter queues or rejects (no silent fallbacks)

### Alternatives Considered
- **Shared Redux store**: Rejected - lama.ui is not actually shared across platforms today
- **State in plans**: Rejected - Violates platform-agnostic principle

### Implementation Notes
- Transport adapters handle connection state (reconnection, offline queuing)
- UI state management is platform-specific (Zustand, Context, Redux - developer choice)
- Plans remain stateless - all data via ONE.core or injected dependencies

---

## 6. Authentication & Authorization

### Decision
**Context injection + plan-level auth checks**

```typescript
// Authentication context (refinio.api/src/types/context.ts)
export interface AuthContext {
  userId: SHA256IdHash<Person>;
  sessionId: string;
  capabilities: string[]; // e.g., ['chat:send', 'chat:read', 'admin:*']
}

export interface PlanContext {
  auth: AuthContext;
  requestId: string;
  timestamp: number;
}

// Transport plan extracts auth (refinio.api/transports/HTTPTransportPlan.ts)
app.post('/api/:operation', async (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Missing auth token' } });
  }

  const auth = await this.authService.validateToken(token);

  if (!auth) {
    return res.status(401).json({ success: false, error: { code: 'INVALID_TOKEN', message: 'Invalid or expired token' } });
  }

  const context: PlanContext = {
    auth,
    requestId: randomUUID(),
    timestamp: Date.now()
  };

  try {
    const result = await this.registry.invoke(req.params.operation, req.body, context);
    res.json({ success: true, result });
  } catch (error) {
    // Error handling...
  }
});

// Plan registry passes context (refinio.api/src/PlanRegistry.ts)
async invoke<TRequest, TResponse>(
  operation: string,
  request: TRequest,
  context: PlanContext
): Promise<TResponse> {
  const metadata = this.plans.get(operation);

  if (!metadata) {
    throw new PlanError(`Unknown operation: ${operation}`, 'UNKNOWN_OPERATION');
  }

  // Check capabilities
  if (metadata.requiredCapability && !context.auth.capabilities.includes(metadata.requiredCapability)) {
    throw new PlanError(
      `Insufficient permissions for ${operation}`,
      'FORBIDDEN',
      { required: metadata.requiredCapability, actual: context.auth.capabilities }
    );
  }

  // Validate request
  metadata.requestSchema.parse(request);

  // Invoke with context
  const result = await metadata.plan[metadata.method](request, context);

  return metadata.responseSchema.parse(result);
}

// Business logic plan (chat.core/plans/ChatPlan.ts)
async sendMessage(request: SendMessageRequest, context: PlanContext): Promise<SendMessageResponse> {
  // Use auth context for access control
  const topic = await this.oneCore.getTopic(request.topicId);

  if (!topic) {
    throw new PlanError(`Topic not found: ${request.topicId}`, 'TOPIC_NOT_FOUND');
  }

  // Check if user has access to topic
  const hasAccess = await this.oneCore.hasAccess(context.auth.userId, topic);

  if (!hasAccess) {
    throw new PlanError(`Access denied to topic: ${request.topicId}`, 'ACCESS_DENIED');
  }

  // Proceed with business logic...
}
```

### Rationale
1. **Builds on refinio.api auth infrastructure** - Already has token validation, session management
2. **Transport-level auth extraction** - HTTP, IPC, stdio each extract auth differently
3. **Plan-level access control** - Business logic decides permissions (access to topics, etc.)
4. **Fail fast on auth failures** - Throws before reaching business logic
5. **Capability-based authorization** - Flexible, composable permissions

### Alternatives Considered
- **Auth only in transport plans**: Rejected - Business logic needs user context for data access
- **Middleware pattern**: Rejected - Adds complexity, transport plans can handle auth directly

### Implementation Notes
- HTTP transport supports JWT (Bearer tokens) + session cookies + API keys
- IPC transport uses Electron session (user already authenticated by OS)
- stdio transport uses environment variables or credential files
- Plans receive optional `context` parameter with auth info

---

## 7. Development Experience

### Decision
**HMR via plan re-registration + runtime introspection + explicit versioning**

```typescript
// Hot module replacement (lama.electron/main/index.ts in dev mode)
if (process.env.NODE_ENV === 'development') {
  const chokidar = require('chokidar');

  chokidar.watch('src/plans/**/*.ts').on('change', async (path) => {
    console.log(`Plan changed: ${path}`);

    // Clear require cache
    delete require.cache[require.resolve(path)];

    // Re-import and re-register
    const { ChatPlan } = await import(path);
    const chatPlan = new ChatPlan(nodeOneCore);

    registry.register({
      domain: 'chat',
      method: 'sendMessage',
      plan: chatPlan,
      requestSchema: SendMessageRequestSchema,
      responseSchema: SendMessageResponseSchema,
      version: '1.0.0' // Explicit versioning
    });

    console.log('Plan reloaded: chat:sendMessage');
  });
}

// Runtime introspection (refinio.api/src/PlanRegistry.ts)
export class PlanRegistry {
  list(): OperationMetadata[] {
    return Array.from(this.plans.entries()).map(([name, metadata]) => ({
      operation: name,
      domain: metadata.domain,
      method: metadata.method,
      version: metadata.version,
      requiredCapability: metadata.requiredCapability,
      requestSchema: metadata.requestSchema.describe(), // Zod schema description
      responseSchema: metadata.responseSchema.describe(),
      streaming: metadata.streaming ?? false
    }));
  }

  describe(operation: string): OperationMetadata | null {
    const metadata = this.plans.get(operation);
    if (!metadata) return null;

    return {
      operation,
      domain: metadata.domain,
      method: metadata.method,
      version: metadata.version,
      requestSchema: metadata.requestSchema.describe(),
      responseSchema: metadata.responseSchema.describe()
    };
  }
}

// CLI introspection (refinio.cli)
$ refinio-api list-operations
chat:sendMessage (v1.0.0) - Send a message to a topic
  Request: { topicId: string, content: string, attachments?: string[] }
  Response: { messageId: string, timestamp: number }
  Capability: chat:send

chat:getHistory (v1.0.0) - Get message history for a topic
  Request: { topicId: string, limit?: number, before?: string }
  Response: { messages: Message[], hasMore: boolean }
  Capability: chat:read

$ refinio-api describe chat:sendMessage
Operation: chat:sendMessage
Version: 1.0.0
Domain: chat
Method: sendMessage
Streaming: false
Required Capability: chat:send

Request Schema:
  topicId (required): string - SHA256IdHash<Topic>
  content (required): string - Message content
  attachments (optional): string[] - Attachment hashes

Response Schema:
  messageId (required): string - SHA256IdHash<Message>
  timestamp (required): number - Unix timestamp

// Explicit version negotiation (client-side)
const client = new LamaClient(transport, { requiredVersion: '1.0.0' });

await client.invoke('chat:sendMessage', request); // Validates version compatibility
```

### Rationale
1. **HMR for rapid iteration** - Developer can modify plans without restarting app
2. **Runtime introspection** - Debugging, CLI help, API documentation from live registry
3. **Explicit versioning** - Track breaking changes, support version negotiation
4. **Fail fast on version mismatch** - Client rejects incompatible API versions
5. **Developer-friendly errors** - Clear messages when operation not found or schema mismatch

### Alternatives Considered
- **Automatic versioning from git tags**: Rejected - Too implicit, hard to track breaking changes
- **No versioning**: Rejected - Makes migration and compatibility tracking harder

### Implementation Notes
- HMR only in development mode (no production overhead)
- Versioning follows semver (MAJOR.MINOR.PATCH)
- Introspection endpoint for HTTP transport (`GET /api/operations`)
- CLI tool (`refinio-api`) uses stdio transport for introspection

---

## 8. Testing Strategy

### Decision
**Multi-layer testing: Unit (mocked ONE.core) + Integration (real ONE.core) + Contract (transport conformance)**

```typescript
// Unit test with mocked ONE.core (chat.core/plans/ChatPlan.test.ts)
import { describe, it, expect, vi } from 'vitest';
import { ChatPlan } from './ChatPlan';

describe('ChatPlan', () => {
  it('should send message to topic', async () => {
    const mockOneCore = {
      getTopic: vi.fn().mockResolvedValue({ id: 'topic-123' }),
      hasAccess: vi.fn().mockResolvedValue(true),
      storeVersionedObject: vi.fn().mockResolvedValue({ idHash: 'msg-456' })
    };

    const chatPlan = new ChatPlan(mockOneCore);
    const context: PlanContext = {
      auth: { userId: 'user-789', sessionId: 'sess-123', capabilities: ['chat:send'] },
      requestId: 'req-001',
      timestamp: Date.now()
    };

    const result = await chatPlan.sendMessage(
      { topicId: 'topic-123', content: 'Hello' },
      context
    );

    expect(result.messageId).toBe('msg-456');
    expect(mockOneCore.storeVersionedObject).toHaveBeenCalledWith(
      expect.objectContaining({ content: 'Hello' })
    );
  });

  it('should throw when topic not found', async () => {
    const mockOneCore = {
      getTopic: vi.fn().mockResolvedValue(null)
    };

    const chatPlan = new ChatPlan(mockOneCore);
    const context: PlanContext = {
      auth: { userId: 'user-789', sessionId: 'sess-123', capabilities: ['chat:send'] },
      requestId: 'req-001',
      timestamp: Date.now()
    };

    await expect(chatPlan.sendMessage(
      { topicId: 'topic-999', content: 'Hello' },
      context
    )).rejects.toThrow('Topic not found');
  });
});

// Integration test with real ONE.core (test/integration/008-unified-plan-system/test-plan-registry.js)
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { PlanRegistry } from '../../../packages/refinio.api/src/PlanRegistry.js';
import { ChatPlan } from '../../../chat.core/plans/ChatPlan.js';
import { createOneInstance } from '../helpers/one-instance.js';

describe('Plan Registry Integration', () => {
  let oneInstance;
  let registry;

  before(async () => {
    oneInstance = await createOneInstance({ tmpDir: '/tmp/test-registry' });
    registry = new PlanRegistry();

    const chatPlan = new ChatPlan(oneInstance);
    registry.register({
      domain: 'chat',
      method: 'sendMessage',
      plan: chatPlan,
      requestSchema: SendMessageRequestSchema,
      responseSchema: SendMessageResponseSchema,
      version: '1.0.0'
    });
  });

  after(async () => {
    await oneInstance.shutdown();
  });

  it('should send message through registry', async () => {
    const context = {
      auth: { userId: oneInstance.identity.idHash, sessionId: 'test', capabilities: ['chat:send'] },
      requestId: 'test-001',
      timestamp: Date.now()
    };

    const result = await registry.invoke('chat:sendMessage', {
      topicId: 'some-topic',
      content: 'Integration test message'
    }, context);

    assert.ok(result.messageId);
    assert.ok(result.timestamp);
  });
});

// Contract test for transport conformance (packages/refinio.api/tests/integration/transport-plans.test.ts)
import { describe, it, expect } from 'vitest';
import { IPCTransportPlan } from '../../src/transports/IPCTransportPlan';
import { HTTPTransportPlan } from '../../src/transports/HTTPTransportPlan';
import { StdioTransportPlan } from '../../src/transports/StdioTransportPlan';

const transportPlans = [
  { name: 'IPC', plan: IPCTransportPlan },
  { name: 'HTTP', plan: HTTPTransportPlan },
  { name: 'stdio', plan: StdioTransportPlan }
];

describe.each(transportPlans)('$name Transport Plan', ({ name, plan: TransportPlan }) => {
  it('should route operations to registry', async () => {
    const mockRegistry = {
      invoke: vi.fn().mockResolvedValue({ success: true, data: 'test' })
    };

    const transport = new TransportPlan(mockRegistry);

    // Test transport-specific invocation
    const result = await transport.handleRequest('chat:sendMessage', { content: 'test' });

    expect(mockRegistry.invoke).toHaveBeenCalledWith('chat:sendMessage', expect.any(Object));
    expect(result).toEqual({ success: true, data: 'test' });
  });

  it('should handle errors gracefully', async () => {
    const mockRegistry = {
      invoke: vi.fn().mockRejectedValue(new PlanError('Test error', 'TEST_ERROR'))
    };

    const transport = new TransportPlan(mockRegistry);

    const result = await transport.handleRequest('chat:sendMessage', { content: 'test' });

    expect(result.success).toBe(false);
    expect(result.error.code).toBe('TEST_ERROR');
  });
});
```

### Rationale
1. **Follows existing LAMA integration tests** - test/integration/ already uses real ONE.core
2. **Unit tests isolate plan logic** - Mocked ONE.core for fast, focused tests
3. **Integration tests verify end-to-end** - Real ONE.core, multi-peer scenarios
4. **Contract tests ensure transport conformance** - All transports handle operations identically
5. **Fail fast on test failures** - No "flaky test" mitigation, fix root causes

### Alternatives Considered
- **Only integration tests**: Rejected - Too slow for TDD workflow
- **Only unit tests**: Rejected - Doesn't catch ONE.core integration issues
- **Snapshot testing**: Rejected - Fragile, hard to debug

### Implementation Notes
- Unit tests use Vitest (fast, modern, ESM-native)
- Integration tests use Node.js test runner (no extra dependencies)
- Mock ONE.core provides minimal interface (getTopic, storeVersionedObject, hasAccess)
- Contract tests validate all transports handle same operations

---

## 9. React Native Bridge Implementation

### Decision
**Turbo Modules (modern React Native) + AsyncIterator adapter for streaming**

```typescript
// Native module interface (lama.mobile/src/native/LamaAPIModule.ts)
import { TurboModule, TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  invoke(operation: string, request: string): Promise<string>; // JSON-serialized
  invokeStream(operation: string, request: string): Promise<number>; // Returns stream ID
  nextStreamChunk(streamId: number): Promise<string | null>; // null = stream end
  cancelStream(streamId: number): void;
}

export default TurboModuleRegistry.get<Spec>('LamaAPI');

// React Native transport adapter (lama.ui/transport/ReactNativeBridgeTransportAdapter.ts)
import { NativeModules } from 'react-native';
import type { TransportAdapter } from './TransportAdapter';

export class ReactNativeBridgeTransportAdapter implements TransportAdapter {
  private lamaAPI = NativeModules.LamaAPI;

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const requestJson = JSON.stringify(request);
    const responseJson = await this.lamaAPI.invoke(operation, requestJson);
    return JSON.parse(responseJson);
  }

  async *invokeStream<TRequest, TChunk>(
    operation: string,
    request: TRequest
  ): AsyncIterableIterator<TChunk> {
    const requestJson = JSON.stringify(request);
    const streamId = await this.lamaAPI.invokeStream(operation, requestJson);

    try {
      while (true) {
        const chunkJson = await this.lamaAPI.nextStreamChunk(streamId);

        if (chunkJson === null) {
          break; // Stream ended
        }

        yield JSON.parse(chunkJson);
      }
    } finally {
      // Cleanup on early termination
      this.lamaAPI.cancelStream(streamId);
    }
  }
}

// iOS native module (lama.mobile/ios/LamaAPI/LamaAPIModule.mm)
#import "LamaAPIModule.h"
#import <React/RCTBridge+Private.h>

@implementation LamaAPIModule

RCT_EXPORT_MODULE(LamaAPI)

RCT_EXPORT_METHOD(invoke:(NSString *)operation
                  request:(NSString *)requestJson
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  // Call Node.js backend via IPC or embedded runtime
  [self.backend invoke:operation request:requestJson completion:^(NSString *responseJson, NSError *error) {
    if (error) {
      reject(@"INVOKE_ERROR", error.localizedDescription, error);
    } else {
      resolve(responseJson);
    }
  }];
}

RCT_EXPORT_METHOD(invokeStream:(NSString *)operation
                  request:(NSString *)requestJson
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  // Start stream, return stream ID
  NSNumber *streamId = [self.backend startStream:operation request:requestJson];
  resolve(streamId);
}

RCT_EXPORT_METHOD(nextStreamChunk:(nonnull NSNumber *)streamId
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  [self.backend nextChunk:streamId completion:^(NSString *chunkJson, BOOL isEnd) {
    resolve(isEnd ? [NSNull null] : chunkJson);
  }];
}

@end

// Android native module (lama.mobile/android/app/src/main/java/LamaAPIModule.kt)
package com.lama.mobile

import com.facebook.react.bridge.*
import com.facebook.react.module.annotations.ReactModule

@ReactModule(name = "LamaAPI")
class LamaAPIModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  override fun getName() = "LamaAPI"

  @ReactMethod
  fun invoke(operation: String, requestJson: String, promise: Promise) {
    // Call backend (Node.js runtime or native Plan Registry)
    backend.invoke(operation, requestJson) { responseJson, error ->
      if (error != null) {
        promise.reject("INVOKE_ERROR", error.message, error)
      } else {
        promise.resolve(responseJson)
      }
    }
  }

  @ReactMethod
  fun invokeStream(operation: String, requestJson: String, promise: Promise) {
    val streamId = backend.startStream(operation, requestJson)
    promise.resolve(streamId)
  }

  @ReactMethod
  fun nextStreamChunk(streamId: Int, promise: Promise) {
    backend.nextChunk(streamId) { chunkJson, isEnd ->
      promise.resolve(if (isEnd) null else chunkJson)
    }
  }
}
```

### Rationale
1. **Turbo Modules are modern React Native** - Better performance, type safety vs legacy modules
2. **JSON serialization** - Simple, reliable, no complex marshalling
3. **AsyncIterator adapter** - Streaming works like other transports (HTTP SSE, WebWorker postMessage)
4. **Fail fast on errors** - Promise rejection propagates to UI
5. **Expo compatibility** - Turbo Modules supported in Expo SDK 50+

### Alternatives Considered
- **Legacy native modules**: Rejected - Turbo Modules have better performance and DX
- **Direct JSI bindings**: Rejected - Too low-level, complex error handling
- **WebView bridge**: Rejected - Slow, awkward API

### Implementation Notes
- Evaluate in Phase 5 (Expo mobile implementation)
- May need fallback to legacy modules if Expo support immature
- Stream cancellation important for React Native (limited memory)
- Consider embedding Node.js runtime (e.g., nodejs-mobile) vs native Plan Registry implementation

---

## 10. Performance Optimization

### Decision
**Measure-first approach: Profile, optimize hot paths, consider bypass only if needed**

```typescript
// Profiling middleware (refinio.api/src/PlanRegistry.ts)
export class PlanRegistry {
  private metrics = new Map<string, OperationMetrics>();

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest,
    context: PlanContext
  ): Promise<TResponse> {
    const startTime = performance.now();

    try {
      const metadata = this.plans.get(operation);
      if (!metadata) {
        throw new PlanError(`Unknown operation: ${operation}`, 'UNKNOWN_OPERATION');
      }

      // Validation overhead
      const validationStart = performance.now();
      metadata.requestSchema.parse(request);
      const validationTime = performance.now() - validationStart;

      // Plan execution
      const executionStart = performance.now();
      const result = await metadata.plan[metadata.method](request, context);
      const executionTime = performance.now() - executionStart;

      // Response validation
      const responseValidationStart = performance.now();
      const validatedResult = metadata.responseSchema.parse(result);
      const responseValidationTime = performance.now() - responseValidationStart;

      // Update metrics
      const totalTime = performance.now() - startTime;
      this.updateMetrics(operation, {
        totalTime,
        validationTime,
        executionTime,
        responseValidationTime,
        success: true
      });

      // Log slow operations
      if (totalTime > 100) {
        console.warn(`Slow operation: ${operation} took ${totalTime.toFixed(2)}ms`, {
          validation: validationTime.toFixed(2),
          execution: executionTime.toFixed(2),
          responseValidation: responseValidationTime.toFixed(2)
        });
      }

      return validatedResult;
    } catch (error) {
      const totalTime = performance.now() - startTime;
      this.updateMetrics(operation, { totalTime, success: false });
      throw error;
    }
  }

  getMetrics(operation?: string): OperationMetrics | Map<string, OperationMetrics> {
    if (operation) {
      return this.metrics.get(operation);
    }
    return this.metrics;
  }
}

// Singleton plan instances (refinio.api/src/PlanRegistry.ts)
export class PlanRegistry {
  private plans = new Map<string, PlanMetadata>();
  private planInstances = new Map<string, any>(); // Reuse plan instances

  register(metadata: PlanMetadata): void {
    const { domain, method, plan } = metadata;
    const operationName = `${domain}:${method}`;

    // Store plan instance (singleton pattern)
    const planKey = plan.constructor.name;
    if (!this.planInstances.has(planKey)) {
      this.planInstances.set(planKey, plan);
    }

    // Store metadata with shared plan instance
    this.plans.set(operationName, {
      ...metadata,
      plan: this.planInstances.get(planKey)
    });
  }
}

// Direct invocation bypass (if profiling shows registry overhead >5%)
// packages/refinio.api/src/DirectPlanInvoker.ts (only create if needed)
export class DirectPlanInvoker {
  constructor(private chatPlan: ChatPlan) {}

  // Bypass registry for hot path
  async sendMessageDirect(request: SendMessageRequest, context: PlanContext): Promise<SendMessageResponse> {
    // Skip validation, go straight to plan
    return this.chatPlan.sendMessage(request, context);
  }
}

// Use direct invoker only where profiling proves necessary
// lama.electron/main/index.ts
const registry = new PlanRegistry();
const chatPlan = new ChatPlan(nodeOneCore);

registry.register({
  domain: 'chat',
  method: 'sendMessage',
  plan: chatPlan,
  requestSchema: SendMessageRequestSchema,
  responseSchema: SendMessageResponseSchema
});

// If profiling shows registry overhead matters:
// const directInvoker = new DirectPlanInvoker(chatPlan);
// ipcMain.handle('chat:sendMessage:fast', async (event, request) => {
//   return directInvoker.sendMessageDirect(request, context);
// });
```

### Rationale
1. **Measure first** - No premature optimization, profile to identify hot paths
2. **Singleton plans** - Reuse instances (most plans are stateless)
3. **Profiling built-in** - Tracks validation, execution, total time per operation
4. **Bypass only if needed** - Direct invocation available but not default
5. **Fail fast on slow operations** - Log warnings for >100ms operations

### Alternatives Considered
- **Always bypass registry**: Rejected - Loses validation, introspection, error handling
- **Per-request plan instances**: Rejected - Unnecessary allocation overhead
- **No profiling**: Rejected - Can't optimize without data

### Implementation Notes
- Profile in Phase 1 (lama.cube migration) to establish baselines
- Track metrics per operation (p50, p95, p99 latencies)
- Consider direct invocation only if registry overhead >5% of total time
- Streaming operations may need special handling (backpressure, buffering)

---

## Summary

All 10 technology decisions completed and aligned with LAMA engineering principles:

1. **✅ Plan Registration**: Explicit registry with metadata - no decorators
2. **✅ Type Safety**: Shared TypeScript interfaces + Zod validation
3. **✅ Error Handling**: Throw exceptions with structured error classes
4. **✅ Streaming**: AsyncIterator + EventEmitter hybrid
5. **✅ State Management**: Platform-specific + stateless transport adapters
6. **✅ Auth & Authorization**: Context injection + plan-level checks
7. **✅ Development Experience**: HMR + introspection + explicit versioning
8. **✅ Testing Strategy**: Multi-layer (unit + integration + contract)
9. **✅ React Native Bridge**: Turbo Modules + AsyncIterator adapter
10. **✅ Performance**: Measure-first, singleton plans, optional bypass

**Status**: Phase 0 Complete ✅
**Next**: Phase 1 - Generate data-model.md, contracts/, quickstart.md

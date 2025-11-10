# Data Model: Unified Plan System Architecture

**Feature**: 008-unified-plan-system
**Date**: 2025-11-07
**Status**: Phase 1 Complete

## Core Entities

### 1. Plan Interface

Platform-agnostic business logic class with typed methods.

```typescript
// Base interface - all plans implement this conceptually
// No explicit interface required due to duck typing
export interface PlanLike {
  // Plans are just classes with async methods
  // Each method becomes an operation in the registry
}
```

**Properties**:
- Methods: Async functions with typed request/response
- Dependencies: Injected via constructor (ONE.core, other services)
- State: Stateless or manages state via ONE.core

**Example**:
```typescript
export class ChatPlan {
  constructor(private oneCore: any) {}

  async sendMessage(
    request: SendMessageRequest,
    context: PlanContext
  ): Promise<SendMessageResponse> {
    // Business logic...
  }
}
```

---

### 2. PlanMetadata

Registration metadata for operations in the registry.

```typescript
export interface PlanMetadata {
  domain: string; // e.g., 'chat'
  method: string; // e.g., 'sendMessage'
  plan: any; // Plan instance
  requestSchema: z.ZodSchema; // Zod schema for validation
  responseSchema: z.ZodSchema;
  version: string; // Semver (e.g., '1.0.0')
  requiredCapability?: string; // e.g., 'chat:send'
  streaming?: boolean; // true if returns AsyncIterableIterator
  description?: string; // Human-readable description
}
```

**Relationships**:
- One PlanMetadata per operation (`domain:method`)
- References plan instance (singleton, reused)
- Contains Zod schemas for runtime validation

---

### 3. PlanRegistry

Central map of operations to plan implementations.

```typescript
export class PlanRegistry {
  private plans = new Map<string, PlanMetadata>();
  private planInstances = new Map<string, any>(); // Singleton instances
  private metrics = new Map<string, OperationMetrics>();

  /**
   * Register an operation
   */
  register(metadata: PlanMetadata): void {
    const operationName = `${metadata.domain}:${metadata.method}`;

    if (this.plans.has(operationName)) {
      throw new Error(`Operation collision: ${operationName}`);
    }

    this.plans.set(operationName, metadata);
  }

  /**
   * Invoke an operation with optional context
   */
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest,
    context?: PlanContext
  ): Promise<TResponse> {
    const metadata = this.plans.get(operation);

    if (!metadata) {
      throw new PlanError(`Unknown operation: ${operation}`, 'UNKNOWN_OPERATION');
    }

    // Check capabilities
    if (context && metadata.requiredCapability) {
      if (!context.auth.capabilities.includes(metadata.requiredCapability)) {
        throw new PlanError(`Forbidden: ${operation}`, 'FORBIDDEN');
      }
    }

    // Validate request
    const validatedRequest = metadata.requestSchema.parse(request);

    // Invoke plan method
    const result = await metadata.plan[metadata.method](validatedRequest, context);

    // Validate response
    return metadata.responseSchema.parse(result);
  }

  /**
   * List all registered operations
   */
  list(): OperationMetadata[] {
    return Array.from(this.plans.entries()).map(([name, meta]) => ({
      operation: name,
      domain: meta.domain,
      method: meta.method,
      version: meta.version,
      streaming: meta.streaming ?? false,
      requiredCapability: meta.requiredCapability,
      description: meta.description
    }));
  }

  /**
   * Get metrics for operation(s)
   */
  getMetrics(operation?: string): any {
    return operation ? this.metrics.get(operation) : this.metrics;
  }
}
```

**State**:
- `plans`: Map of operation names to metadata
- `planInstances`: Singleton plan instances
- `metrics`: Performance tracking per operation

---

### 4. PlanContext

Execution context passed to plan methods.

```typescript
export interface PlanContext {
  auth: AuthContext;
  requestId: string;
  timestamp: number;
  metadata?: Record<string, any>; // Transport-specific metadata
}

export interface AuthContext {
  userId: SHA256IdHash<Person>;
  sessionId: string;
  capabilities: string[]; // e.g., ['chat:send', 'admin:*']
}
```

**Purpose**:
- Pass authentication/authorization info to plans
- Track requests for logging/debugging
- Transport-agnostic (works across IPC, HTTP, stdio, etc.)

---

### 5. TransportAdapter (Renderer-Side)

Client-side interface for invoking operations.

```typescript
export interface TransportAdapter {
  /**
   * Invoke a plan operation
   */
  invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;

  /**
   * Subscribe to events (optional)
   */
  subscribe?(event: string, callback: (data: any) => void): void;
}
```

**Implementations**:
- `IPCTransportAdapter` - Electron IPC
- `HTTPTransportAdapter` - Fetch API
- `WebWorkerTransportAdapter` - postMessage
- `ReactNativeBridgeTransportAdapter` - Native modules
- `StdioTransportAdapter` - stdin/stdout (CLI)

**Example**:
```typescript
export class IPCTransportAdapter implements TransportAdapter {
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    return window.electronAPI.invoke(operation, request);
  }
}
```

---

### 6. TransportPlan (Backend-Side)

Backend plan that handles protocol-specific request/response and routes to business logic.

```typescript
export abstract class TransportPlan {
  constructor(protected registry: PlanRegistry) {}

  /**
   * Start the transport (e.g., listen on port, register IPC handlers)
   */
  abstract start(config: any): Promise<void>;

  /**
   * Stop the transport
   */
  abstract stop(): Promise<void>;

  /**
   * Extract auth context from transport-specific request
   */
  protected abstract extractAuthContext(request: any): Promise<AuthContext | null>;

  /**
   * Format error for transport protocol
   */
  protected formatError(error: Error): any {
    if (error instanceof PlanError) {
      return {
        code: error.code,
        message: error.message,
        details: process.env.NODE_ENV === 'development' ? error.details : undefined
      };
    }

    return {
      code: 'INTERNAL_ERROR',
      message: process.env.NODE_ENV === 'development' ? error.message : 'An error occurred'
    };
  }
}
```

**Subclasses**:
- `HTTPTransportPlan` - Express server with REST endpoints
- `IPCTransportPlan` - Electron ipcMain handlers
- `StdioTransportPlan` - JSON on stdin/stdout
- `WebWorkerTransportPlan` - postMessage handler in worker
- `ReactNativeBridgeTransportPlan` - Turbo Module implementation

---

### 7. CoordinationPlan

Higher-level plan that orchestrates multiple atomic plans.

```typescript
export abstract class CoordinationPlan {
  constructor(
    protected api: PlanRegistry,
    protected oneCore: any
  ) {}

  // Coordination plans implement specific workflows
  // They call api.invoke() to delegate to atomic plans
}
```

**Example**:
```typescript
export class ConversationPlan extends CoordinationPlan {
  async sendWithAnalysis(
    request: ConversationRequest,
    context: PlanContext
  ): Promise<ConversationResponse> {
    // Step 1: Send message
    const chatResult = await this.api.invoke('chat:sendMessage', {
      topicId: request.topicId,
      content: request.content
    }, context);

    // Step 2: Analyze keywords
    const analysis = await this.api.invoke('topicAnalysis:analyze', {
      topicId: request.topicId,
      messageId: chatResult.messageId
    }, context);

    // Step 3: Generate AI response (streaming)
    if (request.triggerAI) {
      for await (const chunk of this.api.invoke('ai:generateStream', {
        context: analysis
      }, context)) {
        // Stream chunks to client...
      }
    }

    return { chatResult, analysis };
  }
}
```

**Purpose**:
- Implement complex workflows
- Reduce UI complexity (no orchestration in React components)
- Reusable across platforms

---

### 8. OperationType Definitions

TypeScript operation request/response interfaces.

```typescript
// Example: Chat operations
import { z } from 'zod';
import type { SHA256IdHash } from '@refinio/one.core';

// Send Message
export const SendMessageRequestSchema = z.object({
  topicId: z.string(), // SHA256IdHash<Topic>
  content: z.string(),
  attachments: z.array(z.string()).optional()
});

export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const SendMessageResponseSchema = z.object({
  messageId: z.string(), // SHA256IdHash<Message>
  timestamp: z.number()
});

export type SendMessageResponse = z.infer<typeof SendMessageResponseSchema>;

// Get History
export const GetHistoryRequestSchema = z.object({
  topicId: z.string(),
  limit: z.number().optional().default(50),
  before: z.string().optional() // Cursor for pagination
});

export type GetHistoryRequest = z.infer<typeof GetHistoryRequestSchema>;

export const GetHistoryResponseSchema = z.object({
  messages: z.array(z.object({
    messageId: z.string(),
    content: z.string(),
    author: z.string(),
    timestamp: z.number()
  })),
  hasMore: z.boolean()
});

export type GetHistoryResponse = z.infer<typeof GetHistoryResponseSchema>;
```

---

### 9. ErrorResponse Format

Structured error responses across all transports.

```typescript
export interface ErrorResponse {
  success: false;
  error: {
    code: string; // Error code (e.g., 'TOPIC_NOT_FOUND', 'FORBIDDEN')
    message: string; // Human-readable message
    details?: Record<string, any>; // Additional context (dev mode only)
    stack?: string; // Stack trace (dev mode only)
  };
}

export interface SuccessResponse<T> {
  success: true;
  result: T;
}

export type OperationResponse<T> = SuccessResponse<T> | ErrorResponse;
```

---

### 10. OperationMetrics

Performance tracking for operations.

```typescript
export interface OperationMetrics {
  operation: string;
  count: number; // Total invocations
  successCount: number;
  failureCount: number;
  totalTime: number; // Total execution time (ms)
  avgTime: number; // Average time per invocation
  minTime: number;
  maxTime: number;
  p50: number; // Median
  p95: number;
  p99: number;
  lastInvocation: number; // Timestamp
}
```

---

## Entity Relationships

```
┌─────────────────────────────────────────────────────────────┐
│ PlanRegistry                                                 │
│  - plans: Map<string, PlanMetadata>                          │
│  - planInstances: Map<string, Plan>                          │
│  - metrics: Map<string, OperationMetrics>                    │
│                                                               │
│  + register(metadata)                                         │
│  + invoke(operation, request, context): Promise<result>      │
│  + list(): OperationMetadata[]                               │
│  + getMetrics(): OperationMetrics                            │
└───────────────┬─────────────────────────────────────────────┘
                │
                │ contains
                │
                ▼
    ┌───────────────────────────┐
    │ PlanMetadata              │
    │  - domain: string          │
    │  - method: string          │
    │  - plan: Plan              │◄──────┐
    │  - requestSchema: Zod      │       │ references
    │  - responseSchema: Zod     │       │
    │  - version: string         │       │
    │  - requiredCapability      │       │
    └───────────────────────────┘       │
                                         │
                                         │
    ┌───────────────────────────┐       │
    │ AtomicPlan                │───────┘
    │  (ChatPlan, ContactsPlan)  │
    │  + sendMessage(req, ctx)   │
    │  + getHistory(req, ctx)    │
    └───────────────────────────┘
                ▲
                │
                │ composes via api.invoke()
                │
    ┌───────────────────────────┐
    │ CoordinationPlan          │
    │  (ConversationPlan)        │
    │  + sendWithAnalysis(...)   │
    └───────────────────────────┘


┌─────────────────────────────────────────────────────────────┐
│ TransportPlan (Backend)                                      │
│  - HTTPTransportPlan                                          │
│  - IPCTransportPlan                                           │
│  - StdioTransportPlan                                         │
│  - WebWorkerTransportPlan                                     │
│  - ReactNativeBridgeTransportPlan                             │
│                                                               │
│  + start(config)                                              │
│  + stop()                                                     │
│  # extractAuthContext(request)                                │
│  # formatError(error)                                         │
└───────────────┬─────────────────────────────────────────────┘
                │
                │ routes to
                │
                ▼
    ┌───────────────────────────┐
    │ PlanRegistry               │
    │  + invoke(operation,...)   │
    └───────────────────────────┘


┌─────────────────────────────────────────────────────────────┐
│ TransportAdapter (Renderer)                                  │
│  - IPCTransportAdapter                                        │
│  - HTTPTransportAdapter                                       │
│  - WebWorkerTransportAdapter                                  │
│  - ReactNativeBridgeTransportAdapter                          │
│                                                               │
│  + invoke(operation, request): Promise<response>              │
│  + subscribe?(event, callback)                                │
└───────────────┬─────────────────────────────────────────────┘
                │
                │ calls via protocol
                │
                ▼
    ┌───────────────────────────┐
    │ TransportPlan (Backend)    │
    │  Handles protocol-specific │
    │  request/response          │
    └───────────────────────────┘
```

---

## Key Design Decisions

1. **No explicit Plan interface** - Duck typing, plans are just classes with async methods
2. **PlanMetadata stores schemas** - Runtime validation at registry boundary
3. **Singleton plan instances** - Reused across invocations (stateless or ONE.core state)
4. **PlanContext is optional** - Plans can work without auth (for internal use)
5. **TransportPlan is abstract base** - Enforces common pattern across transports
6. **CoordinationPlan uses api.invoke()** - Hierarchical composition
7. **Zod schemas = source of truth** - Types inferred from schemas, not vice versa

---

## State Transitions

### Operation Lifecycle

```
1. Client calls transport adapter
   └─> adapter.invoke(operation, request)

2. Transport adapter serializes and sends
   └─> IPC: ipcRenderer.invoke()
   └─> HTTP: fetch(POST /api/:operation)
   └─> WebWorker: postMessage()
   └─> React Native: NativeModules.invoke()

3. Transport plan receives request
   └─> Extract auth context
   └─> Call registry.invoke(operation, request, context)

4. Registry validates and routes
   └─> Check operation exists
   └─> Validate request against schema
   └─> Check capabilities (if context present)
   └─> Invoke plan method

5. Plan executes business logic
   └─> Interact with ONE.core
   └─> Return result or throw error

6. Registry validates response
   └─> Validate against response schema
   └─> Return to transport plan

7. Transport plan formats response
   └─> Success: { success: true, result }
   └─> Error: { success: false, error: {...} }

8. Transport adapter deserializes
   └─> Resolve promise with result
   └─> Or reject with error

9. Client receives response
   └─> Update UI or handle error
```

---

**Status**: Phase 1 Data Model Complete ✅
**Next**: Generate contracts/ (OpenAPI specs)

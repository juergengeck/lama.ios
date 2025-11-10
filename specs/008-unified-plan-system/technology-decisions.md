# Unified Plan System - Technology Decisions

Research and technology decisions for the Unified Plan System Architecture based on the LAMA codebase context.

**Context:**
- TypeScript/Node.js peer-to-peer messaging system
- ONE.core framework (content-addressed storage, versioned objects, channels)
- ~30 atomic plans in *.core packages (ChatPlan, ContactsPlan, AIPlan, etc.)
- Target platforms: Electron, browser, Expo mobile, CLI, HTTP API
- Engineering principles: fail fast (no fallbacks), platform-agnostic core, use what you have first

---

## 1. Plan Registration Pattern

### Decision: Explicit Registry with Metadata, No Decorators

**Rationale:**
- LAMA already has explicit registration pattern in `refinio.api/src/registry/HandlerRegistry.ts`
- TypeScript decorators require `experimentalDecorators` and have unstable metadata API
- Explicit registration provides clear initialization order and dependency visibility
- Existing codebase uses explicit patterns throughout (no decorator precedent)
- Type safety through explicit generic parameters: `registry.register<ChatPlan>('chat', chatPlan)`

**Implementation:**

```typescript
// Plan registration with metadata
interface PlanMetadata {
  description: string;
  version: string;
  domain: string; // Enforced domain:method naming
  permissions?: string[];
  rateLimit?: { calls: number; window: number };
}

class PlanRegistry {
  register<T>(name: string, plan: T, metadata: PlanMetadata): void {
    // Validate domain:method format in metadata.domain
    if (!metadata.domain.includes(':')) {
      throw new Error(`Domain must use 'domain:method' format: ${metadata.domain}`);
    }

    // Check for collisions
    if (this.plans.has(name)) {
      throw new Error(`Plan already registered: ${name}`);
    }

    this.plans.set(name, { plan, metadata });
  }
}

// Example usage (from lama.electron/main/init.ts)
registry.register('chat', chatPlan, {
  description: 'Chat operations',
  version: '1.0.0',
  domain: 'chat',
  permissions: ['user.read', 'chat.write']
});
```

**Domain:Method Naming:**
- Enforced through metadata validation: `metadata.domain` must match plan name
- Method invocation: `registry.invoke('chat:sendMessage', params)`
- Transport adapters parse `operation.split(':')` to route to correct plan
- Prevents namespace pollution and enforces clear API boundaries

**Collision Handling:**
- Fail-fast on duplicate registration (throw error)
- No overwriting or versioned registration (aligned with LAMA principles)
- Clear error messages with plan name

**Alternatives Considered:**
- **Decorator-based (@operation)**: Requires experimental features, adds magic, no precedent in codebase
- **Convention-based (scan directories)**: Too implicit, fails silently, hard to debug
- **Namespace objects**: Less flexible, harder to inject dependencies

**Implementation Notes:**
- Registry is singleton created during platform initialization (lama.electron/main/app.ts)
- Plans are registered in dependency order (ONE.core → models → plans)
- Metadata is optional but recommended for documentation/introspection

---

## 2. Type Safety Across Transports

### Decision: Shared TypeScript Interfaces + Runtime Validation (Zod)

**Rationale:**
- LAMA already has typed request/response interfaces in all plans (ChatPlan.ts lines 16-149)
- ONE.core uses runtime validation extensively (recipes, type-checks.ts)
- TypeScript types are compile-time only - need runtime validation for transport boundaries
- Zod provides both type inference and runtime validation (zero duplication)
- HTTP/IPC/WebWorker boundaries require runtime validation (untrusted input)

**Implementation:**

```typescript
// Shared types in chat.core/plans/ChatPlan.ts (already exists!)
export interface SendMessageRequest {
  conversationId: string;
  content: string;
  attachments?: any[];
  senderId?: SHA256IdHash<Person>;
}

export interface SendMessageResponse {
  success: boolean;
  data?: {
    id: string;
    conversationId: string;
    content: string;
    sender: SHA256IdHash<Person>;
    timestamp: number;
  };
  error?: string;
}

// Runtime validation schemas (NEW: chat.core/schemas/ChatSchemas.ts)
import { z } from 'zod';

export const SendMessageRequestSchema = z.object({
  conversationId: z.string().min(1),
  content: z.string(),
  attachments: z.array(z.any()).optional(),
  senderId: z.string().optional()
});

export const SendMessageResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    id: z.string(),
    conversationId: z.string(),
    content: z.string(),
    sender: z.string(),
    timestamp: z.number()
  }).optional(),
  error: z.string().optional()
});

// Type inference (FREE from Zod)
type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

// Transport adapter with validation
class HTTPTransportPlan {
  async handleRequest(operation: string, rawBody: unknown) {
    // Runtime validation at transport boundary
    const [domain, method] = operation.split(':');
    const schema = this.getRequestSchema(domain, method);

    const validationResult = schema.safeParse(rawBody);
    if (!validationResult.success) {
      throw new ValidationError(validationResult.error);
    }

    return this.api.invoke(operation, validationResult.data);
  }
}
```

**TypeScript Type Sharing:**
- All plans export request/response interfaces (already done!)
- Consuming projects import types from plans: `import type { SendMessageRequest } from '@chat/core/plans/ChatPlan'`
- Types flow naturally through dependency injection (no code generation needed)

**Runtime Validation Strategy:**
- Validate at transport boundaries ONLY (HTTP, IPC, WebWorker)
- Internal plan-to-plan calls skip validation (trusted code)
- Use Zod for all validation (consistent with ONE.core validation patterns)
- Transport adapters hold schema registry for validation

**Alternatives Considered:**
- **OpenAPI generation from types**: Too much overhead, adds build step, out of sync risk
- **Generate types from OpenAPI**: Reverse direction, less TypeScript-native
- **No runtime validation**: Unsafe for HTTP/public APIs, violates fail-fast principle
- **JSON Schema**: Less TypeScript integration, more boilerplate than Zod

**Implementation Notes:**
- Add `zod` as dependency to `*.core` packages
- Create `schemas/` directory alongside `plans/` in each core package
- Transport adapters inject validation at boundaries (not in plans themselves)
- Plan implementations remain pure TypeScript (no validation logic)

---

## 3. Error Handling Strategy

### Decision: Exceptions with Structured Error Classes (No Result<T,E>)

**Rationale:**
- LAMA codebase universally uses exceptions (0 instances of Result<T,E> pattern found)
- ONE.core throws extensively (storage-*.ts, chum-sync.ts all use throw)
- All existing plans use try/catch and return `{ success: boolean, error?: string }` envelope
- JavaScript/TypeScript ecosystem overwhelmingly uses exceptions (async/await ergonomics)
- "Fail fast" principle aligns with exceptions (no silent error passing)

**Implementation:**

```typescript
// Structured error classes (NEW: refinio.api/src/errors/PlanErrors.ts)
export class PlanError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500,
    public details?: unknown
  ) {
    super(message);
    this.name = 'PlanError';
  }

  toJSON() {
    return {
      name: this.name,
      message: this.message,
      code: this.code,
      statusCode: this.statusCode,
      details: this.details,
      stack: this.stack // Include for debugging (filter in production)
    };
  }
}

export class ValidationError extends PlanError {
  constructor(message: string, details?: unknown) {
    super(message, 'VALIDATION_ERROR', 400, details);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends PlanError {
  constructor(resource: string) {
    super(`${resource} not found`, 'NOT_FOUND', 404);
    this.name = 'NotFoundError';
  }
}

export class AuthenticationError extends PlanError {
  constructor(message: string = 'Authentication required') {
    super(message, 'AUTH_ERROR', 401);
    this.name = 'AuthenticationError';
  }
}

// Plan implementation (business logic throws)
export class ChatPlan {
  async sendMessage(request: SendMessageRequest): Promise<SendMessageResponse> {
    // Validate inputs (throw on failure)
    if (!request.conversationId) {
      throw new ValidationError('conversationId is required');
    }

    // Business logic (throw on failure)
    const topicRoom = await this.topicModel.enterTopicRoom(request.conversationId);
    if (!topicRoom) {
      throw new NotFoundError(`Topic ${request.conversationId}`);
    }

    // Fail fast - no error codes, just throw
    await topicRoom.sendMessage(request.content);

    return {
      success: true,
      data: { /* ... */ }
    };
  }
}

// Transport adapter (catches and serializes)
class HTTPTransportPlan {
  async handleRequest(operation: string, body: unknown) {
    try {
      const result = await this.api.invoke(operation, body);
      return {
        success: true,
        data: result
      };
    } catch (error) {
      if (error instanceof PlanError) {
        return {
          success: false,
          error: error.toJSON()
        };
      }

      // Unknown errors
      return {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: error.message,
          stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        }
      };
    }
  }
}
```

**Error Serialization Across Transports:**
- All transports wrap errors in `{ success: false, error: {...} }` envelope
- PlanError classes serialize to JSON with `.toJSON()`
- Stack traces included in development only
- HTTP status codes mapped from error classes (ValidationError → 400, NotFoundError → 404)

**Partial Failure Handling:**
- Coordination plans use explicit transaction/rollback patterns
- If step 1 succeeds but step 2 fails, coordination plan calls cleanup handlers
- No implicit rollback (aligned with "no mitigation" principle)

**Alternatives Considered:**
- **Result<T,E> pattern**: Zero precedent in codebase, verbose in TypeScript, poor async/await ergonomics
- **Error codes without exceptions**: Loses stack traces, harder to debug, not idiomatic
- **Mixed approach (some throw, some Result)**: Inconsistent, confusing API surface

**Implementation Notes:**
- Error classes extend native Error (preserve stack traces)
- All transports implement identical error handling (DRY via base class)
- Plans never catch errors unless they can recover (fail-fast)
- Coordination plans explicitly document cleanup behavior

---

## 4. Streaming Support

### Decision: AsyncIterator + EventEmitter Hybrid (Transport-Specific)

**Rationale:**
- LAMA already has streaming in AIPlan (lines 234-246) using callback-based approach
- AsyncIterator is standard JavaScript (no library dependency)
- EventEmitter is Node.js native (no additional dependency)
- Different transports have different optimal patterns (HTTP SSE, WebSocket, IPC events)
- ONE.core uses callbacks extensively (ChannelManager, ObjectEventDispatcher)

**Implementation:**

```typescript
// Plan streaming interface (AsyncIterator for type safety)
export class AIPlan {
  async *chatStream(
    request: ChatRequest
  ): AsyncIterableIterator<StreamChunk> {
    // Delegate to LLM manager
    for await (const chunk of this.llmManager.streamChat(request.messages)) {
      yield {
        type: 'content',
        data: chunk
      };
    }

    // Final analysis chunk
    yield {
      type: 'analysis',
      data: await this.analyzeContext(request.topicId)
    };
  }
}

// Stream chunk types
type StreamChunk =
  | { type: 'content'; data: string }
  | { type: 'metadata'; data: Record<string, unknown> }
  | { type: 'analysis'; data: Analysis }
  | { type: 'error'; data: Error };

// HTTP Transport (Server-Sent Events)
class HTTPTransportPlan {
  async handleStreamRequest(operation: string, body: unknown, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');

    const stream = this.api.invokeStream(operation, body);

    for await (const chunk of stream) {
      res.write(`data: ${JSON.stringify(chunk)}\n\n`);
    }

    res.end();
  }
}

// IPC Transport (Event-based)
class IPCTransportPlan {
  handleStreamRequest(operation: string, body: unknown, replyChannel: string) {
    const stream = this.api.invokeStream(operation, body);

    (async () => {
      for await (const chunk of stream) {
        // Send each chunk as IPC event
        mainWindow.webContents.send(replyChannel, chunk);
      }

      // Send completion signal
      mainWindow.webContents.send(replyChannel, { type: 'complete' });
    })();
  }
}

// WebWorker Transport (postMessage)
class WebWorkerTransportPlan {
  async handleStreamRequest(operation: string, body: unknown, messageId: string) {
    const stream = this.api.invokeStream(operation, body);

    for await (const chunk of stream) {
      self.postMessage({
        id: messageId,
        type: 'chunk',
        data: chunk
      });
    }

    self.postMessage({
      id: messageId,
      type: 'complete'
    });
  }
}
```

**Pattern for AI Generation:**
- Plan yields chunks via AsyncIterator
- Transport adapter converts to protocol-specific format (SSE, IPC events, postMessage)
- Client receives progressive updates

**Large Data Transfers:**
- Use same AsyncIterator pattern for chunked transfer
- BLOB transfers use ONE.core's existing chunking (readBlobAsArrayBuffer supports ranges)
- Coordination plans can compose multiple streams (zip multiple AsyncIterators)

**Transport-Specific Adaptation:**
- HTTP → Server-Sent Events (standard, works everywhere)
- IPC → Event emission (Electron pattern, already used)
- WebWorker → postMessage (standard Web Worker API)
- React Native → Native event emitter (react-native pattern)

**Alternatives Considered:**
- **Observable (RxJS)**: Heavy dependency, learning curve, not idiomatic JS
- **Callback-only**: Less type-safe, harder composition, no async/await
- **Single pattern for all transports**: Each transport has optimal native pattern

**Implementation Notes:**
- Registry supports both `invoke()` and `invokeStream()` methods
- Plans declare streaming methods with AsyncIterableIterator return type
- Transport adapters auto-detect streaming vs non-streaming (by return type)
- Streaming methods are optional (not all operations need streaming)

---

## 5. State Management

### Decision: Platform-Specific State (No Shared UI State Library)

**Rationale:**
- LAMA has NO shared UI state currently (each platform independent)
- lama.electron uses Electron's stateManager (main/state/manager.js)
- lama.ui is purely presentational components (no state management)
- Different platforms have different state needs (Electron persistent, browser volatile, mobile AsyncStorage)
- Plans are stateless business logic (state lives in ONE.core)

**Implementation:**

```typescript
// Plans are STATELESS
export class ChatPlan {
  constructor(
    private nodeOneCore: any, // ONE.core holds ALL persistent state
    private stateManager?: any // Optional platform state
  ) {}

  // All state queries go through ONE.core
  async getMessages(request: GetMessagesRequest) {
    const topicRoom = await this.nodeOneCore.topicModel.enterTopicRoom(
      request.conversationId
    );
    return await topicRoom.retrieveAllMessages(); // ONE.core is source of truth
  }
}

// UI components manage their own view state
export function ChatView() {
  // React state for UI concerns only
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [isTyping, setIsTyping] = useState(false);

  // Data from backend via transport
  const { data: conversations } = useQuery('chat:getConversations');

  return (/* ... */);
}

// Transport adapters track connection state only
class HTTPTransportAdapter {
  private connectionState: 'connected' | 'disconnected' | 'reconnecting' = 'disconnected';
  private pendingRequests = new Map<string, Promise<any>>();

  // Transport-specific state, not business state
}
```

**UI State Location:**
- **View state** (selected tab, expanded panels, input focus): React component state
- **Query cache** (conversations, messages): React Query or TanStack Query
- **Business state** (user data, messages, contacts): ONE.core (backend)
- **Connection state** (online, syncing): Transport adapter state

**Transport Adapter Connection State:**
- Each transport tracks its own connection status
- Exposes `onStatusChange` callback for UI updates
- No shared state - HTTP has different status than IPC

**Stateful vs Stateless Plans:**
- ALL plans are stateless (no instance variables besides injected dependencies)
- Plans query ONE.core for all data (ONE.core is stateful)
- Caching happens in ONE.core or transport layer (not in plans)

**Alternatives Considered:**
- **Redux/Zustand in lama.ui**: Over-engineering, different platforms have different needs
- **AppStateModel CRDT sync**: Already exists for settings sync (refinio.api/src/state/AppStateModel.ts), don't extend
- **Stateful plans**: Breaks transport-agnostic principle, complicates testing

**Implementation Notes:**
- Plans have no instance state (aligned with functional design)
- UI uses platform-appropriate state (React Query, MobX, plain React state)
- Connection state lives in transport adapters (minimal, protocol-specific)
- ONE.core is single source of truth for business data

---

## 6. Authentication & Authorization

### Decision: Auth Context Injection + Plan-Level Checks

**Rationale:**
- LAMA has NO authentication currently (single-user desktop app)
- refinio.api has auth infrastructure (VCAuthHandler, InstanceAuthManager)
- Different transports have different auth mechanisms (HTTP tokens, IPC implicit trust, VC-based)
- Authorization checks belong in business logic (plans), not transport
- Context propagation avoids passing auth through every method signature

**Implementation:**

```typescript
// Auth context (passed through registry)
interface AuthContext {
  userId: SHA256IdHash<Person>;
  instanceId: SHA256IdHash<Instance>;
  permissions: string[];
  isOwner: boolean;
}

// Registry with auth context
class PlanRegistry {
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest,
    context: AuthContext // Auth context passed explicitly
  ): Promise<TResponse> {
    const [domain, method] = operation.split(':');
    const plan = this.plans.get(domain);

    // Check plan-level permissions
    const metadata = this.metadata.get(domain);
    if (metadata.permissions && !this.hasPermission(context, metadata.permissions)) {
      throw new AuthenticationError('Insufficient permissions');
    }

    // Inject auth context into plan method
    return plan[method](request, context);
  }

  private hasPermission(context: AuthContext, required: string[]): boolean {
    return required.every(p => context.permissions.includes(p));
  }
}

// Plan with auth checks
export class ChatPlan {
  async sendMessage(
    request: SendMessageRequest,
    context: AuthContext // Injected by registry
  ): Promise<SendMessageResponse> {
    // Authorization check in business logic
    if (!context.userId) {
      throw new AuthenticationError('User not authenticated');
    }

    // Optional: Check conversation access
    const topic = await this.nodeOneCore.topicModel.topics.queryById(
      request.conversationId
    );
    if (!this.canAccessTopic(topic, context.userId)) {
      throw new AuthorizationError('Access denied');
    }

    // Business logic uses context.userId as sender
    return this.sendMessageImpl(request, context.userId);
  }

  private canAccessTopic(topic: any, userId: SHA256IdHash<Person>): boolean {
    // Check if user is participant (business logic decision)
    return topic.participants.includes(userId);
  }
}

// Transport-specific auth
class HTTPTransportPlan {
  async handleRequest(req: Request) {
    // Extract auth from HTTP headers
    const token = req.headers.authorization?.replace('Bearer ', '');
    const context = await this.authManager.validateToken(token);

    // Pass context to registry
    return this.api.invoke(operation, body, context);
  }
}

class IPCTransportPlan {
  async handleRequest(event: IpcMainInvokeEvent, operation: string, body: unknown) {
    // IPC is trusted (same machine), use implicit context
    const context: AuthContext = {
      userId: this.nodeOneCore.ownerId,
      instanceId: this.nodeOneCore.instanceId,
      permissions: ['*'], // Full permissions (instance owner)
      isOwner: true
    };

    return this.api.invoke(operation, body, context);
  }
}
```

**Auth Checks Location:**
- **Transport layer**: Authentication (verify token, session, VC)
- **Registry**: Coarse-grained permissions (plan-level access)
- **Business logic (plans)**: Fine-grained authorization (resource-level access)

**Auth Context Propagation:**
- Transport authenticates request → creates AuthContext
- Registry injects AuthContext as second parameter to plan methods
- Plans use context for authorization decisions

**HTTP Auth Strategies:**
- **Bearer tokens**: HTTP Authorization header (JWT or opaque token)
- **Verifiable Credentials**: QuicVC auth (refinio.api/src/auth/VCAuthHandler.ts already exists)
- **API keys**: For CLI/service authentication
- Sessions stored in InstanceAuthManager (refinio.api/src/auth/InstanceAuthManager.ts)

**Alternatives Considered:**
- **Middleware-only auth**: Separates auth from business logic, but duplicates checks
- **Pass userId everywhere**: Pollutes signatures, easy to forget
- **Global auth state**: Breaks plan purity, complicates testing

**Implementation Notes:**
- Auth context is optional (nullable) for unauthenticated operations
- Plans throw AuthenticationError/AuthorizationError on failure
- Transport adapters map errors to appropriate status codes (401, 403)
- ONE.core access control is separate layer (object-level permissions)

---

## 7. Development Experience

### Decision: Hot Module Replacement + Runtime Introspection + Explicit Versioning

**Rationale:**
- LAMA uses TypeScript watch mode (`npm run watch`) - no HMR currently
- Runtime introspection aligns with "plans are the surface" principle
- Explicit versioning avoids breaking changes (no implicit migrations)
- Development speed is critical (fast iteration cycle)

**Implementation:**

```typescript
// Hot-reload plans (development only)
class PlanRegistry {
  enableHotReload(planName: string, modulePath: string): void {
    if (process.env.NODE_ENV !== 'development') {
      throw new Error('Hot reload only available in development');
    }

    // Node.js native module watching
    const fs = require('fs');
    fs.watch(modulePath, async (event) => {
      if (event === 'change') {
        // Clear module cache
        delete require.cache[require.resolve(modulePath)];

        // Re-import and re-register
        const { [planName]: PlanClass } = await import(modulePath);
        const newPlan = new PlanClass(/* dependencies */);

        this.plans.set(planName, newPlan);
        console.log(`[HMR] Reloaded plan: ${planName}`);
      }
    });
  }
}

// Runtime introspection API
class PlanRegistry {
  introspect(): IntrospectionResult {
    return {
      plans: Array.from(this.plans.entries()).map(([name, { plan, metadata }]) => ({
        name,
        metadata,
        methods: Object.getOwnPropertyNames(Object.getPrototypeOf(plan))
          .filter(m => typeof plan[m] === 'function' && m !== 'constructor')
          .map(methodName => ({
            name: methodName,
            signature: this.extractSignature(plan[methodName])
          }))
      }))
    };
  }

  private extractSignature(fn: Function): string {
    // Parse TypeScript types from compiled code (best-effort)
    return fn.toString().match(/async\s+(\w+)\s*\(([^)]*)\)/)?.[0] || 'unknown';
  }
}

// HTTP endpoint for introspection
class HTTPTransportPlan {
  setupRoutes() {
    this.app.get('/api/_introspect', (req, res) => {
      const result = this.api.introspect();
      res.json(result);
    });

    this.app.get('/api/_health', (req, res) => {
      res.json({
        status: 'ok',
        uptime: process.uptime(),
        plans: Array.from(this.api.plans.keys())
      });
    });
  }
}

// Operation versioning (explicit)
class PlanRegistry {
  invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest & { _version?: string },
    context?: AuthContext
  ): Promise<TResponse> {
    const [domain, method] = operation.split(':');
    const version = request._version || '1.0';

    // Version dispatch
    const plan = this.plans.get(domain);
    const methodName = `${method}_v${version.replace('.', '_')}`;

    if (typeof plan[methodName] === 'function') {
      return plan[methodName](request, context);
    }

    // Fallback to default version
    return plan[method](request, context);
  }
}

// Plan with versioned methods
export class ChatPlan {
  // Original version
  async sendMessage(req: SendMessageRequest): Promise<SendMessageResponse> {
    // v1 implementation
  }

  // New version with breaking changes
  async sendMessage_v2_0(req: SendMessageRequestV2): Promise<SendMessageResponseV2> {
    // v2 implementation with different request/response shape
  }
}
```

**Hot-Reload Plans:**
- Watch plan source files in development mode
- Clear Node.js module cache and re-import on change
- Re-register plan with same dependencies
- HTTP/IPC endpoints immediately use new code (no restart)

**Introspect Operations:**
- GET /api/_introspect returns all plans, methods, metadata
- GET /api/_health returns uptime, loaded plans
- Runtime type information extracted from function signatures (best-effort)
- Useful for documentation generation and debugging

**Operation Versioning:**
- Explicit version in request: `{ _version: '2.0', ...data }`
- Plans implement versioned methods: `sendMessage_v2_0()`
- Registry routes to versioned method if exists, else default
- No implicit migrations (fail-fast if version mismatch)

**Alternatives Considered:**
- **Full HMR like Vite**: Complex, requires bundler integration, overkill for backend
- **No versioning**: Breaking changes break clients, not acceptable for HTTP API
- **API versioning in URL**: Less flexible than per-operation versioning

**Implementation Notes:**
- Hot reload only in development (NODE_ENV check)
- Introspection endpoint protected in production (auth required)
- Versioning is optional (defaults to v1)
- Plans document breaking changes in version method names

---

## 8. Testing Strategy

### Decision: Multi-Layer Testing with Real ONE.core Instances

**Rationale:**
- LAMA has integration tests with real ONE.core (test/integration/003-group-chat-attestation-test/)
- ONE.core is complex - mocking loses fidelity (storage, versioning, CHUM)
- Plans are pure business logic (easy to test with dependency injection)
- Transport testing requires protocol compliance (contract testing)
- Existing pattern: spawn CommServer + multiple instances, verify CHUM sync

**Implementation:**

```typescript
// Unit tests: Plans with mocked ONE.core
describe('ChatPlan', () => {
  let chatPlan: ChatPlan;
  let mockOneCore: any;

  beforeEach(() => {
    mockOneCore = {
      initialized: true,
      ownerId: 'mock-owner-id',
      topicModel: {
        enterTopicRoom: jest.fn().mockResolvedValue({
          sendMessage: jest.fn(),
          retrieveAllMessages: jest.fn().mockResolvedValue([])
        }),
        topics: {
          queryById: jest.fn()
        }
      }
    };

    chatPlan = new ChatPlan(mockOneCore);
  });

  test('sendMessage validates conversationId', async () => {
    await expect(
      chatPlan.sendMessage({ conversationId: '', content: 'test' })
    ).rejects.toThrow(ValidationError);
  });

  test('sendMessage calls topicRoom.sendMessage', async () => {
    const result = await chatPlan.sendMessage({
      conversationId: 'topic-123',
      content: 'Hello'
    });

    expect(result.success).toBe(true);
    expect(mockOneCore.topicModel.enterTopicRoom).toHaveBeenCalledWith('topic-123');
  });
});

// Integration tests: Real ONE.core, multi-peer
describe('ChatPlan Integration', () => {
  let peer1: TestInstance;
  let peer2: TestInstance;
  let commServer: CommServer;

  beforeAll(async () => {
    // Spawn CommServer
    commServer = await spawnCommServer();

    // Create isolated ONE.core instances
    peer1 = await createTestInstance('peer1', commServer.url);
    peer2 = await createTestInstance('peer2', commServer.url);

    // Establish connection
    await pairInstances(peer1, peer2);
  });

  afterAll(async () => {
    await peer1.cleanup();
    await peer2.cleanup();
    await commServer.stop();
  });

  test('messages sync across peers via CHUM', async () => {
    // Peer 1 sends message
    const chatPlan1 = new ChatPlan(peer1.oneCore);
    await chatPlan1.sendMessage({
      conversationId: 'shared-topic',
      content: 'Hello from peer1'
    });

    // Wait for CHUM sync
    await waitForSync(peer2.oneCore);

    // Peer 2 receives message
    const chatPlan2 = new ChatPlan(peer2.oneCore);
    const result = await chatPlan2.getMessages({
      conversationId: 'shared-topic'
    });

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].content).toBe('Hello from peer1');
  });
});

// Contract tests: Transport conformance
describe('HTTPTransportPlan Contract', () => {
  let transport: HTTPTransportPlan;
  let mockRegistry: PlanRegistry;

  beforeEach(() => {
    mockRegistry = new PlanRegistry();
    mockRegistry.register('test', {
      echo: async (req: any) => ({ result: req.message })
    }, {
      description: 'Test plan',
      version: '1.0.0',
      domain: 'test'
    });

    transport = new HTTPTransportPlan(mockRegistry);
    transport.start(0); // Random port
  });

  afterEach(async () => {
    await transport.stop();
  });

  test('POST /api/test:echo returns result', async () => {
    const response = await fetch(`${transport.baseUrl}/api/test:echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hello' })
    });

    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result).toEqual({ success: true, data: { result: 'hello' } });
  });

  test('POST with invalid JSON returns 400', async () => {
    const response = await fetch(`${transport.baseUrl}/api/test:echo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'invalid json'
    });

    expect(response.status).toBe(400);
  });

  test('POST to non-existent plan returns 404', async () => {
    const response = await fetch(`${transport.baseUrl}/api/nonexistent:method`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(404);
  });
});
```

**Mock ONE.core Pattern:**
- Create mock objects with same interface as real ONE.core
- Mock only the methods used by plan under test
- Use jest.fn() for spying on calls
- Return minimal valid responses

**Portable Integration Tests:**
- Use TestInstance abstraction (creates isolated ONE.core)
- Same test suite runs against different transports (HTTP, IPC, WebWorker)
- Helper functions: `spawnCommServer()`, `createTestInstance()`, `pairInstances()`
- Tests verify CHUM sync, not just API responses

**Contract Testing:**
- Each transport has contract tests verifying:
  - Successful operation (200/success)
  - Validation errors (400/validation)
  - Not found errors (404/not_found)
  - Auth errors (401/authentication)
  - Error serialization format
- Tests ensure transport conforms to common interface

**Alternatives Considered:**
- **Full mocking of ONE.core**: Too brittle, loses fidelity, hard to maintain
- **No integration tests**: Misses CHUM sync bugs, version conflicts
- **E2E only**: Too slow, hard to debug failures

**Implementation Notes:**
- Unit tests in `*.core/test/unit/`
- Integration tests in root `test/integration/`
- Contract tests in `refinio.api/test/contracts/`
- Use existing CommServer spawn pattern from LAMA tests

---

## 9. React Native Bridge

### Decision: Turbo Modules + AsyncIterator Bridge Adapter

**Rationale:**
- Turbo Modules are the modern React Native bridge (replacing legacy bridge)
- LAMA targets Expo (Expo supports Turbo Modules via expo-modules)
- Turbo Modules provide type-safe, direct C++/Swift/Kotlin integration
- Streaming via AsyncIterator translates naturally to React Native events
- ONE.core needs native filesystem access (Turbo Module provides this)

**Implementation:**

```typescript
// Native module spec (MyLamaModule.ts)
import { TurboModule, TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  // Async operations (Promise-based)
  invoke(operation: string, request: string): Promise<string>;

  // Streaming operations (callback-based)
  invokeStream(
    operation: string,
    request: string,
    onChunk: (chunk: string) => void,
    onComplete: () => void,
    onError: (error: string) => void
  ): void;

  // Connection state
  getConnectionStatus(): Promise<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('LamaModule');

// Native implementation (iOS - Swift)
@objc(LamaModule)
class LamaModule: NSObject, LamaModuleSpec {
  // Bridge to Node.js backend (via HTTP or custom IPC)
  private let apiClient: APIClient

  @objc
  func invoke(_ operation: String, request: String) async throws -> String {
    let url = URL(string: "http://localhost:3000/api/\(operation)")!
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.httpBody = request.data(using: .utf8)
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")

    let (data, _) = try await URLSession.shared.data(for: req)
    return String(data: data, encoding: .utf8)!
  }

  @objc
  func invokeStream(
    _ operation: String,
    request: String,
    onChunk: @escaping (String) -> Void,
    onComplete: @escaping () -> Void,
    onError: @escaping (String) -> Void
  ) {
    // SSE connection to backend
    let url = URL(string: "http://localhost:3000/api/\(operation)/stream")!
    let eventSource = EventSource(url: url)

    eventSource.onMessage { message in
      onChunk(message.data)
    }

    eventSource.onComplete {
      onComplete()
    }

    eventSource.onError { error in
      onError(error.localizedDescription)
    }
  }
}

// JavaScript adapter (ReactNativeBridgeAdapter.ts)
import LamaModule from './native/LamaModule';

export class ReactNativeBridgeAdapter implements TransportAdapter {
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const requestJson = JSON.stringify(request);
    const responseJson = await LamaModule.invoke(operation, requestJson);
    return JSON.parse(responseJson) as TResponse;
  }

  async *invokeStream<TRequest>(
    operation: string,
    request: TRequest
  ): AsyncIterableIterator<StreamChunk> {
    const requestJson = JSON.stringify(request);

    // Convert callback-based to AsyncIterator
    const queue: StreamChunk[] = [];
    let resolve: ((value: IteratorResult<StreamChunk>) => void) | null = null;
    let done = false;

    LamaModule.invokeStream(
      operation,
      requestJson,
      (chunk: string) => {
        const parsed = JSON.parse(chunk);
        if (resolve) {
          resolve({ value: parsed, done: false });
          resolve = null;
        } else {
          queue.push(parsed);
        }
      },
      () => {
        done = true;
        if (resolve) {
          resolve({ value: undefined, done: true });
        }
      },
      (error: string) => {
        throw new Error(error);
      }
    );

    // AsyncIterator implementation
    while (!done || queue.length > 0) {
      if (queue.length > 0) {
        yield queue.shift()!;
      } else {
        await new Promise<IteratorResult<StreamChunk>>(res => {
          resolve = res;
        });
      }
    }
  }

  subscribe(event: string, callback: (data: any) => void): void {
    // Native event emitter
    NativeEventEmitter.addListener(event, callback);
  }
}
```

**Handle Async Across Bridge:**
- Use native Promise APIs (Swift async/await, Kotlin coroutines)
- Turbo Modules handle Promise marshalling automatically
- Long operations return immediately with Promise (no blocking)

**Support Streaming:**
- Native side: Callback-based streaming (onChunk, onComplete, onError)
- JavaScript side: AsyncIterator adapter wraps callbacks
- Use native event emitters for server-push events

**Backend Architecture:**
- Expo app runs React Native UI (JavaScript)
- Local Node.js server runs ONE.core + plan registry (HTTP API)
- Native module bridges UI to local server (HTTP/custom IPC)
- Alternative: Embed Node.js runtime in native app (react-native-nodejs-mobile)

**Alternatives Considered:**
- **Legacy bridge**: Deprecated, slower, no type safety
- **JSI direct binding**: Too low-level, requires C++ expertise
- **HTTP only (no native module)**: No offline support, slower

**Implementation Notes:**
- Use Expo's config plugin system for native code
- Test with Expo Dev Client (supports custom native modules)
- Bundle local Node.js server with app (react-native-nodejs-mobile) or require separate backend
- Consider SQLite for offline storage (expo-sqlite)

---

## 10. Performance Optimization

### Decision: Strategic Bypass + Singleton Plans + Per-Transport Profiling

**Rationale:**
- LAMA has no performance bottlenecks currently (desktop app, small user base)
- Premature optimization contradicts "use what you have first" principle
- Registry adds ~1ms overhead per call (negligible for human-interactive operations)
- Singleton plans reduce memory (aligned with DI pattern)
- Different transports have different bottlenecks (HTTP: latency, IPC: serialization)

**Implementation:**

```typescript
// Strategic bypass for hot paths (only when profiling proves necessary)
class PlanRegistry {
  private hotPaths = new Set<string>([
    'chat:sendMessage', // Profiled: 50 calls/sec, registry overhead 5%
  ]);

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest,
    context?: AuthContext
  ): Promise<TResponse> {
    // Fast path for hot operations (skip validation, direct call)
    if (this.hotPaths.has(operation) && !this.config.alwaysValidate) {
      const [domain, method] = operation.split(':');
      return this.plans.get(domain)[method](request, context);
    }

    // Standard path (validation, permissions, logging)
    return this.invokeStandard(operation, request, context);
  }
}

// Singleton plan instances (default)
class PlanRegistry {
  register<T>(name: string, plan: T, metadata: PlanMetadata): void {
    // Plans are singleton by default (injected dependencies are singleton)
    this.plans.set(name, plan);
  }
}

// Per-request plans (explicit opt-in)
class PlanRegistry {
  registerFactory<T>(
    name: string,
    factory: (context: AuthContext) => T,
    metadata: PlanMetadata
  ): void {
    // Factory creates new plan instance per request
    this.planFactories.set(name, factory);
    this.metadata.set(name, { ...metadata, lifecycle: 'per-request' });
  }

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest,
    context?: AuthContext
  ): Promise<TResponse> {
    const [domain, method] = operation.split(':');

    // Check if factory-based
    if (this.planFactories.has(domain)) {
      const factory = this.planFactories.get(domain);
      const plan = factory(context!);
      return plan[method](request, context);
    }

    // Singleton
    const plan = this.plans.get(domain);
    return plan[method](request, context);
  }
}

// Per-transport profiling
class HTTPTransportPlan {
  private metrics = {
    requestCount: 0,
    averageLatency: 0,
    p95Latency: 0,
    errorRate: 0
  };

  async handleRequest(req: Request, res: Response) {
    const start = performance.now();

    try {
      const result = await this.api.invoke(operation, body, context);

      // Track metrics
      const latency = performance.now() - start;
      this.updateMetrics(latency, false);

      // Warn on slow operations
      if (latency > 100) {
        console.warn(`Slow operation ${operation}: ${latency}ms`);
      }

      res.json(result);
    } catch (error) {
      this.updateMetrics(performance.now() - start, true);
      res.status(500).json({ error: error.message });
    }
  }

  private updateMetrics(latency: number, isError: boolean) {
    this.metrics.requestCount++;
    this.metrics.averageLatency =
      (this.metrics.averageLatency * (this.metrics.requestCount - 1) + latency)
      / this.metrics.requestCount;
    this.metrics.errorRate = isError
      ? (this.metrics.errorRate * (this.metrics.requestCount - 1) + 1) / this.metrics.requestCount
      : this.metrics.errorRate * (this.metrics.requestCount - 1) / this.metrics.requestCount;
  }

  getMetrics() {
    return this.metrics;
  }
}
```

**Frequently-Called Operations:**
- Do NOT bypass by default (measure first!)
- Only add to hotPaths after profiling shows >5% overhead
- Bypass skips validation/permissions (security trade-off)
- Document why each operation is in hotPaths

**Plan Instance Caching:**
- **Singleton (default)**: One plan instance per domain (ChatPlan, AIPlan, etc.)
- **Per-request (opt-in)**: New plan instance for each invocation
- Use singleton for stateless plans (all current plans)
- Use per-request for stateful plans (future: transaction-based plans)

**Profile Across Transports:**
- Each transport tracks metrics independently (different bottlenecks)
- HTTP: Track latency, error rate, request count
- IPC: Track serialization time, queue depth
- WebWorker: Track postMessage overhead, worker startup
- Expose metrics via `/api/_metrics` endpoint (HTTP only)

**Alternatives Considered:**
- **Always bypass registry**: Defeats purpose of registry, no validation
- **Per-request plans by default**: Higher memory usage, unnecessary for stateless plans
- **Global profiling only**: Misses transport-specific bottlenecks

**Implementation Notes:**
- Start with NO optimizations (measure first)
- Add hot paths only when profiling proves necessary
- Expose metrics for monitoring (Prometheus format)
- Use Node.js native performance.now() (high resolution)

---

## Summary: Key Principles Applied

Across all decisions, these LAMA principles guided the choices:

1. **Use What You Have First**
   - Explicit registry (refinio.api already has HandlerRegistry)
   - TypeScript interfaces (all plans already export types)
   - Exceptions (entire codebase uses throw/try-catch)
   - ONE.core for state (don't create new state layer)

2. **Fail Fast - No Fallbacks**
   - Throw on error (no Result<T,E>)
   - Throw on registration collision (no silent overwrite)
   - Throw on validation failure (no graceful degradation)
   - Throw on missing permissions (no partial access)

3. **Platform-Agnostic Core**
   - Plans have zero platform dependencies
   - Transport adapters inject platform concerns
   - Tests use real ONE.core (not platform-specific mocks)
   - Same plans work across Electron, browser, mobile

4. **No Premature Optimization**
   - Start with singleton plans (simple, sufficient)
   - Add hot paths only when profiling proves necessary
   - Profile per-transport (different bottlenecks)
   - Measure before optimizing

These decisions provide a solid foundation for Phase 1 implementation while remaining aligned with LAMA's existing architecture and principles.

# Transport Adapter Refactoring

**Proposal**: Refactor IPC layer into an interchangeable transport adapter pattern, enabling the same UI and business logic to work across Electron (IPC), Browser (WebWorker), Expo mobile (React Native bridge), and thin clients (HTTP).

## Current Architecture (lama.cube/lama.electron)

```
electron-ui/ (React)
    ↓ (Electron IPC)
main/ipc/handlers/*.ts (thin adapters)
    ↓
*.core/plans/* (business logic)
    ↓
ONE.core instance (Node.js)
```

**Problem**: IPC layer is Electron-specific. Can't reuse in browser, mobile, or thin clients.

## Proposed Architecture

```
RENDERER SIDE:
    lama.ui/ (shared React components)
        ↓
    TransportAdapter (IPC / HTTP / WebWorker / React Native bridge)
        |
        | (Transport boundary: IPC / HTTP / postMessage / native bridge)
        |
NODEJS SIDE:
        ↓
    refinio.api (IS the plan registry + HTTP/QuicVC endpoints)
        ↓
    *.core/plans/* (business logic)
        ↓
    ONE.core instance
```

**Key insight**: `refinio.api` is not separate from the plan registry - it **becomes** the plan registry with HTTP/QuicVC transport endpoints.

## Architecture Layers

### Renderer Side (UI)
- **lama.ui** - React components, hooks, styles
- **Transport Adapters** - Bridge to backend (IPC, HTTP, WebWorker, React Native bridge)
- **No ONE.core** - All data operations via transport

### Node.js Side (Backend)
- **refinio.api** - Plan registry + HTTP/QuicVC endpoints (THE backend)
- ***.core packages** - Business logic (ChatPlan, ContactsPlan, etc.)
- **ONE.core** - Data storage, versioning, recipes

### refinio.api Role

`refinio.api` **IS the plan registry** - all functionality is implemented as plans:

**Plan Hierarchy** (plans can invoke other plans):

**1. Transport Plans** (lowest level - handle protocols)
- `HTTPTransportPlan` - HTTP API endpoints
- `IPCTransportPlan` - Electron IPC handling
- `StdioTransportPlan` - CLI stdio pipeline
- `WebSocketTransportPlan` - Real-time events
- `QuicVCTransportPlan` - P2P federation

**2. Atomic Business Logic Plans** (from *.core packages)
- `ChatPlan` - Chat operations
- `ContactsPlan` - Contact management
- `AIPlan` - AI operations
- `TopicAnalysisPlan` - Keyword extraction
- `ConnectionPlan` - P2P connections

**3. Coordination Plans** (orchestrate multiple plans)
- `ConversationPlan` - Chat + analysis + AI
- `OnboardingPlan` - User setup + contacts + AI intro
- `SyncPlan` - Connections + CHUM + channels

**Key insight**: Transports are just more plans! They:
- Accept incoming requests from their protocol
- Route to appropriate business logic plans
- Return results in protocol format

Architecture (with hierarchy):
```
UI → HTTPTransportPlan
        ↓
      api.invoke('conversation:sendWithAnalysis')
        ↓
      ConversationPlan
        ↓
      api.invoke('chat:sendMessage') → ChatPlan → ONE.core
        ↓
      api.invoke('topicAnalysis:analyze') → TopicAnalysisPlan → ONE.core
        ↓
      api.invoke('ai:generateResponse') → AIPlan → ONE.core
```

All plans live in the same registry and can invoke each other via `api.invoke()`.

## Key Concepts

### 1. Plans are the Surface

Plans from `*.core` libraries define the universal interface:

```typescript
// @chat/core/plans/ChatPlan.ts
export class ChatPlan {
  constructor(
    private nodeOneCore: any,
    private stateManager?: any
  ) {}

  async sendMessage(params: SendMessageRequest): Promise<SendMessageResponse> {
    // Business logic
  }

  async getMessages(params: GetMessagesRequest): Promise<GetMessagesResponse> {
    // Business logic
  }
}
```

**Key points**:
- Platform-agnostic
- Typed request/response
- Dependency injection
- No transport knowledge

**Plans can be hierarchical** - plans can invoke other plans:

```typescript
// High-level conversation plan
export class ConversationPlan {
  constructor(
    private api: RefinioAPI,  // Can invoke other plans!
    private nodeOneCore: any
  ) {}

  async sendMessageWithAnalysis(params: SendMessageRequest): Promise<ConversationResponse> {
    // 1. Send message using ChatPlan
    const chatResult = await this.api.invoke('chat:sendMessage', params);

    // 2. Analyze message using TopicAnalysisPlan
    const analysis = await this.api.invoke('topicAnalysis:analyzeMessage', {
      topicId: params.topicId,
      messageId: chatResult.messageId
    });

    // 3. Maybe trigger AI response using AIPlan
    if (params.triggerAI) {
      await this.api.invoke('ai:generateResponse', {
        topicId: params.topicId,
        context: analysis
      });
    }

    return { chatResult, analysis };
  }
}
```

This creates powerful composition:
- **Transport plans** → invoke business logic plans
- **Business logic plans** → invoke other business logic plans
- **Coordination plans** → orchestrate multiple plans

### 2. Transport Adapters Bridge Renderer and Node.js

**Renderer Side** - Transport adapters send requests across the boundary:

**Node.js Side** - Plan registry receives requests and invokes plans:

```typescript
// ===== RENDERER SIDE (lama.ui/src/transport/) =====

// Generic adapter interface
export interface TransportAdapter {
  invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse>;

  subscribe(event: string, callback: (data: any) => void): void;
}

// Electron IPC adapter
export class IPCTransportAdapter implements TransportAdapter {
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    return window.electronAPI.invoke(operation, request);
  }

  subscribe(event: string, callback: (data: any) => void): void {
    window.electronAPI.on(event, callback);
  }
}

// HTTP adapter (for thin clients or browser without WebWorker)
export class HTTPTransportAdapter implements TransportAdapter {
  constructor(private baseUrl: string) {}

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const response = await fetch(`${this.baseUrl}/api/${operation}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request)
    });
    return response.json();
  }

  subscribe(event: string, callback: (data: any) => void): void {
    const ws = new WebSocket(`${this.baseUrl}/events`);
    ws.onmessage = (msg) => {
      const { event: eventName, data } = JSON.parse(msg.data);
      if (eventName === event) callback(data);
    };
  }
}

// WebWorker adapter (browser with dedicated worker)
export class WebWorkerTransportAdapter implements TransportAdapter {
  constructor(private worker: Worker) {}

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36);
      const handler = (e: MessageEvent) => {
        if (e.data.id === id) {
          this.worker.removeEventListener('message', handler);
          if (e.data.error) reject(e.data.error);
          else resolve(e.data.result);
        }
      };
      this.worker.addEventListener('message', handler);
      this.worker.postMessage({ id, operation, request });
    });
  }

  subscribe(event: string, callback: (data: any) => void): void {
    this.worker.addEventListener('message', (e: MessageEvent) => {
      if (e.data.event === event) callback(e.data.data);
    });
  }
}

// React Native bridge adapter (Expo mobile)
export class ReactNativeBridgeTransportAdapter implements TransportAdapter {
  constructor(private nativeModule: any) {}

  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    // Call native module which routes to Node.js backend via bridge
    const result = await this.nativeModule.invoke(operation, request);
    return result as TResponse;
  }

  subscribe(event: string, callback: (data: any) => void): void {
    // Subscribe to native module events
    this.nativeModule.addListener(event, callback);
  }
}
```

### 3. refinio.api as Plan Registry (Node.js Side)

`refinio.api` is a plan registry where **transports are plans too**:

```typescript
// ===== NODEJS SIDE (refinio.api) =====

export class RefinioAPI {
  private plans: Map<string, any> = new Map();

  // Plan registration (for ALL plans - business logic AND transports)
  register(namespace: string, plan: any): void {
    this.plans.set(namespace, plan);
  }

  // Plan invocation (works for both business and transport plans)
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const [namespace, method] = operation.split(':');

    const plan = this.plans.get(namespace);
    if (!plan) throw new Error(`No plan registered for: ${namespace}`);

    if (typeof plan[method] !== 'function') {
      throw new Error(`Method ${method} not found on ${namespace} plan`);
    }

    return plan[method](request);
  }
}

// ===== Transport Plans (packages/refinio.api/transports/) =====

// HTTP is just a plan that handles HTTP protocol
export class HTTPTransportPlan {
  constructor(private api: RefinioAPI) {}

  start(port: number): void {
    const app = express();

    // Route HTTP requests to api.invoke()
    app.post('/api/:operation', async (req, res) => {
      try {
        const result = await this.api.invoke(req.params.operation, req.body);
        res.json({ success: true, result });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    app.listen(port);
  }
}

// IPC is just a plan that handles Electron IPC protocol
export class IPCTransportPlan {
  constructor(private api: RefinioAPI) {}

  start(): void {
    ipcMain.handle('invoke', async (event, operation, request) => {
      return this.api.invoke(operation, request);
    });
  }
}

// stdio is just a plan that handles stdin/stdout protocol
export class StdioTransportPlan {
  constructor(private api: RefinioAPI) {}

  start(): void {
    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    rl.on('line', async (line: string) => {
      try {
        const { operation, request } = JSON.parse(line);
        const result = await this.api.invoke(operation, request);
        console.log(JSON.stringify({ success: true, result }));
      } catch (error) {
        console.log(JSON.stringify({ success: false, error: error.message }));
      }
    });
  }
}

// QuicVC is just a plan that handles P2P protocol
export class QuicVCTransportPlan {
  constructor(private api: RefinioAPI) {}

  start(config: QuicVCConfig): void {
    // QuicVC server setup
    // Routes P2P requests to api.invoke()
  }
}
```

### 4. Platform Initialization

Each platform initializes plans and transport differently:

**lama.cube (Electron)** - Node.js main process with IPC:
```typescript
// ===== NODEJS SIDE: lama.cube/main/app.ts =====
import { RefinioAPI } from '@refinio/api';
import { ChatPlan } from '@chat/core/plans/ChatPlan';
import { ContactsPlan } from '@chat/core/plans/ContactsPlan';
import { AIPlan } from '@lama/core/plans/AIPlan';
import { IPCTransportPlan, HTTPTransportPlan, QuicVCTransportPlan } from '@refinio/api/transports';

// Initialize ONE.core
const nodeOneCore = await initNodeOneCore();

// Create refinio.api instance
const api = new RefinioAPI();

// Register business logic plans
api.register('chat', new ChatPlan(nodeOneCore));
api.register('contacts', new ContactsPlan(nodeOneCore));
api.register('ai', new AIPlan(nodeOneCore, llmManager));

// Register and start transport plans
const ipcTransport = new IPCTransportPlan(api);
ipcTransport.start(); // Sets up IPC handlers

// Optional: HTTP transport for CLI/remote access
const httpTransport = new HTTPTransportPlan(api);
httpTransport.start(3000);

// Optional: QuicVC transport for P2P
const quicvcTransport = new QuicVCTransportPlan(api);
quicvcTransport.start({ port: 5000 });
```

**lama.browser (Web Worker)** - Node.js-compatible worker thread or dedicated JS thread with ONE.core:
```typescript
// ===== NODEJS-LIKE ENVIRONMENT: lama.browser/worker/worker.ts =====
import { RefinioAPI } from '@refinio/api';
import { ChatPlan } from '@chat/core/plans/ChatPlan';
import { WebWorkerTransportPlan } from '@refinio/api/transports';
// ... same plan imports

// Initialize ONE.core (IndexedDB storage)
const browserOneCore = await initBrowserOneCore();

// Create refinio.api instance
const api = new RefinioAPI();

// Register business logic plans (same as Electron!)
api.register('chat', new ChatPlan(browserOneCore));
api.register('contacts', new ContactsPlan(browserOneCore));
api.register('ai', new AIPlan(browserOneCore, llmManager));

// Register and start WebWorker transport plan
const workerTransport = new WebWorkerTransportPlan(api);
workerTransport.start(); // Sets up onmessage handler
```

**lama.thin (HTTP server)** - Node.js HTTP API server:
```typescript
// ===== NODEJS SIDE: lama.thin/server/server.ts =====
import { RefinioAPI } from '@refinio/api';
import { ChatPlan } from '@chat/core/plans/ChatPlan';
import { HTTPTransportPlan, StdioTransportPlan, QuicVCTransportPlan } from '@refinio/api/transports';
// ... same plan imports

// Initialize ONE.core
const nodeOneCore = await initNodeOneCore();

// Create refinio.api instance
const api = new RefinioAPI();

// Register business logic plans (same as Electron and Browser!)
api.register('chat', new ChatPlan(nodeOneCore));
api.register('contacts', new ContactsPlan(nodeOneCore));
api.register('ai', new AIPlan(nodeOneCore, llmManager));

// Register and start HTTP transport plan
const httpTransport = new HTTPTransportPlan(api);
httpTransport.start(3000);

// Optional: stdio transport for CLI pipeline
const stdioTransport = new StdioTransportPlan(api);
if (process.argv.includes('--stdio')) {
  stdioTransport.start();
}

// Optional: QuicVC transport for P2P federation
const quicvcTransport = new QuicVCTransportPlan(api);
quicvcTransport.start({ port: 5000 });
```

### 5. Shared UI Components (Renderer Side)

UI components in `lama.ui` use transport adapter (injected at runtime):

```typescript
// ===== RENDERER SIDE: lama.ui/src/hooks/useLamaClient.tsx =====
import { createContext, useContext } from 'react';
import type { TransportAdapter } from '../transport/TransportAdapter';

const TransportContext = createContext<TransportAdapter | null>(null);

export function TransportProvider({
  adapter,
  children
}: {
  adapter: TransportAdapter;
  children: React.ReactNode;
}) {
  return (
    <TransportContext.Provider value={adapter}>
      {children}
    </TransportContext.Provider>
  );
}

export function useLamaClient() {
  const transport = useContext(TransportContext);
  if (!transport) throw new Error('TransportProvider not found');

  return {
    chat: {
      sendMessage: (params) => transport.invoke('chat:sendMessage', params),
      getMessages: (params) => transport.invoke('chat:getMessages', params),
    },
    contacts: {
      getContacts: () => transport.invoke('contacts:getContacts', {}),
      createContact: (params) => transport.invoke('contacts:createContact', params),
    },
    ai: {
      sendMessage: (params) => transport.invoke('ai:sendMessage', params),
    },
  };
}
```

**Usage in Electron (Renderer Process)**:
```typescript
// ===== RENDERER SIDE: lama.cube/electron-ui/src/main.tsx =====
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { IPCTransportAdapter } from '@lama/ui/transport/IPCTransportAdapter';
import { App } from '@lama/ui/App';

const adapter = new IPCTransportAdapter();

root.render(
  <TransportProvider adapter={adapter}>
    <App />
  </TransportProvider>
);
```

**Usage in Browser (Main Thread)**:
```typescript
// ===== RENDERER SIDE: lama.browser/browser-ui/src/main.tsx =====
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { WebWorkerTransportAdapter } from '@lama/ui/transport/WebWorkerTransportAdapter';
import { App } from '@lama/ui/App';

const worker = new Worker(new URL('./worker/worker.ts', import.meta.url));
const adapter = new WebWorkerTransportAdapter(worker);

root.render(
  <TransportProvider adapter={adapter}>
    <App />
  </TransportProvider>
);
```

**Usage in Expo Mobile (React Native)**:
```typescript
// ===== RENDERER SIDE: lama.mobile/src/App.tsx =====
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { ReactNativeBridgeTransportAdapter } from '@lama/ui/transport/ReactNativeBridgeTransportAdapter';
import { App } from '@lama/ui/App';
import { NativeModules } from 'react-native';

const adapter = new ReactNativeBridgeTransportAdapter(NativeModules.LamaAPI);

export default function MobileApp() {
  return (
    <TransportProvider adapter={adapter}>
      <App />
    </TransportProvider>
  );
}
```

**Usage in Thin Client (Browser)**:
```typescript
// ===== RENDERER SIDE: lama.thin-client/src/main.tsx =====
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { HTTPTransportAdapter } from '@lama/ui/transport/HTTPTransportAdapter';
import { App } from '@lama/ui/App';

const adapter = new HTTPTransportAdapter('https://api.lama.local');

root.render(
  <TransportProvider adapter={adapter}>
    <App />
  </TransportProvider>
);
```

## Benefits

### 1. Code Reuse

**Same business logic** across all platforms:
- Plans written once in `*.core`
- No duplication
- Single source of truth

**Same UI** across all platforms:
- Components written once in `lama.ui`
- Transport-agnostic
- Platform differences handled by adapter

### 2. Simplified Architecture

**Before** (per platform):
- Custom IPC layer
- Custom bridge code
- Custom UI components

**After** (shared):
- Generic transport adapter
- Shared plan registry
- Shared UI components

### 3. New Deployment Options

With this pattern, you can easily support:

- **lama.cube** - Electron desktop app (IPC)
- **lama.browser** - Browser-based (WebWorker)
- **lama.thin** - Thin client (HTTP API to server)
- **lama.mobile** - Expo mobile for iOS/Android (React Native bridge pattern)
- **refinio.cli** - Command-line tool (direct plan invocation OR HTTP to refinio.api)

### 4. CLI as GUI Replacement

**refinio.cli** can call into `refinio.api` as a full replacement for the GUI.

**Critical**: CLI must build state (authentication, capabilities) with refinio.api before use:

```typescript
// refinio.cli initialization flow
import { RefinioAPI } from '@refinio/api';

// 1. Initialize refinio.api
const api = new RefinioAPI(nodeOneCore);
api.setupHTTP(3000);

// 2. Authenticate
const session = await api.authenticate({
  username: 'user@example.com',
  password: '...'
});

// 3. Get capabilities (what can this user do?)
const capabilities = await api.getCapabilities(session.token);
// Returns: { canChat: true, canManageContacts: true, ... }

// 4. Now CLI can invoke plans
await api.invoke('chat:sendMessage', {
  token: session.token,
  topicId,
  content
});
```

**State Management**:
- **Session tokens** - Maintain authentication across CLI calls
- **Capability checks** - Enforce permissions before plan invocation
- **Connection pooling** - Reuse connections for multiple operations

**CLI Options**:

```typescript
// Option 1: Direct plan invocation (in-process)
// - Pro: Fast, no network overhead
// - Con: Must initialize ONE.core in CLI process
import { ChatPlan } from '@chat/core/plans/ChatPlan';
const chatPlan = new ChatPlan(nodeOneCore);
await chatPlan.sendMessage({ topicId, content });

// Option 2: HTTP to refinio.api (remote)
// - Pro: Stateless CLI, shared backend
// - Con: Network overhead, requires running server
const response = await fetch('http://localhost:3000/api/chat:sendMessage', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${session.token}`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({ topicId, content })
});
```

Benefits:
- **Same API** - CLI uses same plans as GUI
- **Automation** - Script complex workflows
- **Testing** - Easy integration testing
- **Headless** - Run without GUI
- **Remote** - Call refinio.api over network
- **Authentication** - Secure access control
- **Capabilities** - Permission-based operations

### 5. Testing Benefits

**Test plans directly**:
```typescript
// No transport layer needed
const chatPlan = new ChatPlan(mockOneCore);
const result = await chatPlan.sendMessage({ message: 'test' });
expect(result.success).toBe(true);
```

**Test transports independently**:
```typescript
// Mock plan registry
const mockRegistry = new PlanRegistry();
mockRegistry.register('chat', mockChatPlan);

const adapter = new IPCTransportAdapter();
const result = await adapter.invoke('chat:sendMessage', { message: 'test' });
```

### 6. Makes lama.thin Redundant

If `lama.thin` was meant to be a thin client with HTTP API:
- The HTTP adapter pattern **replaces** the need for a separate package
- `lama.ui` + `HTTPTransportAdapter` = thin client
- Server runs same plan registry as Electron/Browser

## Implementation Plan

### Phase 1: Create Transport Abstraction (Week 1)

1. **Create transport adapter interface**:
   - `lama.ui/src/transport/TransportAdapter.ts` - Interface
   - `lama.ui/src/transport/IPCTransportAdapter.ts` - Electron IPC
   - `lama.ui/src/transport/WebWorkerTransportAdapter.ts` - WebWorker
   - `lama.ui/src/transport/ReactNativeBridgeTransportAdapter.ts` - React Native bridge
   - `lama.ui/src/transport/HTTPTransportAdapter.ts` - HTTP API

2. **Create plan registry**:
   - `packages/plan-registry/` - Shared registry package
   - `PlanRegistry.ts` - Route operations to plans
   - `PlanDescriptor.ts` - Type definitions

3. **Create React hooks**:
   - `lama.ui/src/hooks/useLamaClient.tsx` - Transport context
   - Type-safe operation wrappers

### Phase 2: Refactor lama.cube (Week 2)

1. **Update main process**:
   - Replace `main/ipc/handlers/*` with plan registry
   - Initialize plans at startup
   - Route IPC to registry

2. **Update UI**:
   - Wrap app with `TransportProvider`
   - Replace direct IPC calls with `useLamaClient()`
   - Remove Electron-specific code from components

3. **Test**:
   - Verify all existing functionality works
   - No UI changes

### Phase 3: Implement lama.browser (Week 3-4)

1. **Create Web Worker**:
   - `lama.browser/worker/worker.ts` - Worker entry point
   - Initialize ONE.core with IndexedDB storage
   - Initialize plan registry
   - Handle postMessage

2. **Update UI**:
   - Use same `lama.ui` components as lama.cube
   - Use `WebWorkerTransportAdapter`
   - Platform-specific initialization only

3. **Test**:
   - Verify all plans work in browser
   - Verify UI matches Electron

### Phase 4: HTTP API Option (Week 5)

1. **Create HTTP server**:
   - Express server with plan registry
   - POST `/api/:operation` endpoint
   - WebSocket for events

2. **Create thin client demo**:
   - Simple HTML page
   - Uses `HTTPTransportAdapter`
   - Same `lama.ui` components

### Phase 5: Documentation & Migration (Week 6)

1. **Update documentation**:
   - Architecture diagrams
   - Transport adapter guide
   - Migration guide for custom code

2. **Deprecate old patterns**:
   - Mark old IPC handlers as deprecated
   - Migration path for custom handlers

## File Structure

```
lama/
├── lama.ui/                        # RENDERER SIDE: Shared UI components
│   ├── src/
│   │   ├── transport/              # Transport adapters (renderer-side)
│   │   │   ├── TransportAdapter.ts
│   │   │   ├── IPCTransportAdapter.ts
│   │   │   ├── WebWorkerTransportAdapter.ts
│   │   │   ├── ReactNativeBridgeTransportAdapter.ts
│   │   │   └── HTTPTransportAdapter.ts
│   │   ├── hooks/
│   │   │   └── useLamaClient.tsx
│   │   ├── components/             # UI components
│   │   └── App.tsx
│   └── package.json
│
├── packages/
│   ├── refinio.api/                # NODEJS SIDE: Plan registry + transports
│   │   ├── RefinioAPI.ts           # Main API class
│   │   ├── transports/
│   │   │   ├── HTTPTransport.ts
│   │   │   ├── IPCTransport.ts
│   │   │   ├── StdioTransport.ts
│   │   │   └── QuicVCTransport.ts
│   │   └── package.json
│   ├── one.core/                   # @refinio/one.core
│   └── one.models/                 # @refinio/one.models
│
├── *.core/                         # NODEJS SIDE: Business logic
│   ├── lama.core/                  # AI, LLM, handlers
│   ├── chat.core/                  # Chat plans
│   ├── connection.core/            # Connection plans
│   └── ...
│
├── lama.cube/                      # Electron app
│   ├── main/                       # NODEJS SIDE: Electron main process
│   │   ├── app.ts                  # Initialize refinio.api + plans
│   │   └── plans/                  # Initialization plans
│   └── electron-ui/                # RENDERER SIDE: Uses lama.ui + IPC adapter
│
├── lama.browser/                   # Browser app
│   ├── worker/                     # NODEJS-LIKE: Web Worker thread
│   │   └── worker.ts               # Initialize refinio.api + ONE.core
│   └── browser-ui/                 # RENDERER SIDE: Uses lama.ui + WebWorker adapter
│
└── lama.thin/ (optional)           # Thin client
    ├── server/                     # NODEJS SIDE: HTTP API server
    │   └── server.ts               # Initialize refinio.api
    └── client/                     # RENDERER SIDE: Uses lama.ui + HTTP adapter
```

## Backwards Compatibility

**Maintain existing IPC handlers** during transition:

```typescript
// lama.cube/main/ipc/handlers/chat.ts (legacy)
import { ChatPlan } from '@chat/core/plans/ChatPlan';

const chatPlan = new ChatPlan(nodeOneCore);

export default {
  async sendMessage(event, params) {
    console.warn('DEPRECATED: Use registry-based invocation');
    return chatPlan.sendMessage(params);
  }
};
```

Gradually migrate UI components to use `useLamaClient()` instead of direct IPC.

## Security Considerations

### 1. Transport Security

**IPC** (Electron):
- contextBridge isolation
- No direct Node.js access from renderer

**WebWorker**:
- Same-origin policy
- No direct access to main thread

**HTTP**:
- Authentication required
- HTTPS only
- CORS configuration
- Rate limiting

### 2. Plan Security

Plans should validate:
- Input parameters
- User permissions
- Rate limits
- Resource access

### 3. Event Streaming

**IPC/WebWorker**: Direct event push
**HTTP**: WebSocket or Server-Sent Events with authentication

## Open Questions

1. **TypeScript types for operations**: How to share types between UI and plans?
   - **Option A**: Generate types from plans
   - **Option B**: Shared type definitions in `*.core`

2. **Error handling**: Standardized error format across transports?
   - **Option A**: Throw errors, let transport serialize
   - **Option B**: Result<T, E> pattern

3. **Streaming responses**: How to handle streaming (AI responses)?
   - **Option A**: Events via subscription
   - **Option B**: AsyncIterator support in transport

4. **State management**: Where does state live?
   - Plans are stateless (dependency injection)
   - State in ONE.core models
   - UI state in React

## Conclusion

This refactoring:
- ✅ **Makes lama.thin redundant** - HTTP adapter provides thin client capability
- ✅ **Enables code reuse** - Same UI and plans across all platforms
- ✅ **Simplifies architecture** - Clear separation of concerns
- ✅ **Enables new deployments** - Easy to add new transports
- ✅ **Improves testability** - Plans and transports tested independently

**Next step**: Approve this design and begin Phase 1 implementation.

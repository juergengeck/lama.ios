# Transport Adapter Refactoring - Summary

## The Big Idea

Make IPC an **interchangeable consumer** of the Plan interface, enabling the same UI (`lama.ui`) to work across all platforms with different transport mechanisms.

## Current Problem

```
lama.cube:     electron-ui → Electron IPC → handlers → plans
lama.browser:  browser-ui  → (needs different setup) → plans
lama.thin:     (would need separate implementation)
lama.mobile:   (would need separate implementation)
```

Each requires custom UI and transport code.

## Proposed Solution

```
RENDERER SIDE (lama.ui):
    React Components
        ↓
    TransportAdapter (injected at runtime)
        ↓ (IPC / HTTP / WebWorker / stdio)

NODEJS SIDE:
        ↓
    Transport Plans (IPCTransportPlan, HTTPTransportPlan, StdioTransportPlan, etc.)
        ↓
    refinio.api.invoke()
        ↓
    Business Logic Plans (ChatPlan, ContactsPlan, AIPlan, etc.)
        ↓
    ONE.core
```

**Key insight**: Transports are just more plans! They accept protocol-specific requests and route to business logic plans.

## Key Benefits

### 1. Plans are the Surface
Business logic plans from `*.core` packages are the universal interface:
- Written once
- Work everywhere
- Transport-agnostic
- **Hierarchical** - plans can invoke other plans via `api.invoke()`

**Plan Hierarchy**:
- **Transport Plans** - Protocol handlers (HTTP, IPC, stdio, WebWorker)
- **Atomic Plans** - Single-purpose business logic (Chat, AI, Contacts)
- **Coordination Plans** - Orchestrate multiple plans (Conversation, Onboarding, Sync)

### 2. Transports are Just More Plans
**Key insight**: Transport handling is implemented as plans too!

Transport plans handle incoming protocol requests:
- **IPCTransportPlan** - Handles Electron IPC protocol
- **HTTPTransportPlan** - Handles HTTP REST protocol
- **WebWorkerTransportPlan** - Handles WebWorker postMessage protocol
- **StdioTransportPlan** - Handles stdin/stdout JSON protocol

All transport plans route to business logic plans via `api.invoke()`.

### 3. UI is Shared
`lama.ui` components work with any transport:
```typescript
// Electron
<TransportProvider adapter={new IPCTransportAdapter()}>
  <App />
</TransportProvider>

// Browser
<TransportProvider adapter={new WebWorkerTransportAdapter(worker)}>
  <App />
</TransportProvider>

// Expo Mobile
<TransportProvider adapter={new ReactNativeBridgeAdapter()}>
  <App />
</TransportProvider>

// Thin client
<TransportProvider adapter={new HTTPTransportAdapter(url)}>
  <App />
</TransportProvider>
```

### 4. lama.thin Becomes Redundant
Instead of a separate `lama.thin` package:
- **Server**: Node.js app with plan registry + HTTP endpoints
- **Client**: Just use `lama.ui` + `HTTPTransportAdapter`

No need for separate package!

### 5. refinio.cli as GUI Replacement
Command-line interface can call into `refinio.api` as a full GUI replacement.

**CLI Transport Options**:

**stdio (Unix-style)**:
```bash
# Pipe JSON commands to stdin
echo '{"operation":"chat:sendMessage","request":{...}}' | refinio-api --stdio

# Or interactive mode
refinio-api --stdio
> {"operation":"auth:login","request":{...}}
< {"success":true,"result":{"token":"..."}}
```

**HTTP (Remote)**:
```bash
# Call HTTP API
curl -X POST http://localhost:3000/api/chat:sendMessage \
  -H "Authorization: Bearer ..." \
  -d '{"topicId":"abc","content":"Hello"}'
```

**In-process (Direct)**:
```typescript
// Direct plan invocation (no network)
const chatPlan = new ChatPlan(nodeOneCore);
await chatPlan.sendMessage({ topicId, content });
```

Benefits:
- **Automation** - Script workflows
- **Testing** - Integration tests
- **Headless** - No GUI needed
- **Remote** - Call API over network
- **Same Plans** - Uses same business logic as GUI
- **Secure** - Authentication and capability checks

## Implementation Overview

### Phase 1: Create Abstractions
1. `TransportAdapter` interface (renderer side)
2. `PlanRegistry` (Node.js side)
3. React hooks (`useLamaClient`)

### Phase 2: Refactor lama.cube
1. Replace IPC handlers with plan registry
2. Update UI to use transport adapter
3. Keep existing functionality

### Phase 3: Implement lama.browser
1. Create Web Worker with plan registry
2. Use same lama.ui components
3. Use WebWorker transport adapter

### Phase 4: Implement Expo Mobile
1. Create React Native bridge transport plan
2. Adapt lama.ui for React Native components
3. Test on iOS and Android

### Phase 5: HTTP Option
1. Create HTTP server with plan registry
2. Demo thin client with HTTP transport

## Example: Sending a Message

### Renderer Side (Same for all platforms)
```typescript
const client = useLamaClient();
await client.chat.sendMessage({
  topicId: 'abc',
  content: 'Hello'
});
```

### Transport Layer (Different per platform)
```typescript
// Electron: IPC
window.electronAPI.invoke('chat:sendMessage', { ... })

// Browser: WebWorker
worker.postMessage({ operation: 'chat:sendMessage', request: { ... } })

// Thin Client: HTTP
fetch('/api/chat:sendMessage', { method: 'POST', body: { ... } })
```

### Backend (Same for all platforms)
```typescript
// refinio.api routes to ChatPlan
const result = await api.invoke('chat:sendMessage', request);
return result;
```

All transports (IPC, HTTP, WebWorker, stdio) use the same backend.

## File Changes

### New Packages
- `lama.ui/src/transport/` - Transport adapters (renderer)
- `packages/refinio.api/` - Plan registry + transports (Node.js)

### Modified Packages
- `lama.cube/` - Use refinio.api instead of IPC handlers
- `lama.browser/` - Add worker with refinio.api
- `lama.ui/` - Add `useLamaClient` hook
- `refinio.cli/` - Add authentication and capability management

### Deprecated
- `lama.thin/` - Redundant (use lama.ui + HTTP adapter)

## Migration Path

1. **Week 1-2**: Create transport abstraction, test with lama.cube
2. **Week 3-4**: Implement lama.browser with Web Worker
3. **Week 5-6**: Implement Expo mobile with React Native bridge
4. **Week 7**: Add HTTP transport option
5. **Week 8**: Documentation and deprecation

## Questions to Answer

1. TypeScript types for operations - shared or generated?
2. Error handling format - throw or Result<T, E>?
3. Streaming responses - events or AsyncIterator?
4. State management - where does it live?

## Next Steps

1. Review and approve this design
2. Create Phase 1 tasks in issue tracker
3. Begin implementation with lama.cube refactoring

---

**Full details**: See `TRANSPORT-ADAPTER-REFACTORING.md`

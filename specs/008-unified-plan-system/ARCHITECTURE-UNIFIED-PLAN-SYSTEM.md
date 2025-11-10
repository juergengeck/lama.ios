# Unified Plan System Architecture

**Status**: Proposed refactoring for lama ecosystem

## Core Insights

### 1. Plans are the Universal Surface
All functionality is implemented as plans - platform-agnostic business logic with typed request/response interfaces.

### 2. refinio.api IS the Plan Registry
Not a separate component - it **becomes** the registry that routes operations to plans.

### 3. Transports are Just More Plans
Protocol handling (HTTP, IPC, stdio, WebWorker) is implemented as plans that route to business logic plans.

### 4. Plans are Hierarchical
Plans can invoke other plans via `api.invoke()`, enabling powerful composition patterns.

### 5. stdio is a Transport Surface
CLI communicates via stdin/stdout JSON, making refinio.cli work like a Unix tool.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│ RENDERER SIDE (lama.ui)                                          │
│  - React components                                              │
│  - TransportAdapter (injected)                                   │
└───────────────────────┬─────────────────────────────────────────┘
                        │
                        │ IPC / HTTP / stdio / WebWorker
                        │
┌───────────────────────▼─────────────────────────────────────────┐
│ NODEJS SIDE (refinio.api)                                        │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │ Transport Plans (Protocol Handlers)                      │    │
│  │  - HTTPTransportPlan                                     │    │
│  │  - IPCTransportPlan                                      │    │
│  │  - StdioTransportPlan                                    │    │
│  │  - WebWorkerTransportPlan                                │    │
│  │  - QuicVCTransportPlan                                   │    │
│  └────────────────────┬────────────────────────────────────┘    │
│                       │                                           │
│                       │ api.invoke(operation, request)            │
│                       │                                           │
│  ┌────────────────────▼───────────────────────────────────┐     │
│  │ Plan Registry                                           │     │
│  │  - Routes operations to plans                           │     │
│  │  - All plans registered here                            │     │
│  └────────────────────┬───────────────────────────────────┘     │
│                       │                                           │
│  ┌────────────────────▼───────────────────────────────────┐     │
│  │ Coordination Plans (Orchestration)                      │     │
│  │  - ConversationPlan (chat + analysis + AI)             │     │
│  │  - OnboardingPlan (setup + contacts + intro)           │     │
│  │  - SyncPlan (connections + CHUM + channels)            │     │
│  └────────────────────┬───────────────────────────────────┘     │
│                       │                                           │
│                       │ api.invoke() to atomic plans              │
│                       │                                           │
│  ┌────────────────────▼───────────────────────────────────┐     │
│  │ Atomic Business Logic Plans (*.core packages)          │     │
│  │  - ChatPlan                                             │     │
│  │  - ContactsPlan                                         │     │
│  │  - AIPlan                                               │     │
│  │  - TopicAnalysisPlan                                    │     │
│  │  - ConnectionPlan                                       │     │
│  │  - MemoryPlan                                           │     │
│  └────────────────────┬───────────────────────────────────┘     │
│                       │                                           │
│                       ▼                                           │
│  ┌──────────────────────────────────────────────────────┐       │
│  │ ONE.core (Data Layer)                                 │       │
│  │  - Storage                                             │       │
│  │  - Versioning                                          │       │
│  │  - Recipes                                             │       │
│  │  - Access control                                      │       │
│  └────────────────────────────────────────────────────────┘      │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
```

## Example: Sending a Message with Analysis

### 1. User Action (Renderer)
```typescript
// lama.ui component
const client = useLamaClient();
await client.conversation.sendWithAnalysis({
  topicId: 'abc123',
  content: 'Hello world',
  triggerAI: true
});
```

### 2. Transport Layer
```typescript
// HTTPTransportPlan receives POST /api/conversation:sendWithAnalysis
// Routes to api.invoke()
```

### 3. Coordination Plan
```typescript
// ConversationPlan orchestrates multiple atomic plans
class ConversationPlan {
  async sendWithAnalysis(params) {
    // Step 1: Send message
    const chatResult = await this.api.invoke('chat:sendMessage', {
      topicId: params.topicId,
      content: params.content
    });

    // Step 2: Analyze keywords
    const analysis = await this.api.invoke('topicAnalysis:analyzeMessage', {
      topicId: params.topicId,
      messageId: chatResult.messageId
    });

    // Step 3: Trigger AI response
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

### 4. Atomic Plans
```typescript
// ChatPlan.sendMessage() → ONE.core storage
// TopicAnalysisPlan.analyzeMessage() → ONE.core storage + LLM
// AIPlan.generateResponse() → LLM + ONE.core storage
```

### 5. Data Layer
```typescript
// ONE.core stores:
// - Message objects
// - Keyword objects
// - Subject objects
// - AI response messages
```

## Transport Comparison

| Transport | Use Case | Protocol | State |
|-----------|----------|----------|-------|
| **IPC** | Electron desktop app | ipcMain.handle() | Process-local |
| **HTTP** | Web app, remote API | POST /api/:operation | Stateless |
| **stdio** | CLI, Unix pipeline | JSON on stdin/stdout | Stateless |
| **WebWorker** | Browser with worker | postMessage() | Thread-local |
| **React Native Bridge** | Expo mobile (iOS/Android) | Native module bridge | App-local |
| **QuicVC** | P2P federation | QUIC + VC | Peer-to-peer |

## Plan Types

### Transport Plans (Protocol Handlers)
**Purpose**: Accept incoming requests in protocol format, route to business logic.

**Pattern**:
```typescript
class HTTPTransportPlan {
  constructor(private api: RefinioAPI) {}

  start(port: number): void {
    app.post('/api/:operation', async (req, res) => {
      const result = await this.api.invoke(req.params.operation, req.body);
      res.json({ success: true, result });
    });
  }
}
```

### Atomic Plans (Single Purpose)
**Purpose**: Implement one specific domain capability.

**Pattern**:
```typescript
class ChatPlan {
  constructor(private nodeOneCore: any) {}

  async sendMessage(params: SendMessageRequest): Promise<SendMessageResponse> {
    // Single-purpose business logic
  }
}
```

### Coordination Plans (Orchestration)
**Purpose**: Coordinate multiple atomic plans to implement complex workflows.

**Pattern**:
```typescript
class ConversationPlan {
  constructor(private api: RefinioAPI, private nodeOneCore: any) {}

  async sendWithAnalysis(params): Promise<ConversationResponse> {
    const chatResult = await this.api.invoke('chat:sendMessage', params);
    const analysis = await this.api.invoke('topicAnalysis:analyze', {...});
    const aiResponse = await this.api.invoke('ai:generate', {...});
    return { chatResult, analysis, aiResponse };
  }
}
```

## Benefits of Unified Plan System

### 1. Extreme Code Reuse
- Plans written once
- Work across all platforms
- Transport-agnostic

### 2. Composition via Hierarchy
- Coordination plans orchestrate atomic plans
- Transport plans route to business logic plans
- Powerful building blocks

### 3. Testing Simplicity
```typescript
// Test atomic plan directly
const chatPlan = new ChatPlan(mockOneCore);
const result = await chatPlan.sendMessage({ ... });

// Test coordination plan
const conversationPlan = new ConversationPlan(mockApi, mockOneCore);
const result = await conversationPlan.sendWithAnalysis({ ... });

// Test transport plan
const httpTransport = new HTTPTransportPlan(mockApi);
// Test HTTP endpoints
```

### 4. Deployment Flexibility
Same codebase supports:
- **Electron desktop** (IPC transport)
- **Browser app** (WebWorker transport)
- **HTTP server** (HTTP transport)
- **CLI tool** (stdio transport)
- **Expo mobile** (React Native bridge transport - iOS and Android)

### 5. Clean Architecture
```
UI layer:       lama.ui (platform-agnostic React)
Transport:      Transport plans (protocol handlers)
Business logic: Atomic + coordination plans
Data:           ONE.core
```

## refinio.cli Integration

### Option 1: stdio Pipeline (Unix-style)
```bash
# Interactive mode
refinio-api --stdio
> {"operation":"auth:login","request":{"username":"...","password":"..."}}
< {"success":true,"result":{"token":"..."}}
> {"operation":"chat:sendMessage","request":{"token":"...","topicId":"abc","content":"Hello"}}
< {"success":true,"result":{"messageId":"..."}}

# Scripted
echo '{"operation":"chat:sendMessage","request":{...}}' | refinio-api --stdio
```

### Option 2: HTTP Remote
```bash
curl -X POST http://localhost:3000/api/chat:sendMessage \
  -H "Authorization: Bearer ..." \
  -d '{"topicId":"abc","content":"Hello"}'
```

### Option 3: In-Process
```typescript
import { ChatPlan } from '@chat/core/plans/ChatPlan';
const chatPlan = new ChatPlan(nodeOneCore);
await chatPlan.sendMessage({ topicId, content });
```

## Migration Path

### Phase 1: Create Foundation
1. Create `refinio.api` package with plan registry
2. Create transport plan interfaces
3. Implement `IPCTransportPlan` for lama.cube

### Phase 2: Refactor lama.cube
1. Replace IPC handlers with plan registry
2. Register business logic plans
3. Register IPC transport plan
4. Test all existing functionality

### Phase 3: Add stdio Transport
1. Implement `StdioTransportPlan`
2. Update refinio.cli to use stdio
3. Add authentication and capabilities

### Phase 4: Implement lama.browser
1. Implement `WebWorkerTransportPlan`
2. Create Web Worker with plan registry
3. Use same lama.ui components
4. Test in browser

### Phase 5: Implement Expo Mobile
1. Implement `ReactNativeBridgeTransportPlan`
2. Create Expo app with plan registry native module
3. Adapt lama.ui components for React Native
4. Test on iOS and Android

### Phase 6: HTTP API Option
1. Implement `HTTPTransportPlan`
2. Create standalone HTTP server
3. Thin client demo with lama.ui

### Phase 7: Coordination Plans
1. Identify common workflows
2. Create coordination plans
3. Refactor UI to use coordination plans
4. Reduce complexity in UI layer

## Key Decisions

### Why Plans?
- **Testable**: Pure functions with dependency injection
- **Reusable**: Platform-agnostic by design
- **Composable**: Hierarchical invocation via api.invoke()
- **Discoverable**: All operations in one registry

### Why Transports as Plans?
- **Consistency**: Everything is a plan
- **Simplicity**: Same registration and invocation pattern
- **Flexibility**: Easy to add new transports
- **Testing**: Transport logic tested like any other plan

### Why Hierarchy?
- **Coordination**: Complex workflows as plans
- **Separation**: UI doesn't orchestrate, plans do
- **Reuse**: Coordination plans work across all platforms
- **Evolution**: Easy to refactor workflows

## Conclusion

The unified plan system provides:
- ✅ **Single source of truth** - Plans are the API
- ✅ **Extreme flexibility** - Multiple deployment options
- ✅ **Clean architecture** - Clear separation of concerns
- ✅ **Easy testing** - All plans testable in isolation
- ✅ **Powerful composition** - Hierarchical plan invocation

**Next step**: Approve and begin Phase 1 implementation.

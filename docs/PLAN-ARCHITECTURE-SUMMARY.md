# LAMA Plan Architecture - Complete Summary

**ONE's Plan pattern as the universal API layer**

## Core Principle

From ONE first principles:
> "Transactions in ONE are defined in ONE objects called **Plan**. Plan objects reference immutable functions and their parameters. After a Plan object has been evaluated, the Plan object and the result are referenced in a **Story** object."

We've implemented this pattern as **PlanRegistry** - the universal API for all ONE operations.

## Complete Architecture

```
┌─────────────────────────────────────────────────────┐
│                 ONE Platform                         │
│         @refinio/one.core + @refinio/one.models     │
└─────────────────────────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────┐
│              refinio.api (Universal API)             │
│                                                     │
│  PlanRegistry                                        │
│  ├── ONE Plans (one.storage, one.leute, etc.)      │
│  ├── App Plans (lama.*, myapp.*, etc.)             │
│  └── Story objects (audit trail)                    │
│                                                     │
│  Transport Adapters                                  │
│  ├── stdio (MCP) - for Claude Code                 │
│  ├── QUIC - for P2P clients                        │
│  ├── REST - for web apps                           │
│  └── IPC - for Electron                            │
│                                                     │
│  Client Library                                      │
│  └── OnePlanClient (REST/QUIC)                     │
└─────────────────────────────────────────────────────┘
                         ↓
        ┌────────────────┴────────────────┬───────────────┐
        ↓                                 ↓               ↓
┌───────────────┐              ┌──────────────────┐  ┌──────────────┐
│ refinio.one   │              │ lama.electron    │  │ lama.browser │
│               │              │                  │  │              │
│ Reference     │              │ Desktop App      │  │ Browser App  │
│ Server        │              │                  │  │              │
│               │              │ PlanRegistry     │  │ PlanRegistry │
│ PlanRegistry  │              │ + ONE.core       │  │ + ONE.core   │
│ + ONE.core    │              │ (File system)    │  │ (IndexedDB)  │
│ (File system) │              │                  │  │              │
│               │              │ Exposes:         │  │ Self-        │
│ Exposes:      │              │ - IPC (UI)       │  │ contained    │
│ - stdio (MCP) │              │ - REST (opt)     │  │ Standalone   │
│ - QUIC        │              │ - MCP (opt)      │  │              │
│ - REST        │              └──────────────────┘  └──────────────┘
└───────────────┘                       ↓
                                        ↓
                              ┌──────────────────┐
                              │ lama.thin (NEW)  │
                              │                  │
                              │ Pure UI Client   │
                              │ NO ONE.core      │
                              │                  │
                              │ OnePlanClient    │
                              │ (connects to     │
                              │  electron/one)   │
                              └──────────────────┘
```

## Key Components

### 1. refinio.api - Universal API Layer

**Location**: `/packages/refinio.api/`

**Purpose**: ONE's canonical API following Plan pattern

**Contains**:
- **PlanRegistry** - Manages Plans, executes transactions, creates Story objects
- **ONE Plans** - Core ONE operations (storage, leute, channels, crypto, instance)
- **Transport Adapters** - stdio/MCP, QUIC, REST, IPC
- **OnePlanClient** - Client library for remote access
- **Server Implementations** - Ready-to-use servers

**Key Files**:
```
refinio.api/
├── src/
│   ├── registry/
│   │   ├── PlanRegistry.ts              # Core registry
│   │   └── initialize-one-handlers.ts   # ONE Plans
│   ├── handlers/                         # ONE Plan implementations
│   │   ├── OneStoragePlan.ts
│   │   ├── OneLeutePlan.ts
│   │   ├── OneChannelsPlan.ts
│   │   ├── OneCryptoPlan.ts
│   │   └── OneInstancePlan.ts
│   ├── transports/                       # Transport adapters
│   │   ├── QuicTransport.ts
│   │   ├── McpTransport.ts
│   │   ├── RestTransport.ts
│   │   └── IpcTransport.ts
│   ├── servers/                          # Server implementations
│   │   ├── mcp-stdio-server.ts
│   │   ├── quic-server.ts
│   │   └── rest-server.ts
│   └── client/                           # Client library
│       ├── OnePlanClient.ts
│       └── typed-plans.ts
```

### 2. refinio.one - Reference Server

**Location**: `/packages/refinio.one/`

**Purpose**: Reference implementation of ONE platform

**What it does**:
- Initializes ONE.core + ONE.models
- Registers all ONE Plans
- Exposes via stdio/MCP, QUIC, REST
- Used by Claude Code, CLI tools, web apps

**Usage**:
```bash
# MCP server for Claude Code
refinio-one

# QUIC server
refinio-one --transport=quic --port=8080

# REST server
refinio-one --transport=rest --port=3000
```

**MCP Configuration** (~/.config/claude/mcp.json):
```json
{
  "mcpServers": {
    "one": {
      "command": "refinio-one"
    }
  }
}
```

### 3. lama.electron - Desktop Application

**Location**: `/lama.electron/`

**Purpose**: Full LAMA desktop app

**Architecture**:
- **Main process**: PlanRegistry + ONE.core (File system)
- **Renderer**: React UI
- **Communication**: IPC (using PlanRegistry)

**Plans**:
- `one.*` - Core ONE operations
- `lama.memory.*` - Subject storage
- `lama.chatMemory.*` - Chat-memory integration
- `lama.aiAssistant.*` - AI assistant
- `lama.subjects.*` - Subject analysis
- `lama.proposals.*` - Context-aware proposals

**Exposes** (optional):
- IPC (for renderer)
- REST API (for lama.thin)
- MCP server (for Claude Code)

### 4. lama.browser - Standalone Browser App

**Location**: `/lama.browser/`

**Purpose**: **Fully self-contained browser application**

**Critical**:
- ✅ **KEEPS ONE.core** (runs in browser via IndexedDB)
- ✅ **Self-contained** (no server required)
- ✅ **Standalone** (works offline)
- ✅ **Uses PlanRegistry** (internal architecture only)

**Architecture**:
```
lama.browser/
├── React UI
├── PlanRegistry (local)
│   ├── one.* Plans
│   └── lama.* Plans
├── ONE.core (IndexedDB)
└── ONE.models
```

**Why it's different**:
- Desktop app users → lama.electron
- Web app users → lama.browser (standalone)
- Thin client users → lama.thin (connects to server)

**Key point**: lama.browser is NOT a thin client - it's a complete ONE instance running in the browser!

### 5. lama.thin - Pure UI Client (NEW)

**Location**: `/lama.thin/` (to be created)

**Purpose**: Lightweight client that connects to servers

**Architecture**:
```
lama.thin/
├── React UI
├── OnePlanClient (REST/QUIC)
│   └── Connects to:
│       ├── lama.electron (REST/WebSocket)
│       ├── refinio.one (stdio/QUIC/REST)
│       └── lama.worker (WebSocket)
└── NO ONE.core
```

**Use cases**:
- Web dashboard connecting to electron
- Mobile app connecting to home server
- Embedded UI in other apps

**Bundle size**: ~2MB (vs 15MB for lama.browser)

### 6. lama.cube - 3D Visualization

**Location**: `/lama.cube/`

**Purpose**: 3D visualization of LAMA data

**Can be**:
- **Thin** - Connect to lama.electron/refinio.one
- **Standalone** - Run own ONE.core (like lama.browser)

**Recommended**: Thin mode (just rendering, fetch data as needed)

## Plan Naming Convention

### ONE Platform Plans (Universal)

| Plan | Methods | Description |
|------|---------|-------------|
| `one.storage` | storeVersionedObject, getObjectByIdHash, storeBlob, etc. | Storage operations |
| `one.leute` | getContacts, createContact, createGroup, etc. | Identity and contacts |
| `one.channels` | createChannel, postToChannel, listChannels, etc. | Channel management |
| `one.crypto` | sign, verify, encrypt, decrypt, hash | Cryptographic operations |
| `one.instance` | getInstanceId, getOwner, getInfo | Instance management |

### LAMA Application Plans

| Plan | Methods | Description |
|------|---------|-------------|
| `lama.memory` | createSubject, getSubject, listSubjects, etc. | Subject storage |
| `lama.chatMemory` | enableMemories, extractSubjects, findRelatedMemories | Chat-memory integration |
| `lama.aiAssistant` | processMessage, generateResponse, etc. | AI assistant |
| `lama.subjects` | extractSubjects, analyzeTopics, etc. | Subject analysis |
| `lama.proposals` | getForTopic, shareProposal, etc. | Context-aware proposals |

### Custom Application Plans

| Plan | Description |
|------|-------------|
| `myapp.*` | Your custom application Plans |

## Transaction Pattern (ONE)

Every operation follows ONE's pattern:

```typescript
// 1. Create Plan transaction
const planTransaction = {
  plan: 'one.storage',
  method: 'storeVersionedObject',
  params: { $type$: 'Document', title: 'My Doc' }
};

// 2. Execute Plan
const story = await registry.execute(
  'one.storage',
  'storeVersionedObject',
  { $type$: 'Document', title: 'My Doc' }
);

// 3. Story object captures everything
{
  success: true,
  plan: { plan: 'one.storage', method: 'storeVersionedObject', params: {...} },
  data: { hash: '...', idHash: '...', versionHash: '...' },
  timestamp: 1234567890,
  executionTime: 42
}
```

## Transport Matrix

| Transport | Use Case | Client | Example |
|-----------|----------|--------|---------|
| **stdio (MCP)** | AI tools | Claude Code, Cursor | `one.leute.getContacts` as MCP tool |
| **QUIC** | P2P sync, Desktop apps | Desktop clients | `{ plan: 'one.storage', method: 'storeObject' }` |
| **REST** | Web apps, HTTP clients | Browser apps, curl | `POST /api/one.leute/getContacts` |
| **IPC** | Electron renderer ↔ main | Electron UI | `invoke('plan:execute', { plan: 'one.leute', ... })` |

## Deployment Scenarios

### Scenario 1: Claude Code + ONE

```bash
# Install refinio.one
npm install -g @refinio/one

# Configure MCP
# ~/.config/claude/mcp.json
{
  "mcpServers": {
    "one": { "command": "refinio-one" }
  }
}

# Use in Claude Code
# "Store this document in ONE"
# "Get my contacts from ONE"
```

### Scenario 2: LAMA Desktop (Electron)

```bash
cd lama.electron
npm start

# Runs:
# - PlanRegistry with one.* + lama.* Plans
# - IPC server for renderer
# - Optional REST/MCP servers
```

### Scenario 3: LAMA Browser (Standalone)

```bash
cd lama.browser
npm run build
npm run preview

# Runs:
# - Complete ONE.core in browser (IndexedDB)
# - Local PlanRegistry
# - No server needed
# - Works offline
```

### Scenario 4: LAMA Thin Client

```bash
cd lama.thin
npm run build

# Connects to:
# - lama.electron REST API (http://localhost:3000)
# - Or refinio.one server
# - No local ONE.core
```

### Scenario 5: Web App + refinio.one Backend

```bash
# Terminal 1: Start refinio.one server
refinio-one --transport=rest --port=3000

# Terminal 2: Your web app
npm run dev
# Connects to http://localhost:3000/api/*
```

## Key Decisions

### ✅ What We Built

1. **PlanRegistry** - Following ONE first principles (Plan → Execute → Story)
2. **ONE Plans** - Universal operations (one.storage, one.leute, etc.)
3. **Transport Adapters** - stdio/MCP, QUIC, REST, IPC
4. **Client Library** - OnePlanClient for remote access
5. **refinio.one** - Reference server
6. **Integration Guides** - For lama.electron, lama.browser, lama.thin

### ❌ What We Did NOT Change

1. **lama.browser remains self-contained** - KEEPS ONE.core (IndexedDB)
2. **lama.electron remains full-featured** - KEEPS ONE.core (File system)
3. **Deployment models** - Each app deploys as before
4. **Bundle sizes** - lama.browser/electron stay the same

### 🆕 What's New

1. **lama.thin** - Optional thin client (NEW)
2. **Consistent API** - All apps use same Plan pattern
3. **Story objects** - Transaction audit trail
4. **Type safety** - Typed Plan interfaces
5. **Multi-transport** - One API, many transports

## Benefits Summary

### For Users
- **Claude Code integration** - ONE operations as MCP tools
- **Consistent experience** - Same API across all LAMA apps
- **Offline capable** - lama.browser/electron work offline
- **Audit trail** - All transactions logged as Stories
- **Flexibility** - Choose thin client or self-contained

### For Developers
- **One API pattern** - Learn once, use everywhere
- **Type safety** - Full TypeScript support
- **Easy testing** - Mock Plans, not ONE.core
- **Component portability** - Same components work across platforms
- **Future-proof** - Add Plans without breaking existing code

### For the Platform
- **Standards compliance** - Follows ONE first principles
- **Extensibility** - Apps add custom Plans (myapp.*)
- **Interoperability** - Any client can talk to any server
- **Evolution** - Plans can evolve independently

## Next Steps

1. ✅ **refinio.api** - Complete and documented
2. ✅ **refinio.one** - Reference server ready
3. ✅ **Client library** - OnePlanClient ready
4. ⏳ **lama.electron** - Migrate to PlanRegistry
5. ⏳ **lama.browser** - Add PlanRegistry (keep ONE.core)
6. ⏳ **lama.thin** - Create new thin client
7. ⏳ **lama.cube** - Decide thin vs standalone

## Documentation

- [ONE First Principles](https://docs.refinio.one/one_first_principles/)
- [refinio.api Architecture](./packages/refinio.api/ARCHITECTURE-ONE-PRINCIPLES.md)
- [refinio.one README](./packages/refinio.one/README.md)
- [lama.browser Integration](./lama.browser/PLAN-REGISTRY-INTEGRATION.md)
- [lama.cube Migration](./lama.cube/MIGRATION-TO-PLAN-CLIENT.md)

## Conclusion

We've implemented ONE's Plan pattern as **PlanRegistry** - the universal API for the ONE platform. This provides:

1. **Consistency** - Same transaction pattern (Plan → Execute → Story) everywhere
2. **Flexibility** - Multiple deployment models (self-contained, client-server)
3. **Extensibility** - Apps add custom Plans alongside ONE Plans
4. **Compliance** - Follows ONE first principles

**Most importantly**: This is about **internal architecture**, not deployment models. lama.browser **remains fully self-contained** - we're just adopting the Plan pattern for consistency and audit capability.

**Identity is all you need** - and **Plans are how you express actions on that identity**.

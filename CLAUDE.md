# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

**LAMA** (Local AI Messaging Assistant) is a platform-agnostic peer-to-peer messaging system built on the ONE.core framework. The project is structured as a monorepo with multiple platform-agnostic core libraries and platform-specific implementations (Electron, Browser, Cube worker).

## Repository Structure

The repository follows a modular architecture with clear separation of concerns:

```
lama/
├── *.core/              # Platform-agnostic business logic libraries
│   ├── lama.core/       # Core handlers, AI services, LLM integration
│   ├── chat.core/       # Chat/messaging business logic (renamed from handlers → plans)
│   ├── connection.core/ # P2P connection management, pairing, QuicVC discovery
│   ├── code.core/       # Code-related functionality
│   ├── assembly.core/   # Assembly-related functionality
│   ├── memory.core/     # Memory operations
│   ├── trust.core/      # Trust and verification
│   └── mcp.core/        # Model Context Protocol integration
│
├── lama.*/              # Platform-specific implementations
│   ├── lama.electron/   # Electron (Node.js) main process
│   ├── lama.browser/    # Browser/web implementation
│   ├── lama.cube/       # Cube worker implementation
│   ├── lama.worker/     # Web worker implementation
│   ├── lama.ui/         # Shared platform-agnostic UI components
│   └── lama.code/       # Code-related platform implementation
│
├── connection.*/        # Connection transport implementations
│   ├── connection.quicvc/    # QuicVC protocol implementation
│   ├── connection.udp-node/  # UDP transport for Node.js
│   ├── connection.btle-node/ # Bluetooth Low Energy for Node.js
│   └── connection.discovery/ # Device discovery services
│
├── packages/            # Shared dependencies (@refinio/one.core, one.models)
├── test/                # Integration tests
├── specs/               # Feature specifications (using Specify framework)
└── reference/           # Reference implementations and examples
```

## Build & Test Commands

### Root Level
```bash
# Run integration tests
npm test

# Run tests in watch mode
npm run test:watch
```

### Platform-Agnostic Core Libraries (*.core/)

Each core library follows the same build pattern:

```bash
# Build TypeScript to JavaScript (in-place compilation)
npm run build

# Watch mode for development
npm run watch

# Clean compiled files (.js, .d.ts, .js.map)
npm run clean
```

**Important**: Core libraries compile TypeScript in-place (no `dist/` folder). Compiled `.js` files are git-ignored.

### lama.electron

```bash
# Run Electron app in development mode
npm run electron

# Build main process only
npm run build:main

# Build UI only
npm run build:ui

# Build everything (main + UI)
npm run build:all

# Watch main process TypeScript
npm run watch:main

# Create distribution packages
npm run dist              # Current platform
npm run dist:mac          # macOS
npm run dist:win          # Windows
npm run dist:linux        # Linux
npm run dist:all          # All platforms
```

### connection.core

```bash
# Build all formats (ESM, CJS, TypeScript declarations)
npm run build
npm run build:esm         # ES modules only
npm run build:cjs         # CommonJS only
npm run build:types       # TypeScript declarations only

# Testing
npm test                  # Run all tests
npm run test:watch        # Watch mode
npm run test:integration  # Integration tests only

# Code quality
npm run lint              # Check for errors
npm run lint:fix          # Auto-fix errors
npm run format            # Format with Prettier
npm run format:check      # Check formatting
```

## Architecture Principles

### 1. Platform-Agnostic Core Pattern

All `*.core/` libraries are **platform-agnostic** and follow dependency injection:

```typescript
// ✅ Correct: Core library with dependency injection
export class ChatPlan {
  constructor(
    private nodeOneCore: any,      // Platform provides ONE.core instance
    private stateManager?: any     // Optional platform services
  ) {}

  async sendMessage(params) {
    // Pure business logic using injected dependencies
  }
}

// ✅ Correct: Platform creates instances
import { ChatPlan } from '@chat/core/plans/ChatPlan.js';
const chatPlan = new ChatPlan(nodeOneCore, stateManager);
```

**Never** import platform-specific code (Electron, fs, IndexedDB, DOM) in core libraries.

### 2. Build-Time vs Runtime Dependencies

Core libraries import `@refinio/one.core` and `@refinio/one.models` at **build-time only**:

```json
// *.core/package.json
{
  "peerDependencies": {
    "@refinio/one.core": "*",
    "@refinio/one.models": "*"
  }
}
```

```json
// *.core/tsconfig.json
{
  "paths": {
    "@refinio/*": ["./packages/*"]  // Build-time resolution
  }
}
```

At **runtime**, consuming projects (lama.electron, lama.browser) provide their own ONE.core instances - ensuring a single shared instance across the entire application.

### 3. Terminology: "Plans" not "Handlers"

**Important**: Business logic classes use "plan" terminology throughout:
- Class names: `ChatPlan`, `ContactsPlan`, `ExportPlan`
- File names: `ChatPlan.ts`, `ContactsPlan.ts`
- Variables: `chatPlan`, `contactsPlan`
- Directory: `plans/` (not `handlers/`)

This applies to `chat.core` and similar libraries. `lama.core` still uses "Handler" terminology.

### 4. No Fallbacks - Fail Fast

**Critical principle**: Never use fallbacks, delays, or mitigation:
- If an operation fails, throw immediately
- Fix the root cause, don't work around it
- No retry loops without understanding the problem
- No artificial delays (use proper async patterns)

### 5. ONE.core Helpers First

Always use existing ONE.core/ONE.models functionality:
- Don't reimplement what `one.helpers` provides
- Use branded types: `SHA256Hash<T>`, `SHA256IdHash<T>`
- Leverage versioned object storage, channels, recipes
- Follow ONE.core patterns for access control

## Key Technologies

### ONE.core Framework

**Everything is a Hash**: ONE uses content-addressed storage where all objects are identified by SHA-256 hashes.

**Object Categories**:
- **Unversioned**: Immutable objects with no version tracking (Keys, VersionNode*)
- **Versioned**: Objects with ID properties that support versioning (Person, Group, Recipe, etc.)
- **Virtual**: Binary/text data (BLOB, CLOB)

**Hash Types**:
- `SHA256Hash<T>`: Hash of complete object (specific version)
- `SHA256IdHash<T>`: Hash of only ID properties (all versions)

**Storage Patterns**:
```typescript
// Versioned objects (creates version nodes)
const result = await storeVersionedObject(subject);
// Returns: { hash, idHash, versionHash }

// Unversioned objects
const hash = await storeUnversionedObject(keys);

// BLOB storage
const result = await storeArrayBufferAsBlob(arrayBuffer);
const data = await readBlobAsArrayBuffer(blobHash);
```

**Recipe System**: Defines schemas for ONE object types. Arrays must include `rules: []` even if empty:

```typescript
// ✅ Correct
{
  itemprop: 'devices',
  itemtype: {
    type: 'array',
    item: {
      type: 'object',
      rules: []  // Required!
    }
  }
}
```

### LLM Integration

**LLM Manager** (`lama.core/services/llm-manager.ts`):
- Multi-provider orchestration (Ollama, LM Studio, Claude)
- Streaming support with progress events
- Pre-warming for reduced cold start (<1s vs 12s)
- Combined response + analysis in single call

**AI Assistant** (`lama.core/handlers/AIAssistantHandler.ts`):
- Component-based architecture (refactored from 1605-line monolith)
- Components: AIContactManager, AITopicManager, AITaskManager, AIPromptBuilder, AIMessageProcessor
- Platform abstraction via `LLMPlatform` interface
- Two-phase initialization to resolve circular dependencies

### P2P Connection Architecture

**IoM vs IoP Pairing**:
- **IoM** (Internet of Me): Device pairing - connects your own devices
- **IoP** (Internet of People): Partner pairing - connects with other people

**Channel Architecture**:
- **P2P** (2 participants): Single shared channel, no Group objects
- **Group** (3+ participants): One channel per participant, group-based access

**Transport Layers**:
- **WebSocket**: Current transport via CommServer (relay)
- **QUIC**: Future direct P2P transport (placeholder until node:quic stable)
- **QuicVC**: Replaces TLS with Verifiable Credentials for authentication

**CHUM Protocol**: Application-level sync protocol, transport-agnostic

## Version Synchronization

All projects use synchronized versions:
```
@refinio/one.core:   0.6.1-beta-3
@refinio/one.models: 14.1.0-beta-5
```

When updating ONE.core/ONE.models:
1. Update `packages/one.core` and `packages/one.models` first
2. Update all `*.core/packages/` directories
3. Update all platform implementations (lama.electron, etc.)
4. Test in lama.electron first (canary)

## Testing

### Integration Tests

Located in `test/integration/`, organized by feature specs:

```bash
# Run all integration tests
npm test

# Run specific test
node test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js

# Watch mode
npm run test:watch
```

**Test Pattern**: Multi-peer scenarios using isolated ONE.core instances:
- Spawn CommServer for relay
- Create isolated temporary directories per peer
- Establish P2P connections
- Verify data sync across all peers
- Clean up temporary storage

### Unit Tests

Core libraries should have unit tests with mocked dependencies (future work).

## Common Patterns

### Creating Versioned Objects

```typescript
// 1. Define interface
interface Subject {
  $type$: 'Subject';
  id: string;  // ID property
  topic: SHA256IdHash<Topic>;
  keywords: SHA256IdHash<Keyword>[];
}

// 2. Extend type system
declare module '@OneObjectInterfaces' {
  export interface OneVersionedObjectInterfaces {
    Subject: Subject;
  }
}

// 3. Create recipe with isId: true
const SubjectRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'Subject',
  rule: [
    { itemprop: 'id', isId: true },
    {
      itemprop: 'topic',
      itemtype: {
        type: 'referenceToId',
        allowedTypes: new Set(['Topic'])
      }
    },
    {
      itemprop: 'keywords',
      itemtype: {
        type: 'bag',
        item: {
          type: 'referenceToId',
          allowedTypes: new Set(['Keyword'])
        }
      }
    }
  ]
};

// 4. Register recipe
await registerRecipes([SubjectRecipe]);

// 5. Store and sync
const result = await storeVersionedObject(subject);
await channelManager.postToChannel(topicId, subject);
```

### IPC Pattern (Electron)

```typescript
// lama.electron/main/ipc/handlers/some-handler.ts
import { SomePlan } from '@lama/core/plans/SomePlan.js';

const plan = new SomePlan(nodeOneCore, dependencies);

export default {
  async someMethod(event, params) {
    try {
      return await plan.someMethod(params);
    } catch (error) {
      throw error;  // Fail fast
    }
  }
};
```

## Important Notes

### Type Imports

Use `type` imports for ONE.core types (erased at runtime):

```typescript
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
```

### Caching Strategy

**ContactService** (chat.core): 5-second TTL cache for contact lists
**LLM**: 100-entry LRU cache for keyword extraction

Invalidate caches explicitly when data changes.

### Performance Optimizations

- Pre-warm LLM connections on startup
- Batch message processing with parallelization
- Use `setImmediate()` for non-blocking background work
- Cache frequently accessed data with appropriate TTL

### Common Pitfalls

1. **Using `postToChannel()` without `storeVersionedObject()`**: Always store before posting
2. **Missing `rules: []` in recipe arrays**: Crashes parser
3. **Hash type confusion**: Don't mix `SHA256Hash` and `SHA256IdHash`
4. **Platform code in core libraries**: Keep core libraries platform-agnostic
5. **Creating channels without proper access control**: Grant access to both channel AND topic

## Feature Specifications

The `specs/` directory contains feature specifications using the Specify framework:

- `specs/003-group-chat-attestation-test/` - Group chat with attestation
- `specs/004-quicvc-discovery/` - QuicVC device discovery
- `specs/018-we-must-create/` - Structured LLM communication (in development)
- `specs/019-above-the-chat/` - Context-aware knowledge sharing (planned)
- `specs/021-ai-assistant-core-refactor/` - AI assistant refactoring (complete)

Each spec includes:
- `spec.md` - Feature specification
- `plan.md` - Implementation plan
- `data-model.md` - Data structures
- `quickstart.md` - Quick start guide
- `contracts/` - API contracts

## Proposed Refactoring

**Status**: Under review (Spec 008)

A major architectural refactoring is proposed to unify the system around a "plan-based" architecture:

- **`specs/008-unified-plan-system/spec.md`** - Feature specification
- **`specs/008-unified-plan-system/ARCHITECTURE-UNIFIED-PLAN-SYSTEM.md`** - Complete architectural vision
- **`specs/008-unified-plan-system/TRANSPORT-ADAPTER-REFACTORING.md`** - Detailed refactoring design
- **`specs/008-unified-plan-system/TRANSPORT-ADAPTER-SUMMARY.md`** - Executive summary

Key insights:
1. **Plans are the surface** - All functionality as platform-agnostic plans
2. **refinio.api becomes plan registry** - Central orchestration point
3. **Transports are plans** - HTTP, IPC, stdio, WebWorker as transport plans
4. **Plans are hierarchical** - Coordination plans orchestrate atomic plans
5. **stdio as transport** - CLI via Unix-style stdin/stdout pipeline

This would enable:
- Same UI (`lama.ui`) across Electron, browser, thin clients
- Same business logic across all platforms
- refinio.cli as full GUI replacement
- Extreme code reuse and testability

## Related Documentation

- `ARCHITECTURE.md` - Current architecture overview
- Individual `*.core/CLAUDE.md` files for library-specific details
- `lama.electron/CLAUDE.md` - Electron-specific architecture
- Feature specs in `specs/*/` - Individual feature documentation

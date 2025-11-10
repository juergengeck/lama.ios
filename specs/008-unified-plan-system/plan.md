# Implementation Plan: Unified Plan System Architecture

**Branch**: `008-unified-plan-system` | **Date**: 2025-11-07 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/008-unified-plan-system/spec.md`

## Summary

Refactor the LAMA ecosystem to use a plan-based architecture where all functionality is implemented as platform-agnostic plans. The refinio.api package becomes the central plan registry, and transports (IPC, HTTP, stdio, WebWorker, React Native bridge) are implemented as plans that route to business logic. This enables the same UI (lama.ui) to work across all platforms (Electron, browser, Expo mobile, CLI, HTTP API) with only transport adapter changes at initialization.

**Key Insight**: Transports are just more plans - they handle protocol-specific request/response patterns and route to business logic plans via `api.invoke()`.

**Technical Approach**: Create a three-tier plan hierarchy:
1. **Transport Plans** - Protocol handlers (HTTP, IPC, stdio, WebWorker, React Native bridge)
2. **Coordination Plans** - Workflow orchestration (combine multiple atomic plans)
3. **Atomic Plans** - Single-purpose business logic (existing *.core packages)

## Technical Context

**Language/Version**: TypeScript 5.x (existing codebase standard)
**Primary Dependencies**:
- @refinio/one.core (0.6.1-beta-3) - Content-addressed storage, versioning, recipes
- @refinio/one.models (14.1.0-beta-5) - Data models and types
- React 18.x - UI components (lama.ui)
- Electron (lama.cube) - Desktop platform
- Express or similar - HTTP transport
- React Native/Expo - Mobile platform

**Storage**: ONE.core content-addressed storage (SHA-256 hashes, versioned objects, channels)
**Testing**:
- Unit tests: Jest/Vitest for plan isolation testing
- Integration tests: Multi-peer scenarios in test/integration/
- Contract tests: OpenAPI validation for transport plans

**Target Platforms**:
- Electron desktop (Node.js + Chromium)
- Browser (WebWorker + IndexedDB ONE.core)
- Expo mobile (React Native + native modules)
- CLI (Node.js stdio)
- HTTP API server (Node.js)

**Project Type**: Monorepo with multiple platform-specific implementations sharing core libraries

**Performance Goals**:
- Plan invocation latency: <10ms for local (IPC, stdio), <100ms for HTTP
- Transport overhead: <5% vs direct function calls
- UI responsiveness: 60fps maintained during plan execution
- Streaming support: AsyncIterator for AI generation, large data transfers

**Constraints**:
- Zero breaking changes to existing *.core business logic plans during migration
- All existing lama.cube functionality must work through new transport layer
- Transport adapters must be stateless or manage connection lifecycle cleanly
- Plan registry must support hot-reload for development workflow

**Scale/Scope**:
- ~30 existing atomic plans across chat.core, lama.core, connection.core
- 5-10 coordination plans to be created
- 6 transport implementations (IPC, HTTP, stdio, WebWorker, React Native bridge, QuicVC)
- 4 platform deployments (lama.cube, lama.browser, lama.mobile, HTTP server)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Based on CLAUDE.md engineering principles:

### ✅ No Fallbacks - Fail Fast
- **Status**: PASS
- **Rationale**: Plans throw errors immediately for failures. Transport plans catch and format errors according to protocol conventions. No retry loops or silent fallbacks.

### ✅ Platform-Agnostic Core
- **Status**: PASS
- **Rationale**: All *.core plans remain platform-agnostic with dependency injection. No Electron, browser, or mobile-specific code in business logic.

### ✅ ONE.core Helpers First
- **Status**: PASS
- **Rationale**: Plans use existing ONE.core storage, versioning, channels, recipes. No reimplementation of framework capabilities.

### ✅ Use What You Have First
- **Status**: PASS
- **Rationale**: Existing *.core plans become atomic plans without modification. Existing lama.ui components reused across platforms. No new UI implementations.

### ⚠️ New Package Creation
- **Status**: NEEDS JUSTIFICATION
- **Violation**: Creating `packages/refinio.api/` as new package
- **Justification**:
  - Central plan registry must be shared across all platforms
  - Cannot live in platform-specific packages (lama.cube, lama.browser, etc.)
  - Must be independently testable and versionable
  - Reduces duplication vs embedding registry in each platform
- **Alternative Rejected**: Duplicating registry in each platform would violate DRY principle and create version skew

### ✅ TypeScript Branded Types
- **Status**: PASS
- **Rationale**: Plan request/response interfaces use SHA256Hash<T> and SHA256IdHash<T> branded types from ONE.core

### Post-Phase 1 Re-evaluation
_This section will be updated after design artifacts are generated to confirm no new violations introduced._

## Project Structure

### Documentation (this feature)

```
specs/008-unified-plan-system/
├── spec.md                           # Feature specification (complete)
├── plan.md                           # This file
├── research.md                       # Phase 0 output - technology decisions
├── data-model.md                     # Phase 1 output - entity definitions
├── quickstart.md                     # Phase 1 output - getting started guide
├── contracts/                        # Phase 1 output - API contracts
│   ├── plan-registry.yaml           # PlanRegistry interface (OpenAPI)
│   ├── transport-adapter.yaml       # TransportAdapter interface
│   ├── http-transport.yaml          # HTTP transport endpoints
│   ├── ipc-transport.yaml           # IPC transport operations
│   └── operation-types.ts           # TypeScript operation definitions
├── checklists/
│   └── requirements.md              # Specification validation (complete)
├── ARCHITECTURE-UNIFIED-PLAN-SYSTEM.md  # Architecture overview (complete)
├── TRANSPORT-ADAPTER-REFACTORING.md      # Detailed refactoring design (complete)
└── TRANSPORT-ADAPTER-SUMMARY.md          # Executive summary (complete)
```

### Source Code (repository root)

This is a cross-cutting architectural refactoring affecting multiple packages:

```
lama/
├── packages/
│   ├── refinio.api/                 # NEW: Plan registry package
│   │   ├── src/
│   │   │   ├── PlanRegistry.ts      # Core registry with api.invoke()
│   │   │   ├── types/               # Shared operation types
│   │   │   ├── transports/          # Transport plan implementations
│   │   │   │   ├── HTTPTransportPlan.ts
│   │   │   │   ├── IPCTransportPlan.ts
│   │   │   │   ├── StdioTransportPlan.ts
│   │   │   │   ├── WebWorkerTransportPlan.ts
│   │   │   │   ├── ReactNativeBridgeTransportPlan.ts
│   │   │   │   └── QuicVCTransportPlan.ts
│   │   │   └── coordination/        # Coordination plans
│   │   │       ├── ConversationPlan.ts
│   │   │       ├── OnboardingPlan.ts
│   │   │       └── SyncPlan.ts
│   │   ├── tests/
│   │   │   ├── unit/
│   │   │   │   ├── PlanRegistry.test.ts
│   │   │   │   └── coordination/
│   │   │   └── integration/
│   │   │       └── transport-plans.test.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── one.core/                    # Existing - no changes
│   └── one.models/                  # Existing - no changes
│
├── lama.ui/                         # MODIFIED: Add transport adapters
│   ├── src/
│   │   ├── transport/               # NEW: Transport adapters (renderer-side)
│   │   │   ├── TransportAdapter.ts  # Interface
│   │   │   ├── IPCTransportAdapter.ts
│   │   │   ├── WebWorkerTransportAdapter.ts
│   │   │   ├── ReactNativeBridgeTransportAdapter.ts
│   │   │   └── HTTPTransportAdapter.ts
│   │   ├── hooks/
│   │   │   └── useLamaClient.tsx    # NEW: React hook for plan operations
│   │   ├── components/              # Existing - minimal changes
│   │   └── App.tsx                  # Modified - inject transport adapter
│   └── package.json
│
├── lama.electron/ (or lama.cube)    # MODIFIED: Use refinio.api
│   ├── main/
│   │   ├── index.ts                 # Initialize plan registry + IPC transport
│   │   └── ipc/
│   │       └── handlers/            # DEPRECATED - replaced by plan registry
│   └── renderer/
│       └── src/
│           └── main.tsx             # Use IPCTransportAdapter
│
├── lama.browser/                    # MODIFIED: Add WebWorker with plan registry
│   ├── browser-ui/
│   │   └── src/
│   │       └── main.tsx             # Use WebWorkerTransportAdapter
│   └── worker/
│       └── worker.ts                # NEW: Initialize plan registry in worker
│
├── lama.mobile/                     # NEW: Expo mobile app
│   ├── src/
│   │   ├── App.tsx                  # Use ReactNativeBridgeTransportAdapter
│   │   └── native/
│   │       └── LamaAPIModule.ts    # Native module for bridge
│   ├── ios/
│   │   └── LamaAPI/                # iOS native module
│   └── android/
│       └── app/src/main/java/      # Android native module
│
├── *.core/                          # Existing atomic plans - NO CHANGES
│   ├── chat.core/
│   │   └── plans/
│   │       ├── ChatPlan.ts          # Existing - becomes atomic plan
│   │       ├── ContactsPlan.ts
│   │       └── ExportPlan.ts
│   ├── lama.core/
│   │   └── handlers/                # Existing - becomes atomic plans
│   ├── connection.core/
│   │   └── plans/
│   └── [other *.core packages]/
│
└── test/
    └── integration/
        └── 008-unified-plan-system/ # NEW: Integration tests for plan system
            ├── test-plan-registry.js
            ├── test-transport-plans.js
            ├── test-coordination-plans.js
            └── test-cross-platform.js
```

**Structure Decision**:

This refactoring creates a new `packages/refinio.api/` package as the central plan registry, shared across all platforms. Transport adapters live in `lama.ui/src/transport/` for renderer-side use. Each platform (Electron, browser, mobile) initializes the plan registry with appropriate transport plans. Existing `*.core` packages remain unchanged - they become atomic plans consumed by the registry.

The structure preserves platform modularity while centralizing plan orchestration. Transport plan implementations live in refinio.api alongside the registry, enabling server-only deployments (HTTP API without Electron/browser dependencies).

## Complexity Tracking

*Fill ONLY if Constitution Check has violations that must be justified*

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Creating `packages/refinio.api/` package | Central plan registry must be shared across Electron, browser, mobile, CLI, and HTTP server platforms. Must be independently testable and versionable. | Embedding registry in each platform would duplicate code across 5+ codebases, create version skew, and prevent server-only deployments (HTTP API without Electron) |

## Phase 0: Research & Technology Decisions

**Status**: Pending (to be completed in research.md)

### Research Questions

1. **Plan Registration Pattern**
   - How should plans register operations? Decorator-based (@operation) vs explicit registry calls?
   - Should operation names be enforced as `domain:method` pattern?
   - How to handle operation name collisions across plans?

2. **Type Safety Across Transports**
   - How to share TypeScript types between renderer (lama.ui) and backend (refinio.api)?
   - Should types be generated from OpenAPI contracts or vice versa?
   - How to handle type validation at runtime for untrusted transports (HTTP)?

3. **Error Handling Strategy**
   - Should plans use exceptions or Result<T, E> pattern?
   - How to serialize errors across transport boundaries (stack traces, error codes)?
   - How to handle partial failures in coordination plans?

4. **Streaming Support**
   - What pattern for streaming responses (AI generation, large data transfers)?
   - AsyncIterator vs EventEmitter vs Observable?
   - How do different transports adapt streaming (SSE for HTTP, postMessage for WebWorker)?

5. **State Management**
   - Where does UI state live (Redux, Zustand, React Context)?
   - How do transport adapters handle connection state (reconnection, offline queuing)?
   - Should plan registry support stateful plans or enforce statelessness?

6. **Authentication & Authorization**
   - Where do auth checks happen (transport plans vs business logic plans)?
   - How to pass authentication context through plan invocations?
   - Should HTTP transport support multiple auth strategies (JWT, session, API key)?

7. **Development Experience**
   - How to hot-reload plans during development?
   - How to introspect available operations (for debugging, CLI help)?
   - Should plan registry support operation versioning?

8. **Testing Strategy**
   - Best pattern for mocking ONE.core in plan unit tests?
   - How to write portable integration tests that run against any transport?
   - Contract testing strategy for transport plan conformance?

9. **React Native Bridge Implementation**
   - Turbo Modules vs legacy native modules for Expo?
   - How to handle async operations across the bridge?
   - Should bridge support streaming or only request/response?

10. **Performance Optimization**
    - Should frequently-called operations bypass registry for direct invocation?
    - Caching strategy for plan instances (singleton vs per-request)?
    - How to profile plan execution across transports?

**Output**: research.md with decisions and rationale for each question

## Phase 1: Design & Contracts

**Status**: Pending (to be completed after Phase 0)

### Deliverables

1. **data-model.md**: Entity definitions
   - Plan interface contract
   - PlanRegistry data structure
   - TransportAdapter interface
   - TransportPlan base class
   - CoordinationPlan base class
   - Operation type definitions
   - Error response formats

2. **contracts/**: API specifications
   - plan-registry.yaml: PlanRegistry interface (OpenAPI)
   - transport-adapter.yaml: TransportAdapter TypeScript interface
   - http-transport.yaml: HTTP transport REST endpoints
   - ipc-transport.yaml: IPC transport operation mapping
   - operation-types.ts: Shared TypeScript operation definitions

3. **quickstart.md**: Developer guide
   - Setting up refinio.api package
   - Creating a new atomic plan
   - Registering plans in platform initialization
   - Writing unit tests for plans
   - Running integration tests across transports
   - Adding a new transport adapter

### Agent Context Update

After generating design artifacts:
```bash
.specify/scripts/bash/update-agent-context.sh claude
```

This will update `.specify/memory/claude.md` with:
- refinio.api package structure
- Plan registration patterns
- Transport adapter interfaces
- Coordination plan patterns

## Phase 2: Task Generation

**Status**: Not started (use `/speckit.tasks` command)

Task generation will be handled by a separate command (`/speckit.tasks`) that:
1. Reads this plan.md and all Phase 1 artifacts
2. Generates dependency-ordered tasks in tasks.md
3. Breaks down 7-phase migration into specific implementation steps

**Do NOT generate tasks.md in this command.**

## Migration Phases Overview

### Phase 1: Foundation (Weeks 1-2)
- Create packages/refinio.api with PlanRegistry
- Create lama.ui/src/transport/ adapters
- Implement IPCTransportPlan
- Migrate lama.cube to use registry (proof of concept)

### Phase 2: Refactor Electron (Weeks 3-4)
- Replace all lama.electron IPC handlers with plan registry
- Update lama.ui components to use IPCTransportAdapter
- Comprehensive testing to ensure feature parity

### Phase 3: CLI & stdio (Week 5)
- Implement StdioTransportPlan
- Update refinio.cli to use stdio transport
- Add authentication and capability management

### Phase 4: Browser (Weeks 6-7)
- Implement WebWorkerTransportPlan
- Create lama.browser worker with plan registry
- Adapt lama.ui for browser deployment

### Phase 5: Expo Mobile (Weeks 8-9)
- Implement ReactNativeBridgeTransportPlan
- Create lama.mobile Expo app with native modules
- Adapt lama.ui for React Native

### Phase 6: HTTP API (Week 10)
- Implement HTTPTransportPlan
- Create standalone HTTP server
- Demo thin client with lama.ui + HTTPTransportAdapter

### Phase 7: Coordination Plans (Weeks 11-12)
- Identify common workflows
- Create coordination plans (ConversationPlan, OnboardingPlan, SyncPlan)
- Refactor UI to use coordination plans
- Reduce complexity in React components

## Success Metrics

Implementation will be considered successful when:

1. ✅ **All lama.cube functionality works through plan registry** - No feature regressions
2. ✅ **lama.browser deployed with same UI as lama.cube** - Proof of cross-platform reuse
3. ✅ **New ExportPlan works identically on Electron, browser, and CLI** - Proof of plan portability
4. ✅ **Unit test coverage >80% for plan registry and transports** - Quality gate
5. ✅ **Integration tests pass against all transports** - Cross-transport validation
6. ✅ **Developer can add new plan in <30 minutes** - DX improvement
7. ✅ **Platform deployment time <1 hour for new transport** - Extensibility proof
8. ✅ **Zero breaking changes to existing *.core plans** - Migration safety

## Risks & Mitigation

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Breaking existing lama.cube functionality during migration | High | Maintain feature flags, parallel IPC handlers during transition, comprehensive regression testing |
| Performance overhead from plan registry indirection | Medium | Profile early, optimize hot paths, consider direct invocation bypass for critical operations |
| Type safety gaps across transport boundaries | Medium | Runtime validation at transport layer, generate types from OpenAPI contracts |
| React Native bridge complexity for mobile | Medium | Start with Turbo Modules (modern), fallback to legacy if needed, thorough native testing |
| Coordination plan complexity grows unbounded | Medium | Keep coordination plans focused, compose smaller coordination plans, avoid deep nesting |
| Streaming support varies across transports | Low | Document streaming capabilities per transport, graceful degradation for unsupported transports |

## Next Steps

1. ✅ Complete this plan.md (DONE)
2. ⏭️ Generate research.md (Phase 0) - Run research agents for technology decisions
3. ⏭️ Generate data-model.md (Phase 1) - Extract entities and relationships
4. ⏭️ Generate contracts/ (Phase 1) - Create OpenAPI and TypeScript contracts
5. ⏭️ Generate quickstart.md (Phase 1) - Write developer onboarding guide
6. ⏭️ Update agent context - Run update-agent-context.sh
7. ⏭️ Re-evaluate Constitution Check post-design
8. ⏭️ Run `/speckit.tasks` to generate implementation tasks

---

**Plan Status**: ✅ Complete - Ready for Phase 0 Research

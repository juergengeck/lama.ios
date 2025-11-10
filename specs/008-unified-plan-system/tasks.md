# Tasks: Unified Plan System Architecture

**Input**: Design documents from `/specs/008-unified-plan-system/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [ ] T001 Create packages/refinio.api/ directory structure with src/, tests/, package.json, tsconfig.json
- [ ] T002 [P] Initialize packages/refinio.api/package.json with dependencies (zod, typescript, @refinio/one.core, @refinio/one.models)
- [ ] T003 [P] Configure packages/refinio.api/tsconfig.json with paths to packages/one.core and packages/one.models
- [ ] T004 [P] Create lama.ui/src/transport/ directory for transport adapters
- [ ] T005 [P] Update lama.ui/package.json to include @refinio/api dependency

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T006 Create packages/refinio.api/src/errors.ts with PlanError, ValidationError, and error hierarchy
- [ ] T007 [P] Create packages/refinio.api/src/types/context.ts with AuthContext and PlanContext interfaces
- [ ] T008 [P] Create packages/refinio.api/src/types/metadata.ts with PlanMetadata and OperationMetadata interfaces
- [ ] T009 [P] Create packages/refinio.api/src/types/responses.ts with ErrorResponse, SuccessResponse, and OperationResponse types
- [ ] T010 Create packages/refinio.api/src/PlanRegistry.ts with register(), invoke(), list(), and getMetrics() methods
- [ ] T011 Create packages/refinio.api/src/TransportPlan.ts abstract base class with start(), stop(), extractAuthContext(), and formatError() methods
- [ ] T012 Create packages/refinio.api/src/CoordinationPlan.ts abstract base class with api and oneCore constructor parameters
- [ ] T013 Create packages/refinio.api/src/index.ts to export all public interfaces (PlanRegistry, TransportPlan, CoordinationPlan, errors, types)
- [ ] T014 [P] Create lama.ui/src/transport/TransportAdapter.ts interface with invoke() and optional subscribe() methods
- [ ] T015 Build packages/refinio.api with npm run build to verify TypeScript compilation

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Developer Implements New Feature Using Plans (Priority: P1) 🎯 MVP

**Goal**: Developer can create ExportPlan that works identically through IPC, proving write-once-deploy-everywhere

**Independent Test**: Create ExportPlan, register in refinio.api, invoke via IPC from Electron renderer - same plan works without modification

### Implementation for User Story 1

- [ ] T016 [P] [US1] Create packages/refinio.api/src/transports/IPCTransportPlan.ts implementing TransportPlan for Electron ipcMain
- [ ] T017 [P] [US1] Create lama.ui/src/transport/IPCTransportAdapter.ts implementing TransportAdapter for Electron ipcRenderer
- [ ] T018 [P] [US1] Create chat.core/plans/ExportPlan.ts with exportHistory() method supporting json/markdown/html formats
- [ ] T019 [P] [US1] Create packages/refinio.api/src/types/operations/chat.ts with ExportHistoryRequest/Response schemas using Zod
- [ ] T020 [US1] Update lama.electron/main/index.ts to initialize PlanRegistry and register IPCTransportPlan
- [ ] T021 [US1] Register ExportPlan in lama.electron/main/index.ts with domain 'chat', method 'exportHistory'
- [ ] T022 [US1] Create lama.ui/src/hooks/useLamaClient.tsx React hook providing typed client.chat.exportHistory() method
- [ ] T023 [US1] Update lama.electron/renderer/src/main.tsx to wrap App in TransportProvider with IPCTransportAdapter
- [ ] T024 [US1] Create lama.ui/src/components/ChatExport.tsx component using useLamaClient() to export chat history
- [ ] T025 [US1] Test ExportPlan through Electron IPC - create test topic, export as JSON/markdown/html, verify output

**Checkpoint**: At this point, ExportPlan should work through IPC transport - User Story 1 complete and testable independently

---

## Phase 4: User Story 3 - DevOps Engineer Deploys HTTP API Server (Priority: P2)

**Goal**: Deploy LAMA as standalone HTTP API server without Electron, proving transport abstraction enables server-only deployment

**Independent Test**: Start Node.js process with HTTPTransportPlan, make POST request to /api/chat:exportHistory, verify JSON response

### Implementation for User Story 3

- [ ] T026 [P] [US3] Create packages/refinio.api/src/transports/HTTPTransportPlan.ts implementing TransportPlan with Express server
- [ ] T027 [P] [US3] Create lama.ui/src/transport/HTTPTransportAdapter.ts implementing TransportAdapter using fetch API
- [ ] T028 [P] [US3] Add packages/refinio.api/package.json dependency on express and @types/express
- [ ] T029 [US3] Implement HTTPTransportPlan.start() to create Express app with POST /api/:operation route
- [ ] T030 [US3] Implement HTTPTransportPlan.extractAuthContext() to validate Bearer token from Authorization header
- [ ] T031 [US3] Add GET /api/operations introspection endpoint to HTTPTransportPlan listing all registered operations
- [ ] T032 [US3] Create standalone HTTP server script in packages/refinio.api/bin/http-server.js initializing registry and HTTPTransportPlan
- [ ] T033 [US3] Test HTTP server standalone - start server, POST to /api/chat:exportHistory with JSON body, verify response
- [ ] T034 [US3] Create thin client demo in lama.browser/http-client/ using HTTPTransportAdapter to call ExportPlan
- [ ] T035 [US3] Test thin client - connect to HTTP server, export chat history, verify same ExportPlan works without modification

**Checkpoint**: HTTP API server runs independently, same plans work through HTTP as IPC - User Story 3 complete

---

## Phase 5: User Story 2 - Platform Maintainer Adds Expo/React Native Support (Priority: P2)

**Goal**: Add Expo mobile support by implementing React Native bridge transport, proving new platforms require only transport implementation

**Independent Test**: Implement ReactNativeBridgeTransportPlan, register in Expo app, verify all existing operations available through bridge

### Implementation for User Story 2

- [ ] T036 [P] [US2] Create packages/refinio.api/src/transports/ReactNativeBridgeTransportPlan.ts implementing TransportPlan
- [ ] T037 [P] [US2] Create lama.ui/src/transport/ReactNativeBridgeTransportAdapter.ts implementing TransportAdapter with NativeModules
- [ ] T038 [P] [US2] Create lama.mobile/ Expo project with expo init and React Native dependencies
- [ ] T039 [US2] Create lama.mobile/ios/LamaAPI/LamaAPIModule.mm iOS native module with invoke() and invokeStream() methods
- [ ] T040 [US2] Create lama.mobile/android/app/src/main/java/com/lama/mobile/LamaAPIModule.kt Android native module
- [ ] T041 [US2] Implement ReactNativeBridgeTransportPlan with JSON serialization for request/response
- [ ] T042 [US2] Implement AsyncIterator adapter in ReactNativeBridgeTransportAdapter for streaming support
- [ ] T043 [US2] Initialize PlanRegistry in lama.mobile/src/backend.ts and register existing plans (ExportPlan, etc.)
- [ ] T044 [US2] Update lama.mobile/src/App.tsx to use TransportProvider with ReactNativeBridgeTransportAdapter
- [ ] T045 [US2] Test Expo app - run on iOS simulator, export chat history, verify same ExportPlan works without modification
- [ ] T046 [US2] Test Expo app - run on Android emulator, verify operations work identically across platforms

**Checkpoint**: Expo mobile app runs with React Native bridge, all existing plans work - User Story 2 complete

---

## Phase 6: User Story 4 - Automation Engineer Scripts Workflows via CLI (Priority: P3)

**Goal**: Enable CLI scripting via stdio transport, proving plans are truly platform-agnostic and support automation

**Independent Test**: Pipe JSON operation to stdin, capture stdout response, verify workflow completion without GUI

### Implementation for User Story 4

- [ ] T047 [P] [US4] Create packages/refinio.api/src/transports/StdioTransportPlan.ts implementing TransportPlan with stdin/stdout JSON
- [ ] T048 [P] [US4] Create lama.ui/src/transport/StdioTransportAdapter.ts implementing TransportAdapter (for testing/scripting)
- [ ] T049 [US4] Implement StdioTransportPlan.start() to read line-delimited JSON from stdin
- [ ] T050 [US4] Implement StdioTransportPlan to write JSON responses to stdout with newline delimiter
- [ ] T051 [US4] Add authentication support via environment variables (LAMA_USER_ID, LAMA_SESSION_TOKEN)
- [ ] T052 [US4] Create CLI script in packages/refinio.api/bin/refinio-api.js with --stdio flag
- [ ] T053 [US4] Add list-operations CLI command piping to registry.list() through stdio transport
- [ ] T054 [US4] Add describe <operation> CLI command for introspection
- [ ] T055 [US4] Test CLI in interactive mode - echo JSON operation, verify stdout response
- [ ] T056 [US4] Test CLI in pipeline mode - create bash script with multiple operations, verify sequential execution

**Checkpoint**: CLI works via stdio transport, same plans accessible without GUI - User Story 4 complete

---

## Phase 7: User Story 5 - Developer Creates Coordination Plan (Priority: P3)

**Goal**: Implement ConversationPlan coordinating ChatPlan + TopicAnalysisPlan + AIPlan, proving hierarchical composition

**Independent Test**: Create ConversationPlan calling api.invoke() for atomic plans, verify coordination logic testable independently

### Implementation for User Story 5

- [ ] T057 [P] [US5] Create packages/refinio.api/src/coordination/ConversationPlan.ts extending CoordinationPlan
- [ ] T058 [P] [US5] Create packages/refinio.api/src/types/operations/conversation.ts with ConversationRequest/Response schemas
- [ ] T059 [US5] Implement ConversationPlan.sendWithAnalysis() orchestrating chat:sendMessage, topicAnalysis:analyze, ai:generateResponse
- [ ] T060 [US5] Add error handling and rollback logic in ConversationPlan for atomic plan failures
- [ ] T061 [US5] Register ConversationPlan in lama.electron/main/index.ts with domain 'conversation'
- [ ] T062 [US5] Update lama.ui/src/hooks/useLamaClient.tsx to add client.conversation.sendWithAnalysis() method
- [ ] T063 [US5] Create lama.ui/src/components/ConversationComposer.tsx using coordination plan for multi-step workflow
- [ ] T064 [US5] Test ConversationPlan - send message with analysis trigger, verify all atomic plans invoked in sequence
- [ ] T065 [US5] Test coordination plan error handling - simulate atomic plan failure, verify rollback/error recovery

**Checkpoint**: Coordination plans work, UI complexity reduced by moving orchestration to backend - User Story 5 complete

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [ ] T066 [P] Create test/integration/008-unified-plan-system/test-plan-registry.js integration test with real ONE.core
- [ ] T067 [P] Create packages/refinio.api/tests/unit/PlanRegistry.test.ts with mocked plans
- [ ] T068 [P] Create packages/refinio.api/tests/integration/transport-plans.test.ts contract tests for all transports
- [ ] T069 [P] Add WebWorkerTransportPlan in packages/refinio.api/src/transports/WebWorkerTransportPlan.ts for browser support
- [ ] T070 [P] Add WebWorkerTransportAdapter in lama.ui/src/transport/WebWorkerTransportAdapter.ts
- [ ] T071 [P] Create lama.browser/worker/worker.ts initializing PlanRegistry in Web Worker
- [ ] T072 [P] Update lama.browser/browser-ui/src/main.tsx to use WebWorkerTransportAdapter
- [ ] T073 Add performance profiling to PlanRegistry.invoke() tracking validation, execution, and total time
- [ ] T074 Implement OperationMetrics collection in PlanRegistry with p50, p95, p99 latencies
- [ ] T075 Add hot reload support in lama.electron/main/index.ts for development mode plan re-registration
- [ ] T076 Create packages/refinio.api/README.md with API documentation
- [ ] T077 Create specs/008-unified-plan-system/MIGRATION-GUIDE.md documenting how to migrate existing handlers to plans
- [ ] T078 Run quickstart.md validation - follow all examples, verify they work
- [ ] T079 Update root CLAUDE.md with plan system architecture patterns and conventions
- [ ] T080 Refactor existing lama.electron IPC handlers to use plan registry (Phase 2 migration from plan.md)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phases 3-7)**: All depend on Foundational phase completion
  - User stories can then proceed in parallel (if staffed)
  - Or sequentially in priority order: US1 (P1) → US3/US2 (P2) → US4/US5 (P3)
- **Polish (Phase 8)**: Depends on desired user stories being complete (minimum US1 for MVP)

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational - No dependencies on other stories
- **User Story 3 (P2)**: Can start after Foundational - Reuses ExportPlan from US1 but independently testable
- **User Story 2 (P2)**: Can start after Foundational - Reuses ExportPlan from US1 but independently testable
- **User Story 4 (P3)**: Can start after Foundational - Reuses ExportPlan from US1 but independently testable
- **User Story 5 (P3)**: Can start after Foundational - May reference atomic plans but coordination logic is independent

### Within Each User Story

- Models/types before services
- Transport plans before adapters
- Registry registration before UI usage
- Backend setup before frontend integration
- Core implementation before testing
- Story complete before moving to next priority

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel (T002-T005)
- All Foundational tasks marked [P] can run in parallel within groups (T007-T009, T014)
- Once Foundational phase completes, all user stories can start in parallel (if team capacity allows)
- Within each user story, tasks marked [P] can run in parallel:
  - US1: T016-T019 (transport + plan + types)
  - US3: T026-T028 (transport + adapter + dependencies)
  - US2: T036-T038 (transport + adapter + Expo init)
  - US4: T047-T048 (transport + adapter)
  - US5: T057-T058 (plan + types)
- Polish phase tasks marked [P] can all run in parallel (T066-T072)

---

## Parallel Example: User Story 1

```bash
# Launch transports, plans, and types together for User Story 1:
Task T016: "Create packages/refinio.api/src/transports/IPCTransportPlan.ts"
Task T017: "Create lama.ui/src/transport/IPCTransportAdapter.ts"
Task T018: "Create chat.core/plans/ExportPlan.ts"
Task T019: "Create packages/refinio.api/src/types/operations/chat.ts"

# Then sequentially:
Task T020: "Update lama.electron/main/index.ts" (depends on T016, T018, T019)
Task T021: "Register ExportPlan" (depends on T020)
# ... and so on
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup → Foundation structure ready
2. Complete Phase 2: Foundational (CRITICAL) → Registry, types, base classes ready
3. Complete Phase 3: User Story 1 → IPC + ExportPlan working
4. **STOP and VALIDATE**: Test ExportPlan through Electron IPC independently
5. Deploy/demo if ready

**MVP Scope**: 15 tasks (T001-T015 + T016-T025) = ExportPlan works through IPC

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready (T001-T015)
2. Add User Story 1 (P1) → Test independently → Deploy/Demo (MVP! T016-T025)
3. Add User Story 3 (P2) → HTTP server → Deploy/Demo (T026-T035)
4. Add User Story 2 (P2) → Expo mobile → Deploy/Demo (T036-T046)
5. Add User Story 4 (P3) → CLI automation → Deploy/Demo (T047-T056)
6. Add User Story 5 (P3) → Coordination plans → Deploy/Demo (T057-T065)
7. Add Polish → Browser, tests, optimization, migration (T066-T080)

Each story adds value without breaking previous stories.

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together (T001-T015)
2. Once Foundational is done:
   - **Developer A**: User Story 1 (P1) - IPC transport (T016-T025)
   - **Developer B**: User Story 3 (P2) - HTTP transport (T026-T035) [can start after T018-T019 from US1]
   - **Developer C**: User Story 4 (P3) - stdio/CLI (T047-T056) [can start after T018-T019 from US1]
3. Stories complete and integrate independently

---

## Notes

- [P] tasks = different files, no dependencies within phase
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Tasks include exact file paths from plan.md project structure
- Stop at any checkpoint to validate story independently
- Foundational phase (Phase 2) is CRITICAL - blocks all user story work
- ExportPlan from US1 is reused across all transports (US3, US2, US4) proving portability
- Tests are included in Polish phase (optional) - can be moved earlier if TDD approach desired
- Browser support (WebWorker) added in Polish phase, not a separate user story
- Migration of existing handlers (T080) comes after new system proven with ExportPlan

---

**Status**: Tasks Generated ✅
**Total Tasks**: 80
**MVP Scope**: 25 tasks (Setup + Foundational + US1)
**Estimated Timeline**: 12 weeks (per plan.md migration phases)

---

## Task Counts by User Story

- **Setup (Phase 1)**: 5 tasks
- **Foundational (Phase 2)**: 10 tasks (BLOCKS all stories)
- **User Story 1 (P1)**: 10 tasks → MVP ready at task 25
- **User Story 3 (P2)**: 10 tasks
- **User Story 2 (P2)**: 11 tasks
- **User Story 4 (P3)**: 10 tasks
- **User Story 5 (P3)**: 9 tasks
- **Polish (Phase 8)**: 15 tasks

**Total**: 80 tasks organized for incremental delivery

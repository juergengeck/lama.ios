# Feature Specification: Unified Plan System Architecture

**Feature Branch**: `008-unified-plan-system`
**Created**: 2025-11-07
**Status**: Draft
**Input**: User description: "Unified Plan System Architecture - Refactor the LAMA ecosystem to use a plan-based architecture where all functionality is implemented as platform-agnostic plans, refinio.api becomes the central plan registry, and transports (HTTP, IPC, stdio, WebWorker) are implemented as plans. This enables the same UI (lama.ui) to work across all platforms, makes refinio.cli a full GUI replacement, and provides extreme code reuse."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Developer Implements New Feature Using Plans (Priority: P1)

A developer needs to add a new "export chat history" feature that works across all platforms (Electron, browser, CLI, HTTP API).

**Why this priority**: This is the core value proposition - write once, deploy everywhere. If plans don't provide this fundamental benefit, the architecture fails.

**Independent Test**: Can be fully tested by creating a single ExportPlan class, registering it in refinio.api, and verifying it works through any one transport (e.g., IPC). The plan works identically through all other transports without modification.

**Acceptance Scenarios**:

1. **Given** an existing LAMA codebase with plan registry, **When** developer creates `ExportPlan` in `chat.core/plans/` with `exportHistory()` method, **Then** the plan can be registered and invoked via `api.invoke('chat:exportHistory', params)`
2. **Given** a registered ExportPlan, **When** developer calls it from lama.electron via IPC, lama.browser via WebWorker, or refinio.cli via stdio, **Then** all three platforms execute identical business logic and return consistent results
3. **Given** a plan with typed request/response interfaces, **When** developer writes unit tests with mocked ONE.core instance, **Then** tests run in isolation without requiring platform-specific setup
4. **Given** a plan needs to coordinate multiple operations, **When** developer creates a coordination plan that calls `api.invoke()` for atomic plans, **Then** the coordination plan composes existing functionality without duplicating code

---

### User Story 2 - Platform Maintainer Adds Expo/React Native Support (Priority: P2)

A platform maintainer needs to add Expo/React Native support for iOS and Android mobile deployment, requiring a new transport mechanism (React Native bridge).

**Why this priority**: Mobile is a primary deployment target alongside Electron and browser. The architecture must prove that new platforms require only transport implementation, not business logic changes.

**Independent Test**: Can be fully tested by implementing `ReactNativeBridgeTransportPlan`, registering it in refinio.api, and verifying it routes operations to existing plans. All existing plans work through new transport without modification.

**Acceptance Scenarios**:

1. **Given** existing business logic plans and transport interface, **When** maintainer creates `ReactNativeBridgeTransportPlan` class, **Then** the transport plan accepts React Native bridge messages and routes to `api.invoke()`
2. **Given** a new transport plan, **When** maintainer registers it in Expo app initialization code, **Then** all existing operations become available through the React Native bridge
3. **Given** transport-specific concerns (authentication, native module setup), **When** maintainer implements these in transport plan, **Then** business logic plans remain unaware of mobile platform details
4. **Given** a deployed Expo app running on iOS/Android, **When** user performs actions in lama.ui React Native components, **Then** the same UI logic works without modification using React Native bridge transport adapter

---

### User Story 3 - DevOps Engineer Deploys HTTP API Server (Priority: P2)

A DevOps engineer needs to deploy LAMA as an HTTP API server for thin client access, without running Electron or browser-specific code.

**Why this priority**: Multiple deployment options validate the transport abstraction and enable scenarios like server-side processing and remote access.

**Independent Test**: Can be fully tested by starting Node.js process with HTTPTransportPlan, making HTTP requests to operations, and verifying responses. No Electron or browser dependencies required.

**Acceptance Scenarios**:

1. **Given** refinio.api package and business logic plans, **When** engineer starts Node.js process with `HTTPTransportPlan.start(port)`, **Then** HTTP server exposes all registered operations as POST endpoints at `/api/:operation`
2. **Given** running HTTP server, **When** client makes POST request to `/api/chat:sendMessage` with JSON body, **Then** server routes to ChatPlan, executes business logic, and returns JSON response
3. **Given** HTTP transport with authentication middleware, **When** unauthenticated client attempts operation, **Then** transport plan rejects request without invoking business logic plans
4. **Given** a thin client using lama.ui with HTTPTransportAdapter, **When** user performs actions, **Then** UI functions identically to Electron/browser versions

---

### User Story 4 - Automation Engineer Scripts Workflows via CLI (Priority: P3)

An automation engineer needs to script common LAMA workflows (backup, bulk operations, testing) using command-line tools without GUI.

**Why this priority**: CLI access validates that plans are truly platform-agnostic and enables powerful automation scenarios.

**Independent Test**: Can be fully tested by piping JSON commands to stdin, capturing stdout responses, and verifying workflow completion. GUI and Electron not required.

**Acceptance Scenarios**:

1. **Given** refinio.api with StdioTransportPlan, **When** engineer runs `refinio-api --stdio` and pipes JSON operation to stdin, **Then** process reads operation, invokes plan, and writes JSON result to stdout
2. **Given** stdio transport in interactive mode, **When** engineer types operation as JSON and presses enter, **Then** system executes synchronously and returns result on next line
3. **Given** multiple stdio operations in sequence, **When** engineer creates bash script with pipes, **Then** operations execute as Unix-style pipeline with composable workflows
4. **Given** stdio transport with authentication, **When** engineer provides credentials via operation or environment variables, **Then** authenticated session enables authorized operations

---

### User Story 5 - Developer Creates Coordination Plan (Priority: P3)

A developer needs to implement "send message with AI analysis" - a workflow that coordinates sending a message, analyzing keywords, and generating AI response.

**Why this priority**: Coordination plans demonstrate hierarchical composition and prevent UI from implementing complex orchestration logic.

**Independent Test**: Can be fully tested by creating ConversationPlan that calls `api.invoke()` for ChatPlan, TopicAnalysisPlan, and AIPlan. Coordination logic is testable independently of UI.

**Acceptance Scenarios**:

1. **Given** existing atomic plans (ChatPlan, TopicAnalysisPlan, AIPlan), **When** developer creates ConversationPlan with `sendWithAnalysis()` method, **Then** plan orchestrates multiple `api.invoke()` calls in sequence
2. **Given** a coordination plan, **When** one atomic plan fails, **Then** coordination plan handles error and implements rollback or error recovery logic
3. **Given** coordination plan registered in refinio.api, **When** UI calls `client.conversation.sendWithAnalysis()`, **Then** single operation executes entire workflow without UI orchestrating steps
4. **Given** coordination plan using other coordination plans, **When** developer nests plan invocations, **Then** hierarchical composition enables powerful abstractions without complexity leaks

---

### Edge Cases

- **What happens when a plan throws an error during transport operation?** Transport plan catches error, formats it according to protocol (HTTP status code, IPC rejection, stdio error JSON), and returns to client with stack trace in development mode
- **How does system handle plan version mismatches between UI and backend?** Transport plan includes version negotiation in handshake, rejects incompatible versions, and returns clear upgrade message to user
- **What happens when transport disconnects mid-operation?** Client transport adapter implements timeout and retry logic, surfacing errors to UI after max attempts exceeded
- **How does system prevent unauthorized plan invocation?** Transport plans implement authentication and capability checking before routing to business logic plans, rejecting unauthorized operations
- **What happens when multiple transports are active simultaneously?** Each transport plan operates independently, all routing through same plan registry, with no interference between transport instances
- **How does system handle streaming responses (e.g., AI generation)?** Plans return AsyncIterator for streaming operations, transport plans adapt to protocol-specific streaming (SSE for HTTP, events for IPC, line-delimited JSON for stdio)

## Requirements *(mandatory)*

### Functional Requirements

#### Plan System Core

- **FR-001**: System MUST provide a plan registry (`refinio.api`) that maintains a map of operation names to plan instances
- **FR-002**: System MUST allow registration of plans with typed operation interfaces (request and response types)
- **FR-003**: System MUST provide `api.invoke(operation, request)` method that routes operation names to registered plan methods
- **FR-004**: Plans MUST be platform-agnostic classes that accept dependencies (ONE.core, other services) via constructor injection
- **FR-005**: Plans MUST implement single-purpose methods with clear request/response contracts
- **FR-006**: System MUST support hierarchical plan composition where coordination plans invoke atomic plans via `api.invoke()`

#### Transport Layer

- **FR-007**: System MUST treat transport handling as plans (IPCTransportPlan, HTTPTransportPlan, etc.)
- **FR-008**: Transport plans MUST accept protocol-specific requests and route to business logic via `api.invoke()`
- **FR-009**: System MUST support IPC transport for Electron platform (ipcMain.handle pattern)
- **FR-010**: System MUST support HTTP transport for server deployment (Express or similar with POST /api/:operation endpoints)
- **FR-011**: System MUST support stdio transport for CLI access (JSON on stdin/stdout)
- **FR-012**: System MUST support WebWorker transport for browser platform (postMessage pattern)
- **FR-012a**: System MUST support React Native bridge transport for Expo/mobile deployment (iOS and Android)
- **FR-013**: Transport plans MUST handle authentication and authorization before routing to business logic
- **FR-014**: Transport plans MUST adapt business logic responses to protocol-specific format (JSON for HTTP, IPC success/rejection, stdout JSON for stdio)

#### UI Integration

- **FR-015**: System MUST provide `TransportAdapter` interface for renderer-side transport abstraction
- **FR-016**: UI components (lama.ui) MUST be transport-agnostic and inject transport adapter at runtime
- **FR-017**: System MUST provide `useLamaClient()` React hook that exposes typed plan operations via transport adapter
- **FR-018**: Transport adapters MUST implement consistent interface regardless of underlying protocol (IPC, HTTP, WebWorker, React Native bridge)
- **FR-019**: System MUST allow same lama.ui components to work across Electron, browser, Expo mobile, and thin client deployments

#### Plan Types

- **FR-020**: System MUST support atomic plans (single-purpose business logic in *.core packages)
- **FR-021**: System MUST support coordination plans (multi-step workflows that orchestrate atomic plans)
- **FR-022**: System MUST support transport plans (protocol handlers that route to business logic)
- **FR-023**: Atomic plans MUST depend only on ONE.core and other platform-agnostic services
- **FR-024**: Coordination plans MUST receive `RefinioAPI` instance to enable `api.invoke()` calls

#### Error Handling

- **FR-025**: Plans MUST throw errors for failure conditions (no silent failures or fallbacks)
- **FR-026**: Transport plans MUST catch plan errors and format according to protocol conventions
- **FR-027**: System MUST include error details (message, stack trace) in development mode responses
- **FR-028**: System MUST sanitize error details in production mode to prevent information leakage

#### Testing & Development

- **FR-029**: Plans MUST be testable in isolation with mocked dependencies
- **FR-030**: System MUST allow unit testing of atomic plans without transport or UI layers
- **FR-031**: System MUST allow integration testing via any transport (typically HTTP or stdio for CI/CD)
- **FR-032**: Transport plans MUST be testable independently of business logic plans

### Key Entities *(include if feature involves data)*

- **Plan**: Platform-agnostic class with typed methods implementing business logic or coordination. Contains request/response interfaces, dependencies injected via constructor, and single-purpose methods.

- **PlanRegistry**: Central map of operation names to plan instances. Provides `api.invoke(operation, request)` routing, maintains plan lifecycle, and enables hierarchical composition.

- **TransportPlan**: Specialized plan that handles protocol-specific request/response patterns. Accepts incoming protocol messages (IPC calls, HTTP requests, stdio JSON), routes to business logic via `api.invoke()`, and formats responses for protocol.

- **TransportAdapter**: Renderer-side abstraction that adapts UI calls to transport protocol. Provides consistent interface for React components, implements protocol-specific communication (ipcRenderer, postMessage, fetch), and handles connection lifecycle.

- **Operation**: Named plan method with typed request and response. Follows naming convention `domain:method` (e.g., `chat:sendMessage`), has TypeScript interfaces for type safety, and is routable via `api.invoke()`.

- **CoordinationPlan**: Higher-level plan that orchestrates multiple atomic plans. Implements complex workflows by invoking other plans, handles error recovery and rollback logic, and exposes simplified interface to UI.

- **AtomicPlan**: Single-purpose business logic plan from *.core packages. Depends only on ONE.core and platform-agnostic services, implements one domain capability, and is composable via coordination plans.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Developers can implement new features as atomic plans in *.core packages that work across all platforms (Electron, browser, Expo mobile, CLI, HTTP) without platform-specific code
- **SC-002**: Platform maintainers can add Expo/React Native mobile support by implementing single transport plan class (ReactNativeBridgeTransportPlan) without modifying business logic plans
- **SC-003**: UI components in lama.ui work identically across Electron (IPC transport), browser (WebWorker transport), Expo mobile (React Native bridge), and thin client (HTTP transport) with only transport adapter changed at initialization
- **SC-004**: Developers can write unit tests for 100% of business logic plans using mocked dependencies without requiring Electron, browser, or server setup
- **SC-005**: Automation engineers can script complete LAMA workflows using refinio.cli with stdio transport, achieving same functionality as GUI applications
- **SC-006**: Code duplication across platforms is reduced by 80% by eliminating platform-specific UI implementations and transport handling code
- **SC-007**: New developer onboarding time for adding features is reduced by 60% due to single plan interface and consistent testing patterns
- **SC-008**: Coordination plans reduce UI complexity by 50% by moving multi-step workflow orchestration from React components to backend plans
- **SC-009**: Platform deployment time is reduced to under 1 hour for new transport implementations due to standardized plan registry integration
- **SC-010**: API surface consistency reaches 100% across all transports - all registered operations available through IPC, HTTP, stdio, WebWorker, and React Native bridge without gaps

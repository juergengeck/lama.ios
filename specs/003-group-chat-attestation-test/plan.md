# Implementation Plan: Group Chat Attestation Test

**Branch**: `003-group-chat-attestation-test` | **Date**: 2025-10-29 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/003-group-chat-attestation-test/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Create an automated integration test that validates group object distribution with attestation certificates and group chat functionality across three isolated peer instances (Alice, Bob, Charlie) communicating through a local CommServer. The test verifies that: (1) attested group objects are successfully distributed to all members, and (2) group chat messages can be exchanged between all participants after attestation is in place.

## Technical Context

**Language/Version**: JavaScript (Node.js) - ES modules with dynamic imports
**Primary Dependencies**:
- @refinio/one.core - Core distributed system infrastructure
- @refinio/one.models - Data models and API layer
- connection.core - P2P connection management (part of one.models)
- trust.core - Certificate and attestation management
- chat.core - Group chat functionality with Topic/Channel architecture
- CommunicationServer - Local message routing server

**Storage**: File-based storage (one.core's storage layer) - temporary test directories
**Testing**: Node.js native test execution (existing pattern in test-*.js files)
**Target Platform**: Node.js (development/CI environment)
**Project Type**: Single project - integration test suite
**Performance Goals**: Test execution under 60 seconds, message delivery within 5 seconds
**Constraints**:
- Must run three isolated peer instances on single machine
- Each instance requires independent storage directory
- CommServer must be started before peer instances
- Proper cleanup of all instances and CommServer after test

**Scale/Scope**: 3 peer instances, 1 group object, 1 group chat, 1 test message per peer

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Initial Check**: PASSED (Constitution file is template-only, no specific constraints defined)

The project constitution file contains only template placeholders and no enforced principles. This test follows existing patterns in the codebase:
- Follows existing test structure (test-group-chat.js, test-group-chat-instance.js)
- Uses established peer instantiation patterns
- Leverages existing infrastructure (CommServer, one.core, one.models)
- No new architectural patterns introduced
- Integration test following existing conventions

**Post-Design Re-check**: PASSED

After Phase 1 design (research, data model, contracts, quickstart):
- No new complexity introduced beyond existing patterns
- Test interface follows established conventions
- Data model aligns with one.core object model
- All design artifacts maintain consistency with existing codebase
- No constitution violations identified

## Project Structure

### Documentation (this feature)

```
specs/[###-feature]/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```
/Users/gecko/src/lama/
├── test/
│   └── integration/
│       └── test-group-chat-attestation.js    # New test file
│
├── packages/
│   └── one.models/
│       ├── src/misc/ConnectionEstablishment/
│       │   └── communicationServer/
│       │       └── CommunicationServer.ts     # CommServer implementation
│       └── test/_helpers.js                   # Peer initialization helpers
│
├── trust.core/
│   └── models/
│       └── TrustModel.ts                      # Certificate management
│
├── chat.core/
│   └── models/
│       └── TopicGroupManager.ts               # Group chat implementation
│
└── connection.core/                           # P2P connection management
```

**Structure Decision**: Single project structure with integration test at repository root. The test will be placed in `/test/integration/` directory to align with existing test organization patterns (test-*.js files currently at root will be organized into test directories). This test integrates multiple subsystems (one.core, one.models, connection.core, trust.core, chat.core) and validates end-to-end group attestation flow.

## Complexity Tracking

*No violations - section not applicable*


# Tasks: Group Chat Attestation Test

**Input**: Design documents from `/specs/003-group-chat-attestation-test/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: This feature does not explicitly request test generation. Tasks focus on implementing the integration test itself.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions
- Repository root: `/Users/gecko/src/lama/`
- Test directory: `test/integration/003-group-chat-attestation-test/`
- Main test file: `test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js`

---

## Phase 1: Setup (Test Infrastructure)

**Purpose**: Project initialization and test file structure

- [x] T001 Create test directory structure at /Users/gecko/src/lama/test/integration/003-group-chat-attestation-test/
- [x] T002 Create main test file at /Users/gecko/src/lama/test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js with skeleton structure
- [x] T003 [P] Add import statements for required modules (@refinio/one.core, @refinio/one.models, trust.core, chat.core, connection.core, CommunicationServer) in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js

---

## Phase 2: Foundational (Core Test Infrastructure)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T004 Implement startCommServer() helper function in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T005 Implement stopCommServer() helper function in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T006 Implement waitForCondition() generic polling helper in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T007 Implement cleanupStorage() function for removing temporary directories in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T008 Implement main test lifecycle (try-finally structure with setup, test, cleanup) in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 3 - Test Multi-Instance Isolation and Communication (Priority: P1) 🎯 MVP Foundation

**Goal**: Validate that multiple independent peer instances can operate simultaneously with proper isolation while communicating through a shared communication server

**Independent Test**: Can be fully tested by starting multiple peer instances, establishing connections through a local communication server, and verifying proper isolation and communication between instances

**Why First**: This is foundational infrastructure - without working peer instances and CommServer, no other tests are possible

### Implementation for User Story 3

- [x] T009 [P] [US3] Implement startPeerWorker() helper function that spawns worker processes with all initialization steps (implemented in test-group-chat-attestation.js and peer-worker.js)
- [x] T010 [P] [US3] Implement object filter for Group certificate validation (validates via trust.affirmedBy()) in peer-worker.js
- [x] T011 [P] [US3] Implement shutdownPeerInstance() helper function in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T012 [US3] Implement test section that starts CommServer on localhost:26001 in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T013 [US3] Implement test section that creates three peer instances (Alice, Bob, Charlie) with unique storage directories in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T014 [US3] Add validation that each peer instance has unique personId and independent state in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T015 [US3] Add validation that all three peers are connected to CommServer in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T016 [US3] Implement cleanup section in finally block that shuts down all instances and CommServer in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js

**Checkpoint**: At this point, peer infrastructure should be fully functional - can start CommServer, create isolated peers, verify isolation, clean up

---

## Phase 4: User Story 1 - Verify Group Object Distribution with Attestation (Priority: P1) 🎯 MVP Core

**Goal**: Validate that group objects protected by attestation certificates can be successfully distributed to all authorized group members through peer-to-peer connections

**Independent Test**: Can be fully tested by setting up isolated peer instances, creating an attested group object, sharing the attestation certificate, and verifying all peers receive and recognize the group object

**Why Second**: This is the core test objective - validates attestation-based group object distribution

### Implementation for User Story 1

- [x] T017 [P] [US1] Implement establishConnection() helper function using invitation pattern (create invitation via HTTP, accept invitation via HTTP, pairing happens automatically) in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T018 [P] [US1] Implement waitForConnection() helper function that polls /contacts endpoint until remote peer appears in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T019 [P] [US1] Implement onPairingSuccess callback setup that calls trustPairingKeys() in test/integration/003-group-chat-attestation-test/peer-worker.js
- [x] T020 [US1] Implement test section that establishes P2P connections (Alice↔Bob, Alice↔Charlie) in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [x] T021 [US1] Add validation that connections are established (pairing success callbacks fire) in test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js
- [ ] T022 [US1] Implement createGroupWithAttestation() helper function (creates HashGroup, Group, AffirmationCertificate, grants access rights) in test/integration/test-group-chat-attestation.js
- [ ] T023 [US1] Implement waitForGroupSync() helper function that polls for group object arrival at remote peer in test/integration/test-group-chat-attestation.js
- [ ] T024 [US1] Implement test section where Alice creates group with all three as members in test/integration/test-group-chat-attestation.js
- [ ] T025 [US1] Implement test section where Alice creates attestation certificate for group in test/integration/test-group-chat-attestation.js
- [ ] T026 [US1] Implement test section where Alice grants access rights to all objects (HashGroup, Group, Certificate, Signature, License) for Bob and Charlie in test/integration/test-group-chat-attestation.js
- [ ] T027 [US1] Add wait logic for CHUM to sync group object to Bob (with 15 second timeout) in test/integration/test-group-chat-attestation.js
- [ ] T028 [US1] Add wait logic for CHUM to sync group object to Charlie (with 15 second timeout) in test/integration/test-group-chat-attestation.js
- [ ] T029 [US1] Implement validateGroupDistribution() helper function that verifies all three peers have identical group object in test/integration/test-group-chat-attestation.js
- [ ] T030 [US1] Add validation that group was blocked before certificate (test object filter rejection) in test/integration/test-group-chat-attestation.js
- [ ] T031 [US1] Add validation that group is accessible after certificate (test object filter acceptance) in test/integration/test-group-chat-attestation.js
- [ ] T032 [US1] Add test output logging for Test Objective 1 PASSED/FAILED in test/integration/test-group-chat-attestation.js

**Checkpoint**: At this point, User Story 1 should be fully functional - group objects are distributed with attestation, all peers have the group, certificate validation works

---

## Phase 5: User Story 2 - Validate Group Chat Communication (Priority: P2)

**Goal**: Confirm that once group objects are properly attested and distributed, multi-party group chat communication functions correctly across all group members

**Independent Test**: Can be tested by establishing a group chat session and verifying that messages sent by any member are received and readable by all other members

**Depends On**: User Story 1 (requires group object to exist before creating chat)

### Implementation for User Story 2

- [ ] T033 [P] [US2] Implement createGroupChat() helper function (creates Topic, creates Channel for creator, grants access) in test/integration/test-group-chat-attestation.js
- [ ] T034 [P] [US2] Implement joinGroupChat() helper function (enters topic room, creates channel for peer) in test/integration/test-group-chat-attestation.js
- [ ] T035 [P] [US2] Implement sendMessage() helper function (enters topic room, sends message to own channel) in test/integration/test-group-chat-attestation.js
- [ ] T036 [P] [US2] Implement retrieveMessages() helper function (enters topic room, retrieves messages from all channels) in test/integration/test-group-chat-attestation.js
- [ ] T037 [P] [US2] Implement waitForMessage() helper function that polls for specific message arrival in test/integration/test-group-chat-attestation.js
- [ ] T038 [US2] Implement test section where Alice creates group chat topic associated with group object in test/integration/test-group-chat-attestation.js
- [ ] T039 [US2] Implement test section where Alice creates her channel for the topic in test/integration/test-group-chat-attestation.js
- [ ] T040 [US2] Implement test section where Alice grants topic access to Bob and Charlie in test/integration/test-group-chat-attestation.js
- [ ] T041 [US2] Add wait logic for topic to sync to Bob via CHUM in test/integration/test-group-chat-attestation.js
- [ ] T042 [US2] Add wait logic for topic to sync to Charlie via CHUM in test/integration/test-group-chat-attestation.js
- [ ] T043 [US2] Implement test section where Bob creates his channel after receiving topic in test/integration/test-group-chat-attestation.js
- [ ] T044 [US2] Implement test section where Charlie creates his channel after receiving topic in test/integration/test-group-chat-attestation.js
- [ ] T045 [US2] Implement test section where Charlie sends test message "Hello from Charlie" in test/integration/test-group-chat-attestation.js
- [ ] T046 [US2] Add wait logic for message to sync to Alice (with 10 second timeout) in test/integration/test-group-chat-attestation.js
- [ ] T047 [US2] Add wait logic for message to sync to Bob (with 10 second timeout) in test/integration/test-group-chat-attestation.js
- [ ] T048 [US2] Implement validateGroupChat() helper function that verifies all peers received message with identical content in test/integration/test-group-chat-attestation.js
- [ ] T049 [US2] Add validation that message sender is correctly identified as Charlie in test/integration/test-group-chat-attestation.js
- [ ] T050 [US2] Add test output logging for Test Objective 2 PASSED/FAILED in test/integration/test-group-chat-attestation.js

**Checkpoint**: At this point, User Stories 1 AND 2 should both work - group distributed with attestation, group chat established, messages exchanged

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that enhance the overall test quality

- [ ] T051 [P] Add comprehensive console logging for each test phase (setup, connection, group creation, chat, cleanup) in test/integration/test-group-chat-attestation.js
- [ ] T052 [P] Add timing measurements for each operation (connection time, sync time, message delivery time) in test/integration/test-group-chat-attestation.js
- [ ] T053 [P] Add error handling with descriptive error messages for each failure scenario in test/integration/test-group-chat-attestation.js
- [ ] T054 Add final summary output showing all test results and total execution time in test/integration/test-group-chat-attestation.js
- [ ] T055 Add process exit code (0 for success, 1 for failure) at end of main() in test/integration/test-group-chat-attestation.js
- [ ] T056 [P] Verify quickstart.md instructions by running the test and comparing output to documented expected output
- [ ] T057 [P] Add JSDoc comments to all helper functions in test/integration/test-group-chat-attestation.js
- [ ] T058 Ensure all temporary storage directories are cleaned up even on failure in test/integration/test-group-chat-attestation.js

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Story 3 (Phase 3)**: Depends on Foundational phase - MUST be first (provides peer infrastructure)
- **User Story 1 (Phase 4)**: Depends on User Story 3 (needs peer instances) - MUST be second (core test objective)
- **User Story 2 (Phase 5)**: Depends on User Story 1 (needs group object) - MUST be third
- **Polish (Phase 6)**: Depends on all user stories being complete

### User Story Dependencies

- **User Story 3 (P1)**: No dependencies on other stories - provides foundational peer infrastructure
- **User Story 1 (P1)**: Depends on User Story 3 (needs working peer instances and CommServer)
- **User Story 2 (P2)**: Depends on User Story 1 (needs attested group object) - NOT independently implementable

### Execution Order (STRICT)

Due to the integrated nature of this test, user stories MUST be implemented sequentially:

1. **Phase 1**: Setup → Creates test file structure
2. **Phase 2**: Foundational → Core helpers (CommServer lifecycle, wait utilities, cleanup)
3. **Phase 3**: User Story 3 → Peer instance infrastructure (FOUNDATION)
4. **Phase 4**: User Story 1 → Group attestation and distribution (CORE TEST)
5. **Phase 5**: User Story 2 → Group chat communication (DEPENDS ON US1)
6. **Phase 6**: Polish → Logging, error handling, documentation validation

### Within Each User Story

- Helper functions marked [P] can be implemented in parallel (different functions)
- Test sections must be implemented sequentially (build on previous sections)
- Validation logic can be implemented in parallel with helper functions
- Wait logic depends on test sections being complete

### Parallel Opportunities

**Phase 1 (Setup)**: All tasks run sequentially (directory creation, file creation, imports)

**Phase 2 (Foundational)**:
- T004, T005, T006, T007 can run in parallel (different helper functions)
- T008 depends on T004-T007 completion

**Phase 3 (User Story 3)**:
- T009, T010, T011 can run in parallel (different helper functions)
- T012-T016 run sequentially (build test flow)

**Phase 4 (User Story 1)**:
- T017, T018, T019 can run in parallel (different connection helpers)
- T020-T021 run sequentially (establish connections, then validate)
- T022, T023 can run in parallel (different helper functions)
- T024-T032 run sequentially (build test flow for group distribution)

**Phase 5 (User Story 2)**:
- T033, T034, T035, T036, T037 can run in parallel (different chat helpers)
- T038-T050 run sequentially (build test flow for group chat)

**Phase 6 (Polish)**:
- T051, T052, T053, T056, T057 can run in parallel (different enhancements)
- T054, T055, T058 run sequentially (final integration)

---

## Parallel Example: Foundational Phase (Phase 2)

```bash
# Launch all helper functions together:
Task: "Implement startCommServer() helper function"
Task: "Implement stopCommServer() helper function"
Task: "Implement waitForCondition() generic polling helper"
Task: "Implement cleanupStorage() function"

# Then implement main test lifecycle (depends on all helpers):
Task: "Implement main test lifecycle (try-finally structure)"
```

## Parallel Example: User Story 1 (Phase 4)

```bash
# Launch all connection helpers together:
Task: "Implement establishConnection() helper function"
Task: "Implement waitForConnection() helper function"
Task: "Implement onPairingSuccess callback setup"

# Launch all group helpers together:
Task: "Implement createGroupWithAttestation() helper function"
Task: "Implement waitForGroupSync() helper function"
```

---

## Implementation Strategy

### MVP First (User Story 3 + 1)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - core helpers)
3. Complete Phase 3: User Story 3 (peer infrastructure)
4. Complete Phase 4: User Story 1 (core test objective - group attestation)
5. **STOP and VALIDATE**: Run test, verify group distribution works
6. This delivers Test Objective 1: "alice, bob, charlie have the group object"

### Complete Feature (Add User Story 2)

1. Complete Phase 5: User Story 2 (group chat communication)
2. **VALIDATE**: Run full test, verify both objectives pass
3. This delivers Test Objective 2: "a group chat is established and a test message by charlie can be read by alice and by bob"
4. Complete Phase 6: Polish

### Sequential Delivery (REQUIRED)

This test MUST be implemented sequentially due to dependencies:

1. **Foundation** (Phases 1-2): Basic test infrastructure
2. **Peer Infrastructure** (Phase 3): Can start/stop CommServer and create isolated peers
3. **Group Attestation** (Phase 4): Can distribute attested groups → Test Objective 1 ✓
4. **Group Chat** (Phase 5): Can exchange messages in group → Test Objective 2 ✓
5. **Polish** (Phase 6): Production-ready test

Each phase builds on the previous one. Cannot skip or reorder.

### Single Developer Strategy

Recommended approach for single developer:

1. Day 1: Phases 1-2 (Setup + Foundational) → Test structure ready
2. Day 2: Phase 3 (User Story 3) → Peer infrastructure working
3. Day 3: Phase 4 (User Story 1) → Group distribution working → **DEMO OBJECTIVE 1**
4. Day 4: Phase 5 (User Story 2) → Group chat working → **DEMO OBJECTIVE 2**
5. Day 5: Phase 6 (Polish) → Production ready

---

## Notes

- [P] tasks = different functions/files, no dependencies
- [Story] label maps task to specific user story for traceability
- User stories MUST be implemented sequentially due to hard dependencies
- All helper functions use async/await patterns
- All wait operations have timeouts (10-15 seconds typical)
- Cleanup MUST run in finally block to prevent resource leaks
- Test should complete in under 60 seconds total
- Each phase should be validated before moving to next
- Console logging should provide clear progress indication
- Error messages should be descriptive and include context
- Temporary storage must use unique directories to avoid conflicts
- All imports use ES module dynamic import syntax
- Object filter is critical for validating attestation requirement

---

## Task Summary

**Total Tasks**: 58
**Setup**: 3 tasks
**Foundational**: 5 tasks
**User Story 3 (P1)**: 8 tasks
**User Story 1 (P1)**: 16 tasks
**User Story 2 (P2)**: 18 tasks
**Polish**: 8 tasks

**Parallel Opportunities**: 20 tasks marked [P] can run in parallel with other tasks in same phase

**Independent Test Criteria**:
- **US3**: Can start CommServer, create isolated peers, verify isolation, clean up
- **US1**: Can distribute attested group objects to all peers (Test Objective 1)
- **US2**: Can exchange group chat messages between all peers (Test Objective 2)

**MVP Scope**: Phases 1-4 (Setup + Foundational + US3 + US1) = Test Objective 1 complete

**Full Feature Scope**: All phases (1-6) = Both test objectives complete + polish

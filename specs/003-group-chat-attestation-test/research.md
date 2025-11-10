# Research: Group Chat Attestation Test

**Date**: 2025-10-29
**Feature**: Group Chat Attestation Test
**Phase**: 0 - Research & Discovery

## Overview

This document captures research findings for implementing a comprehensive integration test that validates group object distribution with attestation certificates and group chat functionality across multiple isolated peer instances.

## Key Research Areas

### 1. CommServer Architecture and Lifecycle

**Decision**: Use CommunicationServer class with programmatic start/stop

**Rationale**:
- Existing test patterns successfully use this approach (test-group-chat.js, test-commserver-simple.js)
- Provides clean lifecycle management (start before peers, stop after test)
- Supports localhost binding with configurable port
- No external process dependencies

**Implementation Pattern**:
```javascript
const CommunicationServer = (await import('file://...CommunicationServer.ts')).default;
const commServer = new CommunicationServer();
await commServer.start('localhost', port);
// ... test operations ...
await commServer.stop();
```

**Alternatives Considered**:
- External CommServer process: Rejected due to complexity in managing external processes and cleanup
- Mock CommServer: Rejected as test needs to validate real message routing

**Reference Files**:
- `/Users/gecko/src/lama/packages/one.models/src/misc/ConnectionEstablishment/communicationServer/CommunicationServer.ts`
- `/Users/gecko/src/lama/test-group-chat.js` (lines 75-91)

---

### 2. Peer Instance Initialization

**Decision**: Use one.core initInstance with One.models API wrapper

**Rationale**:
- Provides complete isolation with independent storage directories
- Includes all necessary subsystems (one.core, one.models, connection.core, trust.core, chat.core)
- Enables reverse maps required for trust.affirmedBy() certificate queries
- Follows established pattern from test helpers

**Critical Requirements**:
1. Load Node.js platform support first: `@refinio/one.core/lib/system/load-nodejs.js`
2. Set unique storage directory per instance
3. Initialize with all recipe collections (Stable, Experimental, Leute, Certificate, Signature)
4. Enable reverse maps: `initiallyEnabledReverseMapTypes: new Map(ReverseMapsExperimental)`
5. Create One API with CommServer URL and object/import filters

**Implementation Pattern**:
```javascript
await import('@refinio/one.core/lib/system/load-nodejs.js');
const { initInstance } = await import('@refinio/one.core/lib/instance.js');
const { setBaseDirOrName } = await import('@refinio/one.core/lib/system/storage-base.js');
const { default: One } = await import('@refinio/one.models/lib/api/One.js');

setBaseDirOrName(storageDir);
const secret = await createRandomString(32);

await initInstance({
  name: instanceName,
  email: instanceEmail,
  secret,
  directory: storageDir,
  encryptStorage: false,
  initialRecipes: [...RecipesStable, ...RecipesExperimental, ...LeuteRecipes,
                   ...CertificateRecipes, ...SignatureRecipes],
  initiallyEnabledReverseMapTypes: new Map(ReverseMapsExperimental)
});

const oneInstance = new One({
  commServerUrl: `ws://localhost:${commServerPort}`,
  externalModels: {},
  connectionsModelConfig: {
    commServerUrl: `ws://localhost:${commServerPort}`,
    objectFilter,
    importFilter
  }
});

await oneInstance.init();
```

**Alternatives Considered**:
- Separate process per peer: Rejected due to complexity and IPC overhead
- Shared one.core instance: Rejected due to lack of isolation

**Reference Files**:
- `/Users/gecko/src/lama/packages/one.models/test/_helpers.js` (lines 12-28)
- `/Users/gecko/src/lama/test-group-chat-instance.js` (lines 33-156)

---

### 3. Group Object Creation and Attestation

**Decision**: Use HashGroup + Group + AffirmationCertificate pattern with access rights

**Rationale**:
- HashGroup contains member list (immutable)
- Group references HashGroup and adds metadata (name)
- AffirmationCertificate provides cryptographic attestation
- Access rights enable CHUM synchronization
- Established pattern in chat.core TopicGroupManager

**Certificate Flow**:
1. Create HashGroup with member list
2. Create Group referencing HashGroup
3. Create AffirmationCertificate for Group (signed by creator)
4. Grant access to all objects (HashGroup, Group, Certificate, Signature, License)
5. CHUM automatically syncs objects to peers with access rights

**Implementation Pattern**:
```javascript
// 1. Create HashGroup
const hashGroup = {
  $type$: 'HashGroup',
  members: [alicePersonId, bobPersonId, charliePersonId]
};
const storedHashGroup = await storeUnversionedObject(hashGroup);

// 2. Create Group
const group = {
  $type$: 'Group',
  name: 'Test Group',
  hashGroup: storedHashGroup.hash
};
const storedGroup = await storeVersionedObject(group);

// 3. Create attestation certificate
const certResult = await leuteModel.trust.certify(
  'AffirmationCertificate',
  { data: storedGroup.idHash },
  alicePersonId
);

// 4. Grant access to all members
await createAccess([
  { id: storedHashGroup.hash, person: participantIds, group: [], mode: SET_ACCESS_MODE.ADD },
  { id: storedGroup.idHash, person: participantIds, group: [], mode: SET_ACCESS_MODE.ADD },
  { object: certResult.certificate.hash, person: participantIds, group: [], mode: SET_ACCESS_MODE.ADD },
  { object: certResult.signature.hash, person: participantIds, group: [], mode: SET_ACCESS_MODE.ADD },
  { object: certResult.license.hash, person: participantIds, group: [], mode: SET_ACCESS_MODE.ADD }
]);
```

**Alternatives Considered**:
- Manual signature creation: Rejected in favor of trust.certify() which handles all required objects
- Certificate distribution via messages: Rejected as CHUM with access rights is the standard pattern

**Reference Files**:
- `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 487-524)
- `/Users/gecko/src/lama/test-group-chat-instance.js` (lines 361-406)

---

### 4. Object Filters for Certificate Validation

**Decision**: Implement object filter that validates Group objects via trust.affirmedBy()

**Rationale**:
- Object filters control which objects are accepted/stored by peer
- Required to enforce attestation requirement (default block, allow with certificate)
- Filter checks if Group is affirmed by trusted person
- Enables testing of security boundary

**Validation Logic**:
1. For Group objects, check if affirmed by trusted person
2. Get list of trusted people (self + known contacts)
3. Query trust.affirmedBy(groupIdHash) to get list of certifiers
4. Verify at least one certifier is trusted
5. Validate certificate with trust.isAffirmedBy(hash, personId)
6. Block if no valid certificate, allow if valid

**Implementation Pattern**:
```javascript
const objectFilter = async (hash, type) => {
  if (type === 'Group') {
    const leuteModel = oneInstance.getModels().getLeuteModel();
    const trust = leuteModel.trust;

    // Get trusted people
    const knownPeople = await leuteModel.others();
    const myId = await leuteModel.myMainIdentity();
    const trustedPeople = [myId, ...knownPeople];

    // Check for valid certificate from trusted person
    const affirmedBy = await trust.affirmedBy(hash);

    for (const affirmerId of affirmedBy) {
      if (trustedPeople.includes(affirmerId)) {
        const isAffirmed = await trust.isAffirmedBy(hash, affirmerId);
        if (isAffirmed) {
          return true;
        }
      }
    }

    return false; // Block - no valid certificate
  }

  return true; // Allow all other types
};
```

**Alternatives Considered**:
- No filter (trust all): Rejected as test needs to validate security boundary
- Separate validation step: Rejected as object filter is the standard enforcement point

**Reference Files**:
- `/Users/gecko/src/lama/test-group-chat-instance.js` (lines 71-120)

---

### 5. P2P Connection Establishment

**Decision**: Use invitation-based pairing with onPairingSuccess callback for trust establishment

**Rationale**:
- Invitation pattern establishes bidirectional trust
- Creates Person objects for remote peers
- Enables certificate validation (remote peer in trusted list)
- Required before group/certificate distribution

**Critical Ordering**:
1. Start all peer instances
2. Establish P2P connections (Alice↔Bob, Alice↔Charlie)
3. Wait for pairing success and trust establishment
4. Create group and certificates AFTER connections
5. This ensures Bob and Charlie trust Alice's certificates

**Implementation Pattern**:
```javascript
// Setup pairing success handler (grants trust to remote peer)
connectionsModel.pairing.onPairingSuccess((initiatedLocally, localPersonId,
  localInstanceId, remotePersonId, remoteInstanceId, token) => {
  trustModel.trustPairingKeys(remotePersonId);
});

// Create invitation (Alice)
const invitation = await connectionsModel.pairing.createInvitation();

// Accept invitation (Bob)
await connectionsModel.pairing.connectUsingInvitation(invitation);

// Wait for connection to be established
await waitForConnection(alicePersonId, bobPersonId);
```

**Alternatives Considered**:
- Pre-configured trust: Rejected as doesn't test real pairing flow
- Group creation before connections: Rejected as certificates won't be trusted

**Reference Files**:
- `/Users/gecko/src/lama/test-group-chat.js` (lines 202-221)
- `/Users/gecko/src/lama/test-group-chat-instance.js` (lines 199-206)

---

### 6. Group Chat Architecture

**Decision**: Use Topic + Channel architecture with one topic, multiple channels

**Rationale**:
- ONE topic ID for the conversation
- Each participant creates their OWN channel with the shared topic ID
- Participants write ONLY to their own channel
- All participants READ from all channels (via group access)
- Topic aggregates messages from all channels
- Follows established chat.core pattern

**Message Flow**:
1. Alice creates Topic with unique ID
2. Alice creates her Channel for the Topic
3. Topic/Channel granted access to group members
4. CHUM syncs Topic/Channel to Bob and Charlie
5. Bob and Charlie create their own Channels with same Topic ID
6. Each peer sends messages to their own Channel
7. Each peer reads from all Channels via Topic

**Implementation Pattern**:
```javascript
// Alice creates topic and channel
const topicModel = oneInstance.getModels().getTopicModel();
const topicId = await topicModel.createTopic(groupIdHash);

// Grant access to topic
await createAccess([{
  id: topicId,
  person: participantIds,
  group: [],
  mode: SET_ACCESS_MODE.ADD
}]);

// Enter topic room (creates channel automatically)
const topicRoom = await topicModel.enterTopicRoom(topicId);

// Send message (writes to own channel)
await topicRoom.sendMessage('Test message', undefined, myPersonId);

// Retrieve all messages (reads from all channels)
const messages = await topicRoom.retrieveAllMessages();
```

**Alternatives Considered**:
- Single shared channel: Rejected as violates architecture (each peer owns their channel)
- Separate topics per participant: Rejected as doesn't represent group conversation

**Reference Files**:
- `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 622-629)
- `/Users/gecko/src/lama/test-group-chat-instance.js` (lines 438-490)

---

### 7. Test Lifecycle and Cleanup

**Decision**: Use try-finally pattern with explicit cleanup

**Rationale**:
- Ensures CommServer and instances are stopped even on test failure
- Prevents resource leaks and port conflicts
- Cleans up temporary storage directories
- Standard Node.js error handling pattern

**Lifecycle Order**:
1. Create temporary storage directories
2. Start CommServer
3. Initialize peer instances
4. Run test operations
5. Cleanup: shutdown instances, stop CommServer, remove storage directories

**Implementation Pattern**:
```javascript
let commServer = null;
const instances = {};

try {
  // Setup
  commServer = new CommunicationServer();
  await commServer.start('localhost', port);

  instances.alice = await createPeerInstance('alice', ...);
  instances.bob = await createPeerInstance('bob', ...);
  instances.charlie = await createPeerInstance('charlie', ...);

  // Test operations
  await runTests();

} finally {
  // Cleanup
  for (const instance of Object.values(instances)) {
    await instance.shutdown();
  }

  if (commServer) {
    await commServer.stop();
  }

  // Remove storage directories
  await cleanupStorage();
}
```

**Alternatives Considered**:
- Rely on process exit: Rejected as doesn't clean up resources properly
- Manual cleanup calls: Rejected as doesn't handle exceptions

**Reference Files**:
- `/Users/gecko/src/lama/test-group-chat.js` (overall structure)

---

### 8. Waiting for CHUM Synchronization

**Decision**: Implement polling-based wait helpers with timeout

**Rationale**:
- CHUM synchronization is asynchronous
- Need to wait for objects to arrive at remote peers
- Polling with timeout provides reliable synchronization
- Existing tests use this pattern

**Wait Strategies**:
1. Wait for connection establishment: Poll leuteModel.others() until remote peer appears
2. Wait for group object: Poll for Group object with specific ID
3. Wait for messages: Poll retrieveAllMessages() until expected count
4. All waits include timeout (typically 10-30 seconds)

**Implementation Pattern**:
```javascript
async function waitForCondition(checkFn, timeoutMs = 10000, pollIntervalMs = 500) {
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    if (await checkFn()) {
      return true;
    }
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`);
}

// Wait for group object to be synced
await waitForCondition(async () => {
  const group = await getObject(groupIdHash);
  return group !== null;
}, 10000);
```

**Alternatives Considered**:
- Event-based waiting: Rejected as not all operations emit events
- Fixed delays: Rejected as unreliable and slower than necessary

**Reference Files**:
- `/Users/gecko/src/lama/test-group-chat.js` (polling patterns throughout)

---

## Technology Choices Summary

| Technology | Purpose | Rationale |
|-----------|---------|-----------|
| @refinio/one.core | Distributed system foundation | Required core infrastructure |
| @refinio/one.models | Data models and API | Standard API layer for one.core |
| CommunicationServer | Message routing | Enables P2P communication in tests |
| trust.core | Attestation/certificates | Provides certificate management |
| chat.core | Group chat | Implements Topic/Channel architecture |
| Node.js ES modules | Test execution | Existing test environment |
| File-based storage | Peer state | Standard one.core storage |

---

## Critical Implementation Constraints

1. **Initialization Order**: Load Node.js platform → set storage dir → init instance → create One API
2. **Reverse Maps**: Must be enabled for trust.affirmedBy() queries
3. **Connection Before Group**: Establish P2P connections before creating group/certificates
4. **Object Filters**: Must implement for Group type to enforce attestation requirement
5. **Access Rights**: Required after pairing for CHUM to sync Person objects
6. **CHUM Synchronization**: Asynchronous - must poll for object arrival
7. **Channel Ownership**: Each peer writes only to their own channel
8. **Cleanup**: Must stop instances and CommServer in finally block

---

## Risk Mitigation

| Risk | Mitigation |
|------|-----------|
| CHUM sync timing issues | Implement robust wait helpers with timeouts |
| Port conflicts | Use dynamic port allocation or configurable ports |
| Storage directory conflicts | Use unique temp directories with cleanup |
| Certificate trust issues | Establish connections before group creation |
| Resource leaks | Use try-finally with explicit cleanup |
| Test flakiness | Generous timeouts (10-30 seconds) for sync operations |

---

## Success Metrics

1. Test completes in under 60 seconds
2. All three peers receive group object (verified by query)
3. Group chat established with all three members
4. Test message sent by Charlie received by Alice and Bob
5. Message content identical across all peers
6. Test correctly identifies blocked Group before certificate
7. No resource leaks (all instances/CommServer stopped)
8. Test is repeatable with consistent results

---

## Next Steps (Phase 1)

1. Create data-model.md defining entities (Peer Instance, Group Object, Certificate, etc.)
2. Create contracts/ defining test API (if needed)
3. Create quickstart.md with test execution instructions
4. Update agent context with new technology references

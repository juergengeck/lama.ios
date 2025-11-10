# Test Interface Contract

**Feature**: Group Chat Attestation Test
**Date**: 2025-10-29

## Overview

This document defines the internal test interface contract for the group chat attestation test. Since this is an integration test rather than a library or service, the "contract" describes the test's internal API and helper functions.

---

## Test Entry Point

### main()

**Description**: Primary test execution function

**Signature**:
```javascript
async function main(): Promise<void>
```

**Behavior**:
1. Executes complete test lifecycle
2. Throws exception on failure
3. Exits with code 0 on success, 1 on failure
4. Ensures cleanup even on failure (try-finally)

**Exit Codes**:
- `0`: All tests passed
- `1`: One or more tests failed
- `2`: Unhandled exception or error

---

## CommServer Management

### startCommServer(host, port)

**Description**: Initializes and starts the communication server

**Signature**:
```javascript
async function startCommServer(
  host: string,
  port: number
): Promise<CommunicationServer>
```

**Parameters**:
- `host`: Bind address (e.g., "localhost")
- `port`: Port number (e.g., 26001)

**Returns**: Running CommunicationServer instance

**Throws**:
- `Error` if port is already in use
- `Error` if server fails to start

**Example**:
```javascript
const commServer = await startCommServer('localhost', 26001);
```

---

### stopCommServer(server)

**Description**: Stops the communication server

**Signature**:
```javascript
async function stopCommServer(
  server: CommunicationServer
): Promise<void>
```

**Parameters**:
- `server`: Running CommServer instance

**Throws**:
- `Error` if server fails to stop cleanly

---

## Peer Instance Management

### createPeerInstance(name, email, storageDir, commServerUrl)

**Description**: Initializes an isolated peer instance with all subsystems

**Signature**:
```javascript
async function createPeerInstance(
  name: string,
  email: string,
  storageDir: string,
  commServerUrl: string
): Promise<PeerInstance>
```

**Parameters**:
- `name`: Instance name (e.g., "alice")
- `email`: Instance email (e.g., "alice@test.local")
- `storageDir`: Unique storage directory path
- `commServerUrl`: WebSocket URL of CommServer (e.g., "ws://localhost:26001")

**Returns**: Initialized PeerInstance object with:
```javascript
{
  name: string,
  email: string,
  personId: SHA256IdHash<Person>,
  instanceId: SHA256IdHash<Instance>,
  oneInstance: One,
  storageDir: string
}
```

**Throws**:
- `Error` if initialization fails
- `Error` if storage directory conflicts
- `Error` if CommServer connection fails

**Example**:
```javascript
const alice = await createPeerInstance(
  'alice',
  'alice@test.local',
  '/tmp/test/alice',
  'ws://localhost:26001'
);
```

---

### shutdownPeerInstance(peer)

**Description**: Cleanly shuts down a peer instance

**Signature**:
```javascript
async function shutdownPeerInstance(
  peer: PeerInstance
): Promise<void>
```

**Parameters**:
- `peer`: PeerInstance to shutdown

**Behavior**:
- Disconnects from CommServer
- Closes storage connections
- Releases all resources

---

## Connection Management

### establishConnection(initiator, recipient)

**Description**: Establishes P2P connection between two peers using invitation pattern

**Signature**:
```javascript
async function establishConnection(
  initiator: PeerInstance,
  recipient: PeerInstance
): Promise<void>
```

**Parameters**:
- `initiator`: Peer creating the invitation
- `recipient`: Peer accepting the invitation

**Behavior**:
1. Initiator creates invitation
2. Recipient accepts invitation
3. Waits for pairing success
4. Establishes trust (trustPairingKeys)
5. Waits for connection to be fully established

**Throws**:
- `Error` if invitation creation fails
- `Error` if connection times out (10 seconds)

**Example**:
```javascript
await establishConnection(alice, bob);
// Alice and Bob are now connected and trust each other
```

---

### waitForConnection(peer, remotePersonId, timeoutMs = 10000)

**Description**: Waits for a remote peer to appear in contacts list

**Signature**:
```javascript
async function waitForConnection(
  peer: PeerInstance,
  remotePersonId: SHA256IdHash<Person>,
  timeoutMs: number = 10000
): Promise<void>
```

**Parameters**:
- `peer`: Local peer instance
- `remotePersonId`: Expected remote peer ID
- `timeoutMs`: Maximum wait time in milliseconds

**Throws**:
- `Error` if timeout reached before connection established

---

## Group Management

### createGroupWithAttestation(creator, memberPersonIds, groupName)

**Description**: Creates group object with attestation certificate

**Signature**:
```javascript
async function createGroupWithAttestation(
  creator: PeerInstance,
  memberPersonIds: Array<SHA256IdHash<Person>>,
  groupName: string
): Promise<GroupInfo>
```

**Parameters**:
- `creator`: Peer instance creating the group
- `memberPersonIds`: Array of all member Person IDs (including creator)
- `groupName`: Human-readable group name

**Returns**: GroupInfo object:
```javascript
{
  hashGroupHash: SHA256Hash,
  groupIdHash: SHA256IdHash,
  certificateHash: SHA256Hash,
  signatureHash: SHA256Hash,
  licenseHash: SHA256Hash
}
```

**Behavior**:
1. Creates HashGroup with members
2. Creates Group referencing HashGroup
3. Creates AffirmationCertificate signed by creator
4. Grants access rights to all members for all objects
5. Returns hashes for verification

**Throws**:
- `Error` if group creation fails
- `Error` if certificate creation fails
- `Error` if access grant fails

**Example**:
```javascript
const group = await createGroupWithAttestation(
  alice,
  [alice.personId, bob.personId, charlie.personId],
  'Test Group'
);
```

---

### waitForGroupSync(peer, groupIdHash, timeoutMs = 15000)

**Description**: Waits for group object to be synced to peer via CHUM

**Signature**:
```javascript
async function waitForGroupSync(
  peer: PeerInstance,
  groupIdHash: SHA256IdHash,
  timeoutMs: number = 15000
): Promise<void>
```

**Parameters**:
- `peer`: Peer instance that should receive the group
- `groupIdHash`: Group ID to wait for
- `timeoutMs`: Maximum wait time in milliseconds

**Throws**:
- `Error` if timeout reached before group arrives
- `Error` if group arrives but fails validation

---

## Group Chat Management

### createGroupChat(creator, groupIdHash, participantPersonIds)

**Description**: Creates group chat topic and channel for creator

**Signature**:
```javascript
async function createGroupChat(
  creator: PeerInstance,
  groupIdHash: SHA256IdHash,
  participantPersonIds: Array<SHA256IdHash<Person>>
): Promise<TopicInfo>
```

**Parameters**:
- `creator`: Peer instance creating the topic
- `groupIdHash`: Associated group object
- `participantPersonIds`: All participants (for access rights)

**Returns**: TopicInfo object:
```javascript
{
  topicId: SHA256IdHash,
  channelId: SHA256IdHash
}
```

**Behavior**:
1. Creates Topic associated with group
2. Creates Channel for creator
3. Grants access rights to all participants
4. Returns topic and channel IDs

---

### joinGroupChat(peer, topicId)

**Description**: Peer joins existing group chat by creating their channel

**Signature**:
```javascript
async function joinGroupChat(
  peer: PeerInstance,
  topicId: SHA256IdHash
): Promise<ChannelInfo>
```

**Parameters**:
- `peer`: Peer instance joining the chat
- `topicId`: Existing topic ID

**Returns**: ChannelInfo object:
```javascript
{
  channelId: SHA256IdHash
}
```

**Behavior**:
1. Enters topic room
2. Creates channel for peer
3. Returns channel ID

---

### sendMessage(peer, topicId, content)

**Description**: Sends a message to group chat

**Signature**:
```javascript
async function sendMessage(
  peer: PeerInstance,
  topicId: SHA256IdHash,
  content: string
): Promise<MessageInfo>
```

**Parameters**:
- `peer`: Sending peer instance
- `topicId`: Topic to send message to
- `content`: Message text

**Returns**: MessageInfo object:
```javascript
{
  messageHash: SHA256Hash,
  timestamp: number
}
```

**Behavior**:
1. Enters topic room
2. Sends message to peer's own channel
3. Returns message hash and timestamp

---

### retrieveMessages(peer, topicId)

**Description**: Retrieves all messages from group chat

**Signature**:
```javascript
async function retrieveMessages(
  peer: PeerInstance,
  topicId: SHA256IdHash
): Promise<Array<Message>>
```

**Parameters**:
- `peer`: Peer instance retrieving messages
- `topicId`: Topic to retrieve from

**Returns**: Array of Message objects:
```javascript
{
  content: string,
  sender: SHA256IdHash<Person>,
  timestamp: number,
  hash: SHA256Hash
}
```

**Behavior**:
1. Enters topic room
2. Retrieves messages from all channels
3. Returns aggregated message list

---

### waitForMessage(peer, topicId, expectedContent, timeoutMs = 10000)

**Description**: Waits for specific message to arrive via CHUM sync

**Signature**:
```javascript
async function waitForMessage(
  peer: PeerInstance,
  topicId: SHA256IdHash,
  expectedContent: string,
  timeoutMs: number = 10000
): Promise<Message>
```

**Parameters**:
- `peer`: Peer waiting for message
- `topicId`: Topic to monitor
- `expectedContent`: Expected message content
- `timeoutMs`: Maximum wait time in milliseconds

**Returns**: Matching Message object

**Throws**:
- `Error` if timeout reached before message arrives

---

## Utility Functions

### waitForCondition(checkFn, timeoutMs = 10000, pollIntervalMs = 500)

**Description**: Generic polling wait helper

**Signature**:
```javascript
async function waitForCondition(
  checkFn: () => Promise<boolean>,
  timeoutMs: number = 10000,
  pollIntervalMs: number = 500
): Promise<void>
```

**Parameters**:
- `checkFn`: Async function returning true when condition met
- `timeoutMs`: Maximum wait time in milliseconds
- `pollIntervalMs`: Interval between checks in milliseconds

**Throws**:
- `Error` if timeout reached before condition met

**Example**:
```javascript
await waitForCondition(async () => {
  const group = await getObject(groupIdHash);
  return group !== null;
}, 15000);
```

---

### cleanupStorage(storageDir)

**Description**: Recursively removes storage directory

**Signature**:
```javascript
async function cleanupStorage(
  storageDir: string
): Promise<void>
```

**Parameters**:
- `storageDir`: Root directory to remove

**Behavior**:
- Recursively removes all files and subdirectories
- Silently succeeds if directory doesn't exist

---

## Test Validation Functions

### validateGroupDistribution(alice, bob, charlie, groupIdHash)

**Description**: Validates test objective 1 - group object distribution

**Signature**:
```javascript
async function validateGroupDistribution(
  alice: PeerInstance,
  bob: PeerInstance,
  charlie: PeerInstance,
  groupIdHash: SHA256IdHash
): Promise<boolean>
```

**Returns**: `true` if all validations pass

**Validations**:
1. Alice has group object
2. Bob has group object
3. Charlie has group object
4. All three have identical group content

**Throws**:
- `Error` with details if any validation fails

---

### validateGroupChat(alice, bob, charlie, topicId, messageContent)

**Description**: Validates test objective 2 - group chat communication

**Signature**:
```javascript
async function validateGroupChat(
  alice: PeerInstance,
  bob: PeerInstance,
  charlie: PeerInstance,
  topicId: SHA256IdHash,
  messageContent: string
): Promise<boolean>
```

**Returns**: `true` if all validations pass

**Validations**:
1. All three peers have access to topic
2. All three peers created channels
3. Alice received message with correct content
4. Bob received message with correct content
5. Message content is identical for all recipients

**Throws**:
- `Error` with details if any validation fails

---

## Type Definitions

```typescript
type SHA256Hash = string;  // Branded type
type SHA256IdHash<T> = string;  // Branded type with generic

interface PeerInstance {
  name: string;
  email: string;
  personId: SHA256IdHash<Person>;
  instanceId: SHA256IdHash<Instance>;
  oneInstance: One;
  storageDir: string;
}

interface GroupInfo {
  hashGroupHash: SHA256Hash;
  groupIdHash: SHA256IdHash;
  certificateHash: SHA256Hash;
  signatureHash: SHA256Hash;
  licenseHash: SHA256Hash;
}

interface TopicInfo {
  topicId: SHA256IdHash;
  channelId: SHA256IdHash;
}

interface ChannelInfo {
  channelId: SHA256IdHash;
}

interface MessageInfo {
  messageHash: SHA256Hash;
  timestamp: number;
}

interface Message {
  content: string;
  sender: SHA256IdHash<Person>;
  timestamp: number;
  hash: SHA256Hash;
}
```

---

## Error Handling Contract

All async functions follow these error handling conventions:

1. **Throw on failure**: Never return error codes, always throw exceptions
2. **Descriptive messages**: Include context in error messages
3. **No silent failures**: All errors propagate to caller
4. **Cleanup guarantee**: Use try-finally to ensure cleanup runs

**Example**:
```javascript
async function someOperation() {
  let resource = null;
  try {
    resource = await acquireResource();
    await performOperation(resource);
  } finally {
    if (resource) {
      await releaseResource(resource);
    }
  }
}
```

---

## Timeout Contracts

All wait operations have timeout parameters with defaults:

| Operation | Default Timeout | Rationale |
|-----------|----------------|-----------|
| Connection establishment | 10 seconds | P2P handshake |
| Group synchronization | 15 seconds | CHUM object sync |
| Message synchronization | 10 seconds | CHUM message sync |
| Total test execution | 60 seconds | Complete test flow |

Timeouts are configurable but defaults should work on standard hardware.

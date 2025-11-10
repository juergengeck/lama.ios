# Data Model: Group Chat Attestation Test

**Date**: 2025-10-29
**Feature**: Group Chat Attestation Test
**Phase**: 1 - Design

## Overview

This document defines the data entities involved in the group chat attestation test. The test validates distribution of group objects with attestation certificates and group chat functionality across isolated peer instances.

---

## Core Entities

### Peer Instance

**Description**: Represents an independent participant in the distributed system with complete isolation

**Attributes**:
- `name`: String - Human-readable identifier (e.g., "alice", "bob", "charlie")
- `email`: String - Email address for instance identity (e.g., "alice@test.local")
- `storageDir`: String - Unique file system path for isolated storage
- `port`: Number - WebSocket port for CommServer connection
- `personId`: SHA256IdHash<Person> - Cryptographic identity in distributed system
- `instanceId`: SHA256IdHash<Instance> - Instance identifier
- `oneInstance`: One - API interface to one.models functionality

**Relationships**:
- Connected to CommServer via WebSocket
- Has P2P connections to other Peer Instances
- Owns Person object representing identity
- Contains all subsystems (one.core, one.models, connection.core, trust.core, chat.core)

**State Transitions**:
1. Uninitialized → Initialized (after initInstance)
2. Initialized → Connected (after CommServer connection)
3. Connected → Paired (after P2P pairing with another peer)
4. Any state → Shutdown (cleanup)

**Validation Rules**:
- Name must be unique across test
- Email must be valid email format
- Storage directory must not exist or be empty at initialization
- Port must be available and not conflicting

---

### Communication Server

**Description**: Message routing infrastructure enabling P2P connections between peer instances

**Attributes**:
- `host`: String - Bind address (e.g., "localhost")
- `port`: Number - WebSocket server port (e.g., 26001)
- `url`: String - WebSocket URL for client connections (ws://localhost:26001)
- `server`: CommunicationServer - Server instance

**Relationships**:
- Routes messages between connected Peer Instances
- Required for all P2P communication

**State Transitions**:
1. Stopped → Running (after start())
2. Running → Stopped (after stop())

**Validation Rules**:
- Must be started before any peer instances connect
- Must be stopped after all peers disconnect
- Port must be available

---

### Peer Connection

**Description**: Bidirectional trust relationship between two peer instances

**Attributes**:
- `localPersonId`: SHA256IdHash<Person> - Local peer identity
- `remotePersonId`: SHA256IdHash<Person> - Remote peer identity
- `localInstanceId`: SHA256IdHash<Instance> - Local instance ID
- `remoteInstanceId`: SHA256IdHash<Instance> - Remote instance ID
- `token`: String - Pairing token
- `invitation`: String - Invitation string for connection establishment

**Relationships**:
- Links two Peer Instances
- Enables trust validation for certificates
- Required for CHUM object synchronization

**State Transitions**:
1. Pending → Establishing (invitation created)
2. Establishing → Connected (invitation accepted)
3. Connected → Trusted (trustPairingKeys called)

**Validation Rules**:
- Each peer pair can have at most one connection
- Connection must be bidirectional (both peers see each other)
- Trust must be established for certificate validation

---

### HashGroup

**Description**: Immutable group membership container

**Attributes**:
- `$type$`: "HashGroup" - Object type identifier
- `members`: Array<SHA256IdHash<Person>> - List of member identities
- `hash`: SHA256Hash - Content hash of the object

**Relationships**:
- Referenced by Group object
- Contains Person IDs for all group members

**Validation Rules**:
- Must contain at least 2 members
- Member list is immutable (use new HashGroup for changes)
- All members must be valid Person IDs

---

### Group

**Description**: Versioned group entity with metadata

**Attributes**:
- `$type$`: "Group" - Object type identifier
- `name`: String - Human-readable group name
- `hashGroup`: SHA256Hash - Reference to HashGroup object
- `idHash`: SHA256IdHash - Versioned object identity hash

**Relationships**:
- References HashGroup for membership
- Protected by AffirmationCertificate
- Contains Topic for group chat
- Validated by object filter at each peer

**State Transitions**:
1. Created → Attested (certificate created)
2. Attested → Distributed (access rights granted)
3. Distributed → Synced (CHUM delivers to all peers)

**Validation Rules**:
- Name must be non-empty
- hashGroup must reference valid HashGroup
- Must have valid AffirmationCertificate from trusted person
- Blocked by object filter without certificate

---

### AffirmationCertificate

**Description**: Cryptographic attestation authorizing group access

**Attributes**:
- `$type$`: "AffirmationCertificate" - Certificate type
- `data`: SHA256IdHash - Group ID being affirmed
- `issuer`: SHA256IdHash<Person> - Person who created certificate
- `hash`: SHA256Hash - Certificate object hash
- `signature`: SHA256Hash - Cryptographic signature hash
- `license`: SHA256Hash - License object hash

**Relationships**:
- Created by group creator (issuer)
- Affirms specific Group object
- Validated by TrustedKeysManager
- Required for Group object acceptance

**Validation Rules**:
- Issuer must be trusted by recipient peer
- Signature must be valid for Group ID
- Certificate, signature, and license must all have access rights granted

---

### Topic

**Description**: Multi-party conversation container

**Attributes**:
- `id`: SHA256IdHash - Topic identity
- `groupId`: SHA256IdHash - Associated Group object
- `channels`: Array<SHA256IdHash> - Channel IDs for all participants

**Relationships**:
- Bound to Group object
- Contains multiple Channels (one per participant)
- Aggregates messages from all channels

**Validation Rules**:
- Must be associated with valid Group
- Each group member creates one Channel
- Topic ID is shared across all participants

---

### Channel

**Description**: Single participant's message stream within a topic

**Attributes**:
- `id`: SHA256IdHash - Channel identity
- `topicId`: SHA256IdHash - Parent topic
- `owner`: SHA256IdHash<Person> - Channel creator/owner
- `messages`: Array<Message> - Ordered message list

**Relationships**:
- Owned by single Peer Instance (owner)
- Belongs to one Topic
- Contains Messages from owner only

**Validation Rules**:
- Owner can only write to their own channel
- All group members can read from all channels
- Messages are append-only

---

### Message

**Description**: Single chat message within a channel

**Attributes**:
- `content`: String - Message text
- `sender`: SHA256IdHash<Person> - Message author
- `timestamp`: Number - Message creation time
- `hash`: SHA256Hash - Message object hash

**Relationships**:
- Contained in one Channel
- Authored by channel owner
- Part of Topic conversation

**Validation Rules**:
- Content must be non-empty
- Sender must match channel owner
- Timestamp must be monotonic within channel

---

## Entity Lifecycle

### Test Execution Flow

```
1. CommServer
   Created → Running → Stopped

2. Peer Instances (Alice, Bob, Charlie)
   Uninitialized → Initialized → Connected → Paired → Shutdown

3. Peer Connections
   Alice ↔ Bob: Pending → Establishing → Connected → Trusted
   Alice ↔ Charlie: Pending → Establishing → Connected → Trusted

4. Group Objects
   HashGroup: Created → Stored
   Group: Created → Attested → Distributed → Synced (to all peers)

5. Certificates
   AffirmationCertificate: Created → Access Granted → Validated (by Bob/Charlie)

6. Group Chat
   Topic: Created (Alice) → Access Granted → Synced (to Bob/Charlie)
   Channel (Alice): Created
   Channel (Bob): Created (after receiving Topic)
   Channel (Charlie): Created (after receiving Topic)

7. Messages
   Message (Charlie): Created → Sent to Channel → Synced → Retrieved (by Alice/Bob)
```

---

## Data Flow Diagrams

### Certificate Distribution Flow

```
Alice                          Bob                           Charlie
  |                            |                             |
  | 1. Create HashGroup        |                             |
  | 2. Create Group            |                             |
  | 3. Create Certificate      |                             |
  | 4. Grant Access Rights     |                             |
  |                            |                             |
  |-------- CHUM Sync -------->|                             |
  |                            | 5. Receive HashGroup        |
  |                            | 6. Receive Group            |
  |                            | 7. Validate Certificate     |
  |                            | 8. Accept Group             |
  |                            |                             |
  |-------------- CHUM Sync ------------------>|
  |                            |               | 9. Receive HashGroup
  |                            |               | 10. Receive Group
  |                            |               | 11. Validate Certificate
  |                            |               | 12. Accept Group
```

### Group Chat Message Flow

```
Alice                          Bob                           Charlie
  |                            |                             |
  | 1. Create Topic            |                             |
  | 2. Create Channel (Alice)  |                             |
  | 3. Grant Access            |                             |
  |                            |                             |
  |-------- CHUM Sync -------->|                             |
  |                            | 4. Receive Topic            |
  |                            | 5. Create Channel (Bob)     |
  |                            |                             |
  |-------------- CHUM Sync ------------------>|
  |                            |               | 6. Receive Topic
  |                            |               | 7. Create Channel (Charlie)
  |                            |               | 8. Send Message
  |                            |               |
  |<------------ CHUM Sync --------------------|
  | 9. Receive Message         |               |
  |                            |               |
  |<------- CHUM Sync ---------|               |
  |                            | 10. Receive Message         |
```

---

## Test Validation Points

### Test Objective 1: Group Object Distribution

**Entities Validated**:
- HashGroup: Stored by Alice, synced to Bob and Charlie
- Group: Stored by Alice, synced to Bob and Charlie
- AffirmationCertificate: Created by Alice, synced and validated by Bob and Charlie

**Validation Criteria**:
1. Alice has Group object in local storage
2. Bob has Group object in local storage after CHUM sync
3. Charlie has Group object in local storage after CHUM sync
4. All three peers have identical Group content (same idHash)
5. Bob and Charlie's object filters validated certificate before accepting

### Test Objective 2: Group Chat Communication

**Entities Validated**:
- Topic: Created by Alice, synced to Bob and Charlie
- Channel (Alice): Created and accessible
- Channel (Bob): Created after receiving Topic
- Channel (Charlie): Created after receiving Topic
- Message: Sent by Charlie, received by Alice and Bob

**Validation Criteria**:
1. Alice, Bob, and Charlie all have access to same Topic (by ID)
2. Each peer created their own Channel
3. Charlie's message exists in Charlie's channel
4. Alice can retrieve Charlie's message from Topic
5. Bob can retrieve Charlie's message from Topic
6. Message content is identical for all readers

---

## Storage Considerations

### Temporary Storage Layout

```
/tmp/test-group-chat-attestation-{timestamp}/
├── alice/
│   ├── instances/
│   │   └── alice/
│   │       ├── objects/          # Group, HashGroup, Certificate, Topic, Channels
│   │       ├── keys/             # Alice's cryptographic keys
│   │       └── metadata/         # Instance metadata
│   └── ...
├── bob/
│   ├── instances/
│   │   └── bob/
│   │       ├── objects/          # Synced Group, created Channel
│   │       └── ...
│   └── ...
└── charlie/
    ├── instances/
    │   └── charlie/
    │       ├── objects/          # Synced Group, created Channel, sent Message
    │       └── ...
    └── ...
```

### Cleanup Requirements

All storage directories must be removed after test completion (success or failure) to prevent:
- Disk space exhaustion
- Conflicts with subsequent test runs
- Orphaned test data

---

## Summary

The data model represents a distributed system with three isolated peer instances that:
1. Establish P2P connections and mutual trust
2. Share a Group object protected by attestation certificate
3. Exchange messages via group chat with Topic/Channel architecture

All entities follow one.core's object model with cryptographic hashing, versioning, and access control. The test validates that CHUM protocol correctly synchronizes objects across peers when access rights are granted and certificates are validated.

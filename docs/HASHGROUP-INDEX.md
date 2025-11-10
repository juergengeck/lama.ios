# HashGroup Documentation Index

This directory contains comprehensive documentation on HashGroup objects used throughout the LAMA codebase for group management and access control.

---

## Quick Navigation

### Primary Documents

1. **[HASHGROUP-OBJECTS.md](./HASHGROUP-OBJECTS.md)** - Main reference (13 KB, 425 lines)
   - Type definitions and schema
   - Instantiation patterns
   - CHUM transfer and serialization
   - Security model with attestation
   - Complete example workflows
   - Design notes and patterns

2. **[HASHGROUP-CODE-REFERENCES.md](./HASHGROUP-CODE-REFERENCES.md)** - Detailed code locations (15 KB, 492 lines)
   - Exact line numbers for all implementations
   - Code snippets from each file
   - File-by-file breakdown
   - Method signatures with examples
   - Storage patterns and interfaces

---

## Key Findings

### What is HashGroup?

HashGroup is a ONE.core object type that represents **a set of people (Person IDs)** used for:
- Group-based access control
- Topic membership management
- Cryptographic attestation of group membership
- CHUM synchronization filtering

### Core Characteristics

- **Content-Addressed**: Identity = SHA256 hash of members array
- **Unversioned**: Immutable once created
- **Deterministic**: Same members = same hash (enables deduplication)
- **Generic**: Can hold any type of IDs, defaults to Person IDs

### Type Signature

```typescript
interface HashGroup<T extends OneVersionedObjectTypes | OneIdObjectTypes = Person> {
    $type$: 'HashGroup';
    members: Array<SHA256IdHash<T>>;
}
```

---

## Where HashGroups Are Created

### 1. **TopicGroupManager** (Primary Usage)
   - **File**: `/chat.core/models/TopicGroupManager.ts`
   - **Methods**: 
     - `getOrCreateConversationGroup()` - Create group for topic
     - `createGroupTopic()` - Full group chat setup
     - `addParticipantsToTopic()` - Add members to existing group
   - **Lines**: 156-660

### 2. **GroupModel** (ONE.models Wrapper)
   - **File**: `/packages/one.models/src/models/Leute/GroupModel.ts`
   - **Methods**:
     - `constructWithNewGroup()` - Create empty group
     - `saveAndLoad()` - Update group with new members
   - **Lines**: 156-323

### 3. **TopicModel** (Integration Point)
   - **File**: `/packages/one.models/src/models/Chat/TopicModel.ts`
   - **Methods**:
     - `addGroupToTopic()` - Link group to topic
   - **Lines**: 167-184

---

## How HashGroups Are Serialized for CHUM

### Serialization Process

1. **HashGroup Creation** (Unversioned)
   ```typescript
   const hashGroup = {
       $type$: 'HashGroup',
       members: [personId1, personId2, ...]  // Array of SHA256IdHash values
   };
   const result = await storeUnversionedObject(hashGroup);
   // Returns: { hash: SHA256Hash<HashGroup>, obj: HashGroup }
   ```

2. **Group Creation** (Versioned)
   ```typescript
   const group = {
       $type$: 'Group',
       name: 'conversation-xyz',
       hashGroup: storedHashGroup.hash  // Reference to HashGroup
   };
   const result = await storeVersionedObject(group);
   // Returns: { idHash: SHA256IdHash<Group>, hash: SHA256Hash<Group>, ... }
   ```

3. **Microdata Format**
   - Members stored as array of strings (hash values)
   - NOT stored as object references
   - Content-addressable based on members array
   - HTML microdata: `<span itemprop="members">hash1,hash2,...</span>`

4. **CHUM Export** (What gets sent to peers)
   - HashGroup object (microdata)
   - Group object (versioned, with microdata)
   - AffirmationCertificate (cryptographic signature)
   - Access/IdAccess objects (permission grants)

5. **CHUM Import** (What we accept from peers)
   - Validate Group has AffirmationCertificate
   - Verify certificate from trusted person
   - Check we're a member of the group
   - Create local channels if needed

---

## Storage Results

### storeUnversionedObject() - HashGroup
```typescript
{
    hash: SHA256Hash<HashGroup>,  // Content-addressed hash
    obj: HashGroup,                // The object itself
    // ... metadata
}
```

### storeVersionedObject() - Group
```typescript
{
    idHash: SHA256IdHash<Group>,   // Identifies ALL versions of this group
    hash: SHA256Hash<Group>,        // Current version hash
    obj: Group,                     // The object
    versionHash: SHA256Hash<...>,   // Version node for tracking
    // ... metadata
}
```

---

## CHUM Synchronization Filters

### Import Filter (What We Accept)
```typescript
createImportFilter(): async (hash, type) => boolean {
    if (type === 'HashGroup') {
        // Validate cryptographic certificate from trusted person
        // Note: Certificate affirms the HashGroup hash, not the Group
        const affirmedBy = await trust.affirmedBy(hash);
        return affirmedBy.some(affirmerId =>
            trustedPeople.includes(affirmerId) &&
            await trust.isAffirmedBy(hash, affirmerId)
        );
    }
    if (type === 'Access' || type === 'IdAccess') {
        return false;  // Security: block permission objects
    }
    return true;
}
```

### Why HashGroup, Not Group?

**Group objects cannot flow freely via CHUM** because they contain references to HashGroup objects. If we filtered at the Group level:
- Group would be blocked without certificate
- But Group.hashGroup reference would fail to resolve
- Recipients wouldn't have the actual member list

**The correct approach:**
1. HashGroup (unversioned) - Filter with AffirmationCertificate validation
2. Group (versioned) - Flows freely, references HashGroup by hash
3. Certificate validates the HashGroup hash, ensuring member list integrity

---

## Security Model

### Attestation with Cryptographic Certificates

When creating a group chat:
1. Create HashGroup with all participants
2. Create AffirmationCertificate that cryptographically signs the HashGroup hash
3. Share the certificate along with the group
4. Receiving peers validate the certificate before accepting

```typescript
const certResult = await leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: hashGroupHash },  // Sign the HashGroup
    ownerPersonId
);
```

### Trust Model

- **Only trusted peers** (known Person objects) can receive groups
- **Certificate validation** ensures groups come from who they claim
- **Group objects** NOT shared via CHUM (privacy-preserving)
- **Access control** via Access/IdAccess objects determines visibility
- **Immutable members**: Never modify, create new HashGroup instead

---

## Complete Creation Flow

### Example: Creating a Group Chat

```typescript
// 1. Collect participants
const participants = [ownerPersonId, aiPersonId, ...otherPersonIds];

// 2. Create HashGroup (unversioned)
const hashGroup = { $type$: 'HashGroup', members: participants };
const storedHashGroup = await storeUnversionedObject(hashGroup);

// 3. Create Group (versioned, references HashGroup)
const group = {
    $type$: 'Group',
    name: 'conversation-topic-xyz',
    hashGroup: storedHashGroup.hash
};
const storedGroup = await storeVersionedObject(group);

// 4. Create AffirmationCertificate (certifies the HashGroup, not the Group)
const certResult = await leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: storedHashGroup.hash },  // CRITICAL: Certify HashGroup hash
    ownerPersonId
);

// 5. Grant access to all participants
await createAccess([
    { object: storedHashGroup.hash, person: participants, mode: SET_ACCESS_MODE.ADD },
    { id: storedGroup.idHash, person: participants, mode: SET_ACCESS_MODE.ADD },
    { object: certResult.certificate.hash, person: participants, mode: SET_ACCESS_MODE.ADD },
    { object: certResult.signature.hash, person: participants, mode: SET_ACCESS_MODE.ADD },
    { object: certResult.license.hash, person: participants, mode: SET_ACCESS_MODE.ADD }
]);

// 6. Create topic and channels
const topic = await topicModel.createGroupTopic(topicName, topicId, ownerPersonId);
await topicModel.addGroupToTopic(storedGroup.idHash, topic);

// 7. When peers receive this via CHUM:
//    - HashGroup arrives with certificate (via import filter validation)
//    - Group arrives (flows freely, references HashGroup)
//    - Peers validate certificate against HashGroup hash
//    - Peers load HashGroup to check if they're members
//    - Peers create their own channels for the topic
//    - Peers grant group access to their channels
```

---

## File Organization

### Source Files Referenced

```
/packages/one.core/src/
├── recipes.ts                              [Type & Recipe definition]

/packages/one.models/src/
├── models/Leute/GroupModel.ts              [GroupModel class]
└── models/Chat/TopicModel.ts               [Topic integration]

/chat.core/
└── models/TopicGroupManager.ts             [PRIMARY: Group management]

/test/integration/
└── 003-group-chat-attestation-test/
    └── test-group-chat-attestation.js      [Integration test]
```

---

## Key Design Patterns

### Immutability Pattern
Never modify a HashGroup. To add members:
```typescript
const newHashGroup = {
    $type$: 'HashGroup',
    members: [...currentMembers, newPersonId]  // New array
};
```

### Versioning Pattern
- HashGroup: Unversioned (content-addressed)
- Group: Versioned (tracks changes via version maps)
- Members stored separately to enable version chains

### Reference Pattern
Group stores reference to HashGroup hash (not the object):
```typescript
const group = {
    $type$: 'Group',
    hashGroup: storedHashGroup.hash,  // String reference, not object
    name: groupName
};
```

### Attestation Pattern
Sign HashGroup hash to enable peer verification:
```typescript
await leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: hashGroupHash },  // What we're signing
    ownerPersonId
);
```

---

## Common Pitfalls

1. **Modifying HashGroup in place** - Always create new HashGroup
2. **Storing HashGroup in Group as object** - Use hash reference only
3. **Forgetting to grant access** - Grant access after storing objects
4. **Missing attestation** - Peers won't accept groups without certificate
5. **Not validating membership** - Check `members` array before using group
6. **Hash vs IdHash confusion** - Remember: HashGroup = hash (unversioned), Group = idHash (versioned)

---

## Related Documentation

- **HASHGROUP-OBJECTS.md** - Comprehensive technical reference
- **HASHGROUP-CODE-REFERENCES.md** - Detailed code locations and snippets
- **/ARCHITECTURE.md** - Overall system architecture
- **/chat.core/CLAUDE.md** - chat.core development guidelines
- **/packages/one.core/CLAUDE.md** - one.core documentation

---

## Testing

Integration test for group chat with attestation:
- **File**: `/test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js`
- **Coverage**: Multi-peer group creation, certificate distribution, member verification
- **Peers**: Alice, Bob, Charlie (test instances)
- **Protocol**: CHUM via local CommServer

---

## Summary

HashGroups are immutable, content-addressable sets of Person IDs used for:
1. Defining group membership
2. Group-based access control
3. Cryptographically attesting group validity
4. Enabling secure CHUM synchronization of groups

They form the foundation of LAMA's group chat system, where Group objects (versioned) reference HashGroup objects (unversioned), enabling version tracking while maintaining deterministic identity of the member set.


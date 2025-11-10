# HashGroup Objects in LAMA Codebase

## Overview

HashGroup is a core ONE.core object type used for managing groups of people (Person IDs). They are content-addressable objects (identified by SHA256 hash of their members) and are used throughout the LAMA system for access control and group management.

---

## 1. HashGroup Type Definition

### Location
- **Type Definition**: `/Users/gecko/src/lama/packages/one.core/src/recipes.ts`
- **TypeScript Interface**: `/Users/gecko/src/lama/packages/one.models/src/models/Leute/GroupModel.ts`

### Type Signature
```typescript
export interface HashGroup<T extends OneVersionedObjectTypes | OneIdObjectTypes = Person> {
    $type$: 'HashGroup';
    members: Array<SHA256IdHash<T>>;  // Array of member IDs (default: Person IDs)
}
```

### Key Characteristics
- **Unversioned**: HashGroup objects are stored as unversioned objects (content-addressed)
- **Identity**: The identity of a HashGroup is its SHA256 hash of the members array
- **Generic**: Parameterizable for different member types (defaults to Person)
- **Content-Addressable**: Same members = same hash (deterministic)

---

## 2. Recipe Definition (Storage Format)

### Location
`/Users/gecko/src/lama/packages/one.core/src/recipes.ts`

### Recipe Specification
```typescript
{
    $type$: 'Recipe',
    name: 'HashGroup',
    rule: [
        {
            // Members array - SHA256IdHash values stored as strings (not references)
            // These are part of the HashGroup's content-addressable hash
            itemprop: 'members',
            itemtype: {
                type: 'array',
                item: {
                    type: 'string'  // Hash values as data, not referenceToId
                }
            }
        }
    ]
}
```

### Microdata Format
```html
<span itemprop="item" itemscope itemtype="//refin.io/HashGroup">
  <span itemprop="members">${member-id-hash-1},${member-id-hash-2},...,${member-id-hash-n}</span>
</span>
```

---

## 3. HashGroup Instantiation

### Pattern 1: Manual Creation with Storage

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 177-183)

```typescript
// 1. Create HashGroup object
const hashGroup = {
    $type$: 'HashGroup' as const,
    members: participants  // Array of SHA256IdHash<Person>
};

// 2. Store as unversioned object
const storedHashGroup: any = await this.storageDeps.storeUnversionedObject(hashGroup);

// Returns: { hash: SHA256Hash<HashGroup>, ... }
if (!storedHashGroup || !storedHashGroup.hash) {
    throw new Error(`storeUnversionedObject failed for HashGroup`);
}
```

### Pattern 2: Creating from Empty Members

**Location**: `/Users/gecko/src/lama/packages/one.models/src/models/Leute/GroupModel.ts` (lines 156-161)

```typescript
// Create empty HashGroup for calculating Group idHash
const emptyHashGroup: HashGroup<Person> = {
    $type$: 'HashGroup',
    members: []
};

const hashGroupResult = await storeUnversionedObject(emptyHashGroup);
// hashGroupResult.hash = SHA256 hash of empty members array
```

### Pattern 3: Adding Members (Update)

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 361-366)

```typescript
// 1. Load existing HashGroup to get current members
const hashGroupResult = await this.storageDeps.getObject(existingGroup.hashGroup);
const currentMembers: any = hashGroupResult.members || [];

// 2. Create NEW HashGroup with added member
const newHashGroup = {
    $type$: 'HashGroup' as const,
    members: [...currentMembers, personId]  // Immutable - create new array
};

// 3. Store new version
const storedHashGroup: any = await this.storageDeps.storeUnversionedObject(newHashGroup);
```

---

## 4. Group Object (Uses HashGroup)

### Type Definition
```typescript
export interface Group {
    $type$: 'Group';
    name: string;                        // Internal/display name
    hashGroup: SHA256Hash<HashGroup>;   // Reference to HashGroup hash
}
```

### Creation Pattern

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 190-195)

```typescript
// 2. Create Group referencing the HashGroup
const group = {
    $type$: 'Group' as const,
    name: groupName,
    hashGroup: storedHashGroup.hash  // Reference to HashGroup's hash
};

// Store Group as VERSIONED object (tracks versions by idHash)
const storedGroup: any = await this.storageDeps.storeVersionedObject(group);

// Returns: {
//   idHash: SHA256IdHash<Group>,  // ID of this group
//   hash: SHA256Hash<Group>,       // Current version hash
//   obj: Group,                    // Stored object
//   versionHash: ...               // Version tracking
// }
```

---

## 5. CHUM Transfer (Synchronization)

### Object Filter for Outbound CHUM

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 62-73)

```typescript
createObjectFilter(): (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string) => Promise<boolean> {
    return async (hash, type): Promise<boolean> => {
        if (type === 'Group') {
            const allowed = this.allowedGroups.has(hash as SHA256IdHash<any>);
            return allowed;  // Only share Groups we created
        }
        
        // Allow all other object types
        return true;
    };
}
```

### What Gets Serialized for CHUM

When a HashGroup is synced via CHUM, the following are serialized:

1. **HashGroup Object** (unversioned)
   - Serialized as microdata
   - Members stored as array of strings (hash values)
   - Hash: SHA256 of microdata
   - NO version tracking (unversioned)

2. **Group Object** (versioned)
   - Serialized as microdata
   - Contains reference to HashGroup hash
   - Tracks versions via version maps
   - Version map stores: `timestamp,planHash,objectHash`

3. **Access/IdAccess Objects**
   - Control who can see the Group
   - Reference the Group's idHash
   - Allow group-based permission grants

### Attestation for Trust

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 544-552)

```typescript
// Create AffirmationCertificate for the HashGroup
const certResult = await this.oneCore.leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: hashGroupHash },  // Cryptographically sign the HashGroup hash
    this.oneCore.ownerId
);

// Returns: { certificate: {...}, signature: {...}, license: {...} }
// All three objects are shared for cryptographic verification
```

### Import Filter for Inbound CHUM

**Location**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts` (lines 81-134)

```typescript
createImportFilter(): (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string) => Promise<boolean> {
    return async (hash, type): Promise<boolean> => {
        if (type === 'Group') {
            // Validate Groups have cryptographic certificates from trusted people
            const affirmedBy = await trust.affirmedBy(hash);
            
            for (const affirmerId of affirmedBy) {
                if (trustedPeople.includes(affirmerId)) {
                    const isAffirmed = await trust.isAffirmedBy(hash, affirmerId);
                    if (isAffirmed) {
                        return true;  // Accept from trusted source
                    }
                }
            }
            
            return false;  // Reject unknown sources
        }
        
        // Block Access/IdAccess by default (security)
        if (type === 'Access' || type === 'IdAccess') {
            return false;
        }
        
        return true;
    };
}
```

---

## 6. TopicGroupManager Usage

### Main File
`/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts`

### Key Methods

#### A. Creating a Group for a Topic
```typescript
async getOrCreateConversationGroup(topicId, aiPersonId = null): Promise<SHA256IdHash<Group>>
```

**Flow**:
1. Creates HashGroup with participants (line 178)
2. Stores HashGroup unversioned (line 183)
3. Creates Group referencing HashGroup (line 191)
4. Stores Group versioned (line 200)
5. Caches groupIdHash locally
6. Adds HashGroup to allowedGroups for CHUM export

#### B. Adding Participants to Existing Group
```typescript
async addParticipantsToTopic(topicId, participants): Promise<void>
```

**Flow**:
1. Get existing Group by idHash
2. Load HashGroup from Group.hashGroup reference
3. Create NEW HashGroup with added members (lines 762-765)
4. Store new HashGroup unversioned
5. Create new Group version pointing to new HashGroup
6. Store new Group version
7. Update cache with new idHash
8. Grant access to new participants

#### C. Handling Received Groups from Peers
```typescript
async handleReceivedGroup(groupIdHash, group): Promise<void>
```

**Flow**:
1. Check if we're a member (by loading HashGroup and checking members array)
2. Cache the group
3. Create our own channel for the topic
4. Grant group access to our channel
5. Create local topic reference if needed

---

## 7. Storage Results Structure

### `storeUnversionedObject()` Return Value (HashGroup)
```typescript
{
    hash: SHA256Hash<HashGroup>,  // SHA256 of the microdata
    obj: HashGroup,                // The stored object
    // ... other metadata
}
```

### `storeVersionedObject()` Return Value (Group)
```typescript
{
    idHash: SHA256IdHash<Group>,     // ID of this group (from name + hashGroup)
    hash: SHA256Hash<Group>,          // Current version hash
    obj: Group,                       // The stored object
    versionHash: SHA256Hash<...>,    // Version node hash (for tracking)
    // ... other metadata
}
```

---

## 8. Complete Example Flow

### Creating a Group Chat

```typescript
// 1. Define participants
const participants = [
    ownerPersonId,      // Node owner
    aiPersonId,         // AI assistant
    ...otherPersonIds   // Other humans
];

// 2. Create HashGroup (unversioned)
const hashGroup = {
    $type$: 'HashGroup',
    members: participants
};
const storedHashGroup = await storeUnversionedObject(hashGroup);
// Returns: { hash: "abc123...", obj: HashGroup }

// 3. Create Group (versioned, references HashGroup)
const group = {
    $type$: 'Group',
    name: 'conversation-topic-xyz',
    hashGroup: storedHashGroup.hash  // Link to HashGroup
};
const storedGroup = await storeVersionedObject(group);
// Returns: { idHash: "def456...", hash: "xyz789...", obj: Group }

// 4. Create AffirmationCertificate (cryptographic signature)
const certResult = await leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: storedHashGroup.hash },
    ownerPersonId
);

// 5. Grant access to all participants
await createAccess([
    {
        id: storedHashGroup.hash,        // Grant access to HashGroup
        person: participants,
        mode: SET_ACCESS_MODE.ADD
    },
    {
        id: storedGroup.idHash,          // Grant access to Group
        person: participants,
        mode: SET_ACCESS_MODE.ADD
    },
    {
        object: certResult.certificate.hash,  // Grant access to certificate
        person: participants,
        mode: SET_ACCESS_MODE.ADD
    }
]);

// 6. During CHUM sync:
// - HashGroup is shared (added to allowedGroups)
// - Group is shared (Access objects control visibility)
// - Certificates are shared (for trust verification)
// - Receiving peer validates certificate before accepting
```

---

## 9. Key Files Summary

| File | Purpose | Key Content |
|------|---------|-------------|
| `/packages/one.core/src/recipes.ts` | Type & Recipe definition | HashGroup interface, recipe rule |
| `/packages/one.models/src/models/Leute/GroupModel.ts` | ONE.models group wrapper | Model for managing group lifecycle |
| `/chat.core/models/TopicGroupManager.ts` | Chat group management | Creation, updates, CHUM sync, attestation |
| `/packages/one.models/src/models/Chat/TopicModel.ts` | Topic management | Integration with topics and access control |
| `/test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js` | Integration test | Multi-peer group chat with attestation |

---

## 10. Important Design Notes

### Content-Addressable Identity
- HashGroup hash = SHA256 of members array
- Same members = same hash (deterministic)
- Enables deduplication and verification

### Versioning Strategy
- **HashGroup**: Unversioned (immutable once created)
- **Group**: Versioned (tracks name changes, member updates via new HashGroups)
- Members are stored separately to enable version chains

### Security Model
- Attestation certificates cryptographically sign HashGroup hashes
- Import filter validates certificates from trusted peers
- Only peers in trust network can receive groups
- Group objects themselves NOT shared via CHUM (privacy)
- Only Access/IdAccess objects determine visibility

### Immutability Pattern
- Never modify existing HashGroup
- Create new HashGroup with updated members
- Create new Group version pointing to new HashGroup
- Old versions remain in version map history


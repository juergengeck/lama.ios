# HashGroup - Detailed Code References

This document provides specific line numbers and code snippets for all HashGroup-related functionality.

---

## Type Definition

### one.core/src/recipes.ts

**Lines 1-50**: Module declaration for type merging
```typescript
declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        HashGroup: HashGroup<any>;
        // ...
    }
}
```

**HashGroup Interface Definition**:
```typescript
export interface HashGroup<T extends OneVersionedObjectTypes | OneIdObjectTypes = Person> {
    $type$: 'HashGroup';
    members: Array<SHA256IdHash<T>>;
}
```

**Recipe Definition** (approximately line ~1500+):
```typescript
{
    $type$: 'Recipe',
    name: 'HashGroup',
    rule: [
        {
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

---

## GroupModel (one.models)

**File**: `/Users/gecko/src/lama/packages/one.models/src/models/Leute/GroupModel.ts`

### Type Imports (Lines 1-19)
```typescript
import type {BLOB, Group, HashGroup, Person} from '@refinio/one.core/lib/recipes.js';
import {storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {storeVersionedObject} from '@refinio/one.core/lib/storage-versioned-objects.js';
import {calculateHashOfObj, calculateIdHashOfObj} from '@refinio/one.core/lib/util/object.js';
```

### Empty HashGroup Creation (Lines 156-161)
```typescript
public static async constructWithNewGroup(groupName?: string): Promise<GroupModel> {
    // Create empty HashGroup
    const emptyHashGroup: HashGroup<Person> = {
        $type$: 'HashGroup',
        members: []
    };
    const hashGroupResult = await storeUnversionedObject(emptyHashGroup);
```

### Updating HashGroup (Lines 310-323)
```typescript
// Create new HashGroup with updated members
const newHashGroup: HashGroup<Person> = {
    $type$: 'HashGroup',
    members: this.persons
};
const hashGroupResult = await storeUnversionedObject(newHashGroup);

// Update Group to reference new HashGroup
const groupResult = await storeVersionedObject({
    $type$: 'Group',
    $versionHash$: (this.group as any).$versionHash$,
    name: this.internalGroupName,
    hashGroup: hashGroupResult.hash
});
```

### Loading HashGroup Members (Lines 381-383)
```typescript
// Resolve HashGroup to get members
const hashGroup = await getObject(group.hashGroup);
this.persons = [...hashGroup.members];  // Copy to keep original safe
```

---

## TopicGroupManager (chat.core)

**File**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts`

### Creating Conversation Groups

#### Method: `getOrCreateConversationGroup()` (Lines 156-228)

**HashGroup Creation** (Lines 177-183):
```typescript
// 1. Create HashGroup with members
const hashGroup = {
    $type$: 'HashGroup' as const,
    members: participants
};
console.log(`[TopicGroupManager] 🔍 About to store HashGroup with ${participants.length} members`);
const storedHashGroup: any = await this.storageDeps.storeUnversionedObject(hashGroup as any);
```

**Group Creation** (Lines 190-200):
```typescript
// 2. Create Group referencing the HashGroup
const group = {
    $type$: 'Group' as const,
    name: groupName,
    hashGroup: storedHashGroup.hash
};

console.log(`[TopicGroupManager] 🔍 About to store Group:`, JSON.stringify(group, null, 2));

// Store the group
const storedGroup: any = await this.storageDeps.storeVersionedObject(group as any);
```

**Adding to Allowed Groups** (Lines 213-215):
```typescript
// Cache the group and add HashGroup to allowed list (for CHUM sync)
this.conversationGroups.set(topicId, groupIdHash);
this.allowedGroups.add(hashGroupHash);
```

#### Method: `createGroupTopic()` (Lines 467-660)

**HashGroup with Participants** (Lines 505-510):
```typescript
// 1. Create HashGroup with members
const hashGroup = {
    $type$: 'HashGroup' as const,
    members: participantIds  // All participants including node owner, AIs, other contacts
};
console.log(`[TopicGroupManager] 🔍 About to store HashGroup with ${participantIds.length} members`);
const storedHashGroup: any = await this.storageDeps.storeUnversionedObject(hashGroup as any);
```

**Attestation Certificate** (Lines 544-552):
```typescript
// Create an AffirmationCertificate for the HashGroup (cryptographic attestation of validity)
// This creates: License + Certificate + Signature (all unversioned objects)
const certResult = await this.oneCore.leuteModel.trust.certify(
    'AffirmationCertificate',
    { data: hashGroupHash },
    this.oneCore.ownerId
);
console.log(`[TopicGroupManager] ✅ Created AffirmationCertificate ${String(certResult.certificate.hash).substring(0, 8)} for HashGroup ${String(hashGroupHash).substring(0, 8)}`);
```

**Access Grants** (Lines 555-586):
```typescript
// Grant access to all objects - CHUM will sync based on new access rights
await this.storageDeps.createAccess([
    {
        id: storedHashGroup.hash,
        person: participantIds,
        group: [],
        mode: SET_ACCESS_MODE.ADD
    },
    {
        id: groupIdHash,
        person: participantIds,
        group: [],
        mode: SET_ACCESS_MODE.ADD
    },
    // ... certificate access ...
]);
```

### Updating Groups with New Participants

#### Method: `addParticipantsToTopic()` (Lines 666-807)

**Loading Existing Group** (Lines 737-746):
```typescript
// 1. Load existing Group
const result: any = await this.storageDeps.getObjectByIdHash(groupIdHash);
const existingGroup: any = result.obj;

if (!existingGroup) {
    throw new Error(`Group ${String(groupIdHash).substring(0, 8)} not found`);
}

// 2. Load existing HashGroup to get current members
const hashGroupResult: any = await this.storageDeps.getObject(existingGroup.hashGroup);
const currentMembers: any = hashGroupResult.members || [];
```

**Creating New HashGroup** (Lines 763-768):
```typescript
// 3. Create new HashGroup with added members
const newHashGroup = {
    $type$: 'HashGroup' as const,
    members: [...currentMembers, ...newMembers]
};
const storedHashGroup: any = await this.storageDeps.storeUnversionedObject(newHashGroup as any);
```

**Updating Group Version** (Lines 770-778):
```typescript
// 4. Create new Group version pointing to new HashGroup
const updatedGroup = {
    $type$: 'Group' as const,
    $versionHash$: existingGroup.$versionHash$,  // Link to previous version
    name: existingGroup.name,
    hashGroup: storedHashGroup.hash
};

console.log(`[TopicGroupManager] Storing UPDATED group with ${[...currentMembers, ...newMembers].length} participants`);
const storedGroup: any = await this.storageDeps.storeVersionedObject(updatedGroup as any);
```

### CHUM Object Filtering

#### Method: `createObjectFilter()` (Lines 62-73)
```typescript
/**
 * Create an outbound objectFilter for CHUM sync (what we SEND to peers)
 * Simple allowlist: only share Groups we created
 */
createObjectFilter(): (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string) => Promise<boolean> {
    return async (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string): Promise<boolean> => {
        if (type === 'Group') {
            const allowed = this.allowedGroups.has(hash as SHA256IdHash<any>);
            console.log(`[TopicGroupManager] objectFilter: ${allowed ? '✅ Allow' : '❌ Block'} Group ${String(hash).substring(0, 8)} (outbound)`);
            return allowed;
        }

        // Allow all other object types (Access/IdAccess handled by ONE.core defaults)
        return true;
    };
}
```

#### Method: `createImportFilter()` (Lines 81-134)
```typescript
/**
 * Create an inbound importFilter for CHUM sync (what we ACCEPT from peers)
 * Validates Groups have cryptographic certificates from trusted people
 */
createImportFilter(): (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string) => Promise<boolean> {
    return async (hash: SHA256Hash<any> | SHA256IdHash<any>, type: string): Promise<boolean> => {
        if (type === 'Group') {
            try {
                console.log(`[TopicGroupManager] importFilter: Validating Group certificate for ${String(hash).substring(0, 8)}`);

                // Get list of people we trust (ourselves + people we've paired with)
                const knownPeople = await this.oneCore.leuteModel.others();
                const myId = await this.oneCore.leuteModel.myMainIdentity();
                const trustedPeople = [myId, ...knownPeople];

                // Check if this Group is affirmed by any trusted person using the certificate system
                const trust = this.oneCore.leuteModel.trust;

                // Get all affirmation certificates for this Group
                const affirmedBy = await trust.affirmedBy(hash as SHA256Hash<any>);

                if (affirmedBy.length === 0) {
                    console.log(`[TopicGroupManager] ❌ No AffirmationCertificate found for Group ${String(hash).substring(0, 8)}`);
                    return false;
                }

                // Check if any of the affirmers are trusted
                for (const affirmerId of affirmedBy) {
                    if (trustedPeople.includes(affirmerId)) {
                        const isAffirmed = await trust.isAffirmedBy(hash as SHA256Hash<any>, affirmerId);
                        if (isAffirmed) {
                            console.log(`[TopicGroupManager] ✅ Valid AffirmationCertificate for Group ${String(hash).substring(0, 8)} by trusted person ${String(affirmerId).substring(0, 8)}`);
                            return true;
                        }
                    } else {
                        console.log(`[TopicGroupManager] ⚠️  Certificate from unknown person ${String(affirmerId).substring(0, 8)}`);
                    }
                }

                console.log(`[TopicGroupManager] ❌ No valid trusted certificate for Group ${String(hash).substring(0, 8)}`);
                return false;
            } catch (error) {
                console.error(`[TopicGroupManager] Error validating Group certificate:`, error);
                return false;
            }
        }

        // Block Access/IdAccess by default (security - these control permissions)
        if (type === 'Access' || type === 'IdAccess') {
            console.log(`[TopicGroupManager] importFilter: ❌ Block ${type} (security policy)`);
            return false;
        }

        // Allow all other object types
        return true;
    };
}
```

### Receiving Groups from Peers

#### Method: `handleReceivedGroup()` (Lines 980-1056)

**Member Verification** (Lines 999-1009):
```typescript
// Load the HashGroup to get members
const hashGroupResult: any = await this.storageDeps.getObject(group.hashGroup);
const members: any = hashGroupResult.members || [];

// Check if we're a member of this group
const isMember = members.some((m: any) => String(m) === String(this.oneCore.ownerId));

if (!isMember) {
    console.log(`[TopicGroupManager] Not a member of group ${group.name}`);
    return;
}
```

**Channel Creation** (Lines 1020-1023):
```typescript
// Create our owned channel
await this.oneCore.channelManager.createChannel(topicId, this.oneCore.ownerId);
```

---

## TopicModel Integration

**File**: `/Users/gecko/src/lama/packages/one.models/src/models/Chat/TopicModel.ts`

### Adding Group to Topic (Lines 167-184)
```typescript
/**
 * Share the given topic with the desired group.
 * @param groupIdHash
 * @param topic
 */
public async addGroupToTopic(groupIdHash: SHA256IdHash<Group>, topic: Topic): Promise<void> {
    await createAccess([
        {
            id: topic.channel,
            person: [],
            group: [groupIdHash],
            mode: SET_ACCESS_MODE.ADD
        }
    ]);
    await createAccess([
        {
            object: await calculateHashOfObj(topic),
            person: [],
            group: [groupIdHash],
            mode: SET_ACCESS_MODE.ADD
        }
    ]);
}
```

---

## Integration Test

**File**: `/Users/gecko/src/lama/test/integration/003-group-chat-attestation-test/test-group-chat-attestation.js`

**Lines 1-14**: Test Overview
```javascript
/**
 * Group Chat Attestation Test
 *
 * Integration test that validates:
 * 1. Group object distribution with attestation certificates
 * 2. Group chat communication across multiple peers
 *
 * Test creates three isolated peer instances (Alice, Bob, Charlie) that:
 * - Communicate through a local CommServer
 * - Establish P2P connections
 * - Share an attested group object
 * - Exchange messages in a group chat
 */
```

---

## Storage Dependencies Interface

**File**: `/Users/gecko/src/lama/chat.core/models/TopicGroupManager.ts`

**Lines 20-29**: Storage Interface Definition
```typescript
export interface TopicGroupManagerStorageDeps {
  storeVersionedObject: (obj: any) => Promise<any>;
  storeUnversionedObject: (obj: any) => Promise<any>;
  getObjectByIdHash: (idHash: SHA256IdHash<any>) => Promise<any>;
  getObject: (hash: SHA256Hash<any>) => Promise<any>;
  getAllOfType: (type: string) => Promise<any[]>;
  createAccess: (accessRequests: any[]) => Promise<any>;
  calculateIdHashOfObj: (obj: any) => Promise<SHA256IdHash<any>>;
  calculateHashOfObj: (obj: any) => Promise<SHA256Hash<any>>;
}
```

---

## Important Constants and Patterns

### Immutable Member Array Updates
```typescript
// WRONG: Mutating the array
const newMembers = hashGroup.members;
newMembers.push(personId);

// RIGHT: Creating new array
const newMembers = [...currentMembers, personId];
```

### Hash References
```typescript
// HashGroup is stored as unversioned
const storedHashGroup = await storeUnversionedObject(hashGroup);
const hashGroupHash = storedHashGroup.hash;  // SHA256Hash<HashGroup>

// Group stores reference to HashGroup hash (not object)
const group = {
    $type$: 'Group',
    hashGroup: hashGroupHash,  // Reference, not the object
    name: groupName
};
```

### Access Control Pattern
```typescript
// Grant access to HashGroup itself
await createAccess([{
    id: hashGroupHash,
    person: participantIds,
    mode: SET_ACCESS_MODE.ADD
}]);

// Grant access to Group
await createAccess([{
    id: groupIdHash,
    person: participantIds,
    mode: SET_ACCESS_MODE.ADD
}]);
```

---

## Key Implementation Details

### Content-Addressable Hash Computation
- HashGroup hash = SHA256(microdata representation)
- Members stored as comma-separated string array in microdata
- Same members = deterministic hash (enables deduplication)

### Version Chain for Groups
- Group is versioned (tracks changes)
- HashGroup is unversioned (immutable, content-addressed)
- When members change, new HashGroup is created
- Group points to new HashGroup via `hashGroup` property
- Old Group versions remain in version map

### CHUM Serialization
```typescript
// What gets serialized for CHUM:
1. HashGroup object (microdata)
   - Members: array of hash strings
   
2. Group object (versioned, microdata)
   - name: string
   - hashGroup: hash string (reference)
   
3. AffirmationCertificate (cryptographic proof)
   - Signature of HashGroup hash
   - License for the signature
   
4. Access/IdAccess (permission objects)
   - Person-based: specific people
   - Group-based: whole group gets access
```


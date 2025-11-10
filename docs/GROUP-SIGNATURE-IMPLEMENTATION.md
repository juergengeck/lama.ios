# Group Signature Implementation

## Overview

Groups are validated during CHUM synchronization using cryptographic signatures. The validation answers two key questions:
1. **Do I trust the signer?**
2. **Is this the Group they meant to attest to?**

## Implementation

### 1. Creating a Group with Signature (Alice creates Group)

When Alice creates a Group for a topic with Bob and Charlie:

```typescript
// Create the Group via TopicGroupManager
const { topicId, groupIdHash } = await createGroupTopic(topicId, participantIds);

// Sign the Group with Alice's private key
const { sign } = await import('@refinio/one.models/lib/misc/Signature.js');
const signatureResult = await sign(groupIdHash, alicePersonId);

// Grant access to Group and Signature for all participants
await createAccess([
  {
    id: groupIdHash,
    person: [alice, bob, charlie],
    group: [],
    mode: SET_ACCESS_MODE.ADD
  },
  {
    object: signatureResult.hash,  // Signature object
    person: [alice, bob, charlie],
    group: [],
    mode: SET_ACCESS_MODE.ADD
  }
]);
```

**Result**:
- Group object created
- Signature object created attesting to the Group
- Both objects accessible to all participants via createAccess

### 2. Receiving a Group (Bob receives Group from Alice)

When Bob receives the Group via CHUM, the `objectFilter` validates:

```typescript
const objectFilter = async (hash, type) => {
  if (type === 'Group') {
    // Get all signatures for this Group
    const signatures = await getSignatures(hash);

    if (signatures.length === 0) {
      return false;  // No attestation
    }

    // Get Group members
    const group = await getIdObject(hash);
    const hashGroup = await getIdObject(group.hashGroup);
    const groupMembers = hashGroup.hashes;

    for (const signature of signatures) {
      // TRUST CHECK: Is the signer a Group member?
      // (In this implementation, Group membership implies trust)
      const isTrusted = groupMembers.includes(signature.issuer);

      if (!isTrusted) continue;

      // CRYPTOGRAPHIC VALIDATION: Verify signature
      const profile = await leuteModel.getMainProfile(signature.issuer);
      const matchedKey = verifySignatureWithMultipleHexKeys(
        profile.signKeys,
        signature
      );

      if (matchedKey) {
        return true;  // Valid signature from trusted member
      }
    }

    return false;  // No valid trusted signature
  }

  return true;  // Allow other object types
};
```

## Trust Models

### Current Implementation: Group Membership = Trust

```typescript
const isTrusted = groupMembers.includes(signature.issuer);
```

**Rationale**: If someone is in the Group, I trust their attestation of the Group's validity.

### Alternative Trust Models

#### 1. TrustKeysCertificate-based Trust

```typescript
const isTrusted = await hasTrustCertificate(signature.issuer, myPersonId);
```

Check if I have explicitly created a TrustKeysCertificate for the signer.

#### 2. Trusted Contacts

```typescript
const myContacts = await leuteModel.others();
const isTrusted = myContacts.some(c => c.personId === signature.issuer);
```

Trust anyone in my contacts list.

#### 3. Chain of Trust

```typescript
const isTrusted = await hasTransitiveTrust(signature.issuer, myPersonId);
```

Trust people who are trusted by people I trust.

## Security Properties

### What the Signature Proves

1. **Authenticity**: The signer has the private key corresponding to their public key
2. **Integrity**: The Group hash hasn't been tampered with
3. **Non-repudiation**: The signer cannot deny creating the signature

### What the Signature Does NOT Prove

1. **Authorization**: It doesn't prove the signer had "permission" to create the Group
2. **Timeliness**: It doesn't prove when the signature was created
3. **Freshness**: It doesn't prove the Group is still valid

### Attack Scenarios Prevented

1. **Malicious Group Injection**: Cannot inject a Group without a valid signature
2. **Group Tampering**: Cannot modify Group members without invalidating signature
3. **Impersonation**: Cannot forge a signature without the private key

### Attack Scenarios NOT Prevented

1. **Replay**: A signature remains valid even if Group membership changes
2. **Time-of-check/time-of-use**: Group might be modified after validation
3. **Collusion**: Multiple Group members could collude to create unwanted Groups

## ONE.core Integration

### Access Control Flow

```
┌─────────────────────────────────────────────────────────────┐
│ CHUM Sync Process                                           │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│ 1. determineAccessibleHashes(remotePersonId)               │
│    ├─ Find Access/IdAccess objects granting access        │
│    ├─ Find Groups containing remotePersonId               │
│    └─ Call objectFilter for each Group                    │
│                                                             │
│ 2. objectFilter(groupHash, 'Group')                        │
│    ├─ Get signatures for Group                            │
│    ├─ Validate trust in signer                            │
│    └─ Verify cryptographic signature                      │
│                                                             │
│ 3. If objectFilter returns true:                           │
│    └─ Group is shared via CHUM                            │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Key Functions

- `createAccess()` - Grant access to objects (ONE.core)
- `sign()` - Create cryptographic signature (ONE.models)
- `getSignatures()` - Get signatures for an object (ONE.models)
- `verifySignatureWithMultipleHexKeys()` - Verify signature (ONE.models)
- `objectFilter` - Additional validation layer (ONE.models config)

## File Locations

- **Implementation**: `test-group-chat-instance.js:73-134` (objectFilter)
- **Signature Creation**: `test-group-chat-instance.js:330-353` (/create-group-certificates endpoint)
- **Signature Utilities**: `packages/one.models/src/misc/Signature.ts`
- **Signature Recipe**: `packages/one.models/src/recipes/SignatureRecipes.ts`
- **Access Control**: `packages/one.core/src/access.ts`

## Testing

The group chat test validates:
1. Alice creates Group with signature
2. Bob and Charlie receive Group via CHUM
3. objectFilter validates signature before accepting Group
4. Messages can be sent/received in the Group

Run test:
```bash
node test-group-chat.js
```

Expected output:
```
[alice] ✅ Created signature XXXXXXXX for Group YYYYYYYY
[alice] ✅ Group and Signature access granted to 3 participants
[bob] objectFilter: Validating Group signature for YYYYYYYY
[bob] ✅ Valid Group signature by trusted member ZZZZZZZZ
```

## Future Enhancements

1. **Signature Revocation**: Add mechanism to revoke signatures
2. **Timestamp Attestation**: Include timestamp in signature for freshness
3. **Multi-sig**: Require signatures from multiple Group members
4. **Trust Certificates**: Integrate with TrustedKeysManager for explicit trust
5. **Signature Policies**: Define policies for which signatures are acceptable

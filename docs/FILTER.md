# CHUM Object Filtering System

## Overview

The CHUM (Content-Hash Update Mechanism) synchronization protocol supports bidirectional object filtering to control what data is shared between peers. This document describes the two-way filtering architecture that enables secure, selective data synchronization.

## Architecture

### Two-Way Filtering

**1. Outbound Filtering (`objectFilter`)**
- **Purpose**: Controls what objects we SEND to peers
- **Use Case**: Selective sharing of sensitive data (Groups, Access policies)
- **Location**: CHUM Exporter (packages/one.core/src/chum-exporter-service.ts)

**2. Inbound Filtering (`importFilter`)**
- **Purpose**: Controls what objects we ACCEPT from peers
- **Use Case**: Defense against malicious data injection
- **Location**: CHUM Importer (packages/one.core/src/chum-importer-exporterclient.ts)

## Default Behavior

### Without Custom Filters

**Outbound (objectFilter = undefined):**
- Group objects: NOT shared
- Access/IdAccess objects: NOT shared
- All other objects: Shared normally

**Inbound (importFilter = undefined):**
- Group objects: REJECTED
- Access/IdAccess objects: REJECTED
- All other objects: Accepted normally

This default behavior prevents unauthorized access policy modification and maintains security.

### With Custom Filters

When filters are provided, they completely override the default behavior for their respective direction.

## Implementation

### one.core Layer

Provides the filtering mechanism:

```typescript
// chum-sync.ts
export interface ChumSyncOptions {
    // ... other options
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
    importFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
}
```

**Exporter (chum-exporter-service.ts):**
```typescript
private async getAccessibleRoots(): Promise<string> {
    const result = JSON.stringify(
        await getAccessibleRootHashes(this.remotePersonId, this.objectFilter)
    );
    return result;
}
```

**Importer (chum-importer-exporterclient.ts):**
```typescript
// In fetchObject()
if (this.importFilter) {
    const allowed = await this.importFilter(hash, obj.$type$);
    if (!allowed) {
        throw createError('CIEC-FO3', {obj, reason: 'importFilter rejected'});
    }
} else {
    // Default: reject Access, IdAccess, Group
    if (REJECTED_TYPES.has(obj.$type$)) {
        throw createError('CIEC-FO3', {obj});
    }
}
```

### one.models Layer

Passes filters through to CHUM protocol:

```typescript
// ConnectionsModel.ts
export type ConnectionsModelConfiguration = {
    // ... other config

    // Outbound: What we send to peers
    objectFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;

    // Inbound: What we accept from peers
    importFilter?: (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean>;
};
```

**Usage:**
```typescript
await startChumProtocol(
    conn,
    localPersonId,
    localInstanceId,
    remotePersonId,
    remoteInstanceId,
    initiatedLocally,
    connectionRoutesGroupName,
    this.onProtocolStart,
    this.config.noImport,
    this.config.noExport,
    this.config.objectFilter,   // Outbound filter
    this.config.importFilter    // Inbound filter
);
```

### Application Layer (chat.core)

**TopicGroupManager** provides both filters for group chat:

```typescript
// chat.core/models/TopicGroupManager.ts
export class TopicGroupManager {
  private allowedGroups: Set<SHA256IdHash<any>>; // Simple allowlist

  /**
   * Outbound filter: Simple allowlist of Groups we created
   */
  createObjectFilter(): (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean> {
    return async (hash, type) => {
      if (type === 'Group') {
        return this.allowedGroups.has(hash as SHA256IdHash<any>);
      }
      return true; // Allow other types
    };
  }

  /**
   * Inbound filter: Validate AffirmationCertificates from trusted people
   */
  createImportFilter(): (hash: SHA256Hash | SHA256IdHash, type: string) => Promise<boolean> {
    return async (hash, type) => {
      if (type === 'Group') {
        // Validate certificate signature from trusted person
        const affirmedBy = await trust.affirmedBy(hash);
        // Check if affirmer is trusted and certificate is valid
        return await hasValidCertificateFromTrustedPerson(affirmedBy);
      }
      // Block Access/IdAccess (security - these control permissions)
      if (type === 'Access' || type === 'IdAccess') {
        return false;
      }
      return true;
    };
  }
}
```

**Usage in NodeOneCore:**

```typescript
// Initialize TopicGroupManager BEFORE ConnectionsModel
this.topicGroupManager = new TopicGroupManager(this, storageDeps);

// Wire up both filters
this.connectionsModel = new ConnectionsModel(this.leuteModel, {
  objectFilter: this.topicGroupManager.createObjectFilter(),   // Outbound: allowlist
  importFilter: this.topicGroupManager.createImportFilter()    // Inbound: certificate validation
});
```

## Security Model

### Correct Flow

1. **Share Certificates** via trust.core/one.trust
   - Exchange public keys and signing certificates
   - Establish cryptographic identity

2. **Establish Trust Relationships**
   - Mark certificates as trusted
   - Build trust graph

3. **Configure Filters**
   - Set up validation based on trusted certificates
   - Define acceptance criteria

4. **Secure Synchronization**
   - Objects with valid signatures from trusted parties: Accepted
   - Objects without signatures or from untrusted sources: Rejected

### Why Two Filters?

**objectFilter (Outbound):**
- Privacy: Don't leak sensitive data
- Compliance: Only share what's authorized
- Efficiency: Reduce bandwidth for irrelevant data

**importFilter (Inbound):**
- Security: Prevent malicious injection
- Integrity: Validate authenticity
- Policy enforcement: Ensure data meets requirements

## Example: Group Chat Implementation

### Requirements

Group chat needs secure Group synchronization:
- Share Groups we created with participants
- Only accept Groups with valid cryptographic certificates
- Prevent malicious Group injection

### Lama Architecture (Simplified)

**Key Design Decision**: Split filtering into two responsibilities:

1. **Outbound (objectFilter)**: Simple allowlist - O(1) lookup, no DB queries
2. **Inbound (importFilter)**: Certificate validation - cryptographic security

### Implementation Details

**Group Creation Flow:**

1. **Create Group**: `TopicGroupManager.createGroupTopic()` creates Group + HashGroup
2. **Add to Allowlist**: Group automatically added to `allowedGroups` Set
3. **Create Certificate**: `leuteModel.trust.certify()` creates AffirmationCertificate
4. **Grant Access**: `createAccess()` grants participants access to Group + Certificate

**CHUM Export Flow (Outbound):**

1. **Find Groups**: `determineAccessibleHashes()` finds Groups person has access to
2. **Filter with allowlist**: `objectFilter(groupIdHash)` → simple `Set.has()` check
3. **Add to sync**: Allowed Groups added to `accessibleObjects` map
4. **CHUM sends**: Groups transmitted to peer

**CHUM Import Flow (Inbound):**

1. **Receive Group**: Peer sends Group object
2. **Validate Certificate**: `importFilter(groupIdHash)` checks AffirmationCertificate
3. **Verify Signature**: Certificate must be signed by trusted person
4. **Accept or Reject**: Valid certificate → store, invalid → reject

**Key Code Paths:**

**one.core** (`packages/one.core/src/util/determine-accessible-hashes.ts`):
```typescript
// Find Groups where person is a member (via HashGroup)
const hashGroupsContainingPerson = await getOnlyLatestReferencingObjsHashAndId(person, 'HashGroup');
const groupsContainingPerson = /* find Groups referencing those HashGroups */;

// Filter with objectFilter (simple allowlist check in TopicGroupManager)
const allowedGroups = [];
if (objectFilter) {
    for (const group of groupsContainingPerson) {
        const allowed = await objectFilter(group.idHash, 'Group');  // Set.has() check
        if (allowed) {
            allowedGroups.push(group);
        }
    }
}

// Add filtered Groups to accessible objects
for (const group of allowedGroups) {
    accessibleObjects.set(group.idHash, {
        type: 'versioned',
        hash: group.hash,
        idHash: group.idHash,
        oneType: 'Group'
    });
}

// 4. Process Group's Access/IdAccess objects
for (const group of allowedGroups) {
    // ... add Group's access grants to sync
}
```

**chat.core** (`chat.core/models/TopicGroupManager.ts`):
```typescript
// Outbound: Simple allowlist (fast, no DB queries)
createObjectFilter() {
  return async (hash, type) => {
    if (type === 'Group') {
      return this.allowedGroups.has(hash); // O(1) Set lookup
    }
    return true;
  };
}

// Inbound: Certificate validation (security)
createImportFilter() {
  return async (hash, type) => {
    if (type === 'Group') {
      const trustedPeople = await this.getTrustedPeople();
      const affirmedBy = await this.oneCore.leuteModel.trust.affirmedBy(hash);

      for (const affirmerId of affirmedBy) {
        if (trustedPeople.includes(affirmerId)) {
          const isValid = await this.oneCore.leuteModel.trust.isAffirmedBy(hash, affirmerId);
          if (isValid) return true;
        }
      }
      return false; // No valid certificate
    }

    // Block Access/IdAccess (security)
    if (type === 'Access' || type === 'IdAccess') {
      return false;
    }

    return true;
  };
}
```

**Key Changes (commit b314b7cf):**
- Groups were being filtered but never added to `accessibleObjects` → fixed
- `importFilter` support added to CHUM importer
- Groups now sync properly with certificate validation

## Best Practices

### 1. Use Both Filters for Group Chat

```typescript
// BAD: Only objectFilter (no inbound security)
connectionsModelConfig: {
    objectFilter: topicGroupManager.createObjectFilter()
}

// GOOD: Both filters (defense in depth)
connectionsModelConfig: {
    objectFilter: topicGroupManager.createObjectFilter(),   // Outbound: allowlist
    importFilter: topicGroupManager.createImportFilter()    // Inbound: security
}
```

### 2. Keep Outbound Filter Simple

```typescript
// GOOD: Simple allowlist (fast)
createObjectFilter() {
  return async (hash, type) => {
    if (type === 'Group') {
      return this.allowedGroups.has(hash); // O(1)
    }
    return true;
  };
}

// BAD: Complex validation in outbound filter (unnecessary)
createObjectFilter() {
  return async (hash, type) => {
    if (type === 'Group') {
      // Don't do this - save it for importFilter
      const signatures = await getSignatures(hash);
      return await validateSignatures(signatures);
    }
    return true;
  };
}
```

### 3. Validate Certificates in Inbound Filter

```typescript
// GOOD: Cryptographic validation for inbound
createImportFilter() {
  return async (hash, type) => {
    if (type === 'Group') {
      const affirmedBy = await trust.affirmedBy(hash);
      return await hasValidCertificateFromTrustedPerson(affirmedBy);
    }
    return true;
  };
}
```

### 4. Automatically Track Created Groups

```typescript
// GOOD: Add to allowlist when creating
async createGroupTopic(topicName, topicId, participants) {
  const group = await storeVersionedObject({ $type$: 'Group', ... });
  this.allowedGroups.add(group.idHash);  // Auto-track
  return group;
}

// BAD: Manual tracking (easy to forget)
async createGroupTopic(topicName, topicId, participants) {
  const group = await storeVersionedObject({ $type$: 'Group', ... });
  // Forgot to add to allowedGroups!
  return group;
}
```

### 5. Fail Closed (Block by Default)

```typescript
// GOOD: Explicit validation, fail closed
const importFilter = async (hash, type) => {
    if (type === 'Access' || type === 'IdAccess') {
        return false; // Always block
    }

    if (type === 'Group') {
        // Validate - return false if invalid
        return await hasValidCertificate(hash);
    }

    return true; // Allow other types
};
```

### 6. Log Rejections for Debugging

```typescript
const importFilter = async (hash, type) => {
    if (type === 'Access') {
        console.log(`[importFilter] Rejected ${type} ${hash.substring(0,8)} (security policy)`);
        return false;
    }

    if (type === 'Group') {
        const valid = await validateGroup(hash);
        if (!valid) {
            console.log(`[importFilter] Rejected Group ${hash.substring(0,8)} (invalid signature)`);
        }
        return valid;
    }

    return true;
};
```

## Attack Scenarios

### 1. Malicious Access Policy Injection

**Attack:** Adversary sends Access object granting them permissions

**Defense:**
```typescript
const importFilter = async (hash, type) => {
    // NEVER accept Access/IdAccess from peers
    if (type === 'Access' || type === 'IdAccess') {
        return false;
    }
    return true;
};
```

### 2. Forged Group Objects

**Attack:** Adversary creates fake Group with legitimate members

**Defense:**
```typescript
const importFilter = async (hash, type) => {
    if (type === 'Group') {
        // Require valid cryptographic signature
        const signatures = await getSignatures(hash);
        for (const sig of signatures) {
            // Check: Is signer trusted?
            if (!await isTrusted(sig.issuer)) continue;

            // Check: Is signature valid?
            if (!await verifySignature(sig)) continue;

            return true;
        }
        return false; // No valid signatures
    }
    return true;
};
```

### 3. Replay Attacks

**Attack:** Adversary replays old valid objects

**Defense:** Use timestamps and version tracking in filter logic:
```typescript
const importFilter = async (hash, type) => {
    if (type === 'Group') {
        const group = await getObject(hash);

        // Check if we already have a newer version
        const existing = await getLatestVersion(group.id);
        if (existing && existing.timestamp > group.timestamp) {
            return false; // Reject old version
        }

        return await validateSignatures(hash);
    }
    return true;
};
```

## Testing

### Verify Filters Are Active

```typescript
// Test that objectFilter is called
const objectFilterCalled = [];
const objectFilter = async (hash, type) => {
    objectFilterCalled.push({hash, type});
    return true;
};

// Test that importFilter is called
const importFilterCalled = [];
const importFilter = async (hash, type) => {
    importFilterCalled.push({hash, type});
    return true;
};

// After sync
assert(objectFilterCalled.length > 0, 'objectFilter was called');
assert(importFilterCalled.length > 0, 'importFilter was called');
```

### Verify Rejection Works

```typescript
const importFilter = async (hash, type) => {
    if (type === 'Access') return false;
    return true;
};

// Send Access object
// Verify it's NOT stored on receiving peer
const exists = await objectExists(accessObjectHash);
assert(!exists, 'Access object was rejected');
```

## References

- **one.core**: `packages/one.core/src/chum-sync.ts`
- **one.models**: `packages/one.models/src/models/ConnectionsModel.ts`
- **Protocol**: `packages/one.models/src/misc/ConnectionEstablishment/protocols/Chum.ts`
- **GitHub Issue**: https://github.com/refinio/one.core/issues/86

## Version History

- **v0.6.1-beta-3**: Initial outbound objectFilter support
- **v0.6.1-beta-4**: Added inbound importFilter support

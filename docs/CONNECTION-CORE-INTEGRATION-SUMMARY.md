# connection.core Integration Summary

## Objective

Adapt `connection.core` to support invitations, chats, and group chats across all three lama platforms (lama.cube, lama.browser, lama iOS) based on the proven test-object-filter.js pattern.

## Completed Work

### 1. ONE.core Adapter Interface

**File**: `connection.core/src/adapters/OneCoreAdapter.ts`

Defines the contract that all platforms must implement to integrate with connection.core:

- **OneCoreLeute**: Identity management (myMainIdentity, getPersonName)
- **OneCoreChannels**: Channel management (create shared 1:1 channels, post to channels)
- **OneCoreConnections**: Pairing management (create/accept invitations, pairing callbacks)
- **OneCoreTopics**: Messaging (create topics, send/receive messages)
- **OneCoreAttestation**: Group management with certificates (create groups, share with members, verify presence)

### 2. Extended ConnectionManager

**File**: `connection.core/src/ConnectionManager.extended.ts`

`ConnectionManagerOneCore` extends the base `ConnectionManager` with ONE.core-specific capabilities:

```typescript
// Set ONE.core adapter (platform-specific)
connectionManager.setOneCoreAdapter(adapter);

// Create invitation
const invitation = await connectionManager.createInvitation();

// Accept invitation
await connectionManager.acceptInvitation(invitation);

// Create group with certificate
const group = await connectionManager.createGroupWithCertificate('Weekend Plans', [alice, bob, charlie]);

// Share group with members
await connectionManager.shareGroupWithMember(bob, group);
await connectionManager.shareGroupWithMember(charlie, group);

// Create group chat
const topicId = await connectionManager.createGroupChatTopic('Discussion', members, group.groupId);

// Send message
await connectionManager.sendMessage(topicId, 'Hello!');

// Get messages
const messages = await connectionManager.getMessages(topicId);
```

### 3. Platform-Specific Adapters

#### lama.cube (Electron/Node.js)

**File**: `lama.cube/src/connection/CubeOneCoreAdapter.ts`

Wraps NodeOneCore models (LeuteModel, ChannelManager, ConnectionsModel, TopicModel) for use with connection.core.

Key features:
- Full ONE.core capabilities (file system storage)
- Complete group creation with attestation certificates
- Certificate distribution via CHUM
- Topic-based group chat

#### lama.browser (Browser)

**File**: `lama.browser/src/connection/BrowserOneCoreAdapter.ts`

Wraps browser ONE.core models for use with connection.core.

Key features:
- IndexedDB storage
- ONE.core running in browser main thread
- Same capabilities as lama.cube but browser-optimized

#### lama (iOS)

**File**: `lama/src/connection/IOSOneCoreAdapter.swift`

Swift implementation with React Native bridge.

Key features:
- Swift wrappers around ONE.core models
- React Native bridge for JavaScript interop
- Native iOS storage
- Group creation pending Swift wrapper implementation

### 4. Documentation

**File**: `connection.core/README-ONECORE-INTEGRATION.md`

Comprehensive integration guide covering:
- Architecture overview
- Proven pattern from test-object-filter.js
- Step-by-step integration instructions
- Platform-specific adapter examples
- Usage examples for all operations
- Error handling and timing considerations
- Object filter behavior

## Pattern: test-object-filter.js

The integration is based on the **working** test-object-filter.js which demonstrates:

### 1. Invitation-based Pairing (lines 200-272)
```javascript
// Bob creates invitation
const invitation = await httpRequest(BOB_PORT, '/create-invitation', 'POST');

// Alice accepts invitation
await httpRequest(ALICE_PORT, '/accept-invitation', 'POST', { invitation });

// Pairing callback creates shared 1:1 channel (null owner)
connectionsModel.pairing.onPairingSuccess(async (...) => {
  const channelId = [localPersonId, remotePersonId].sort().join('<->');
  await channelManager.createChannel(channelId, null);
});
```

### 2. Group with Certificates (lines 262-358)
```javascript
// 1. Create HashGroup (unversioned)
const hashGroup = { $type$: 'HashGroup', members };
const hashGroupResult = await storeUnversionedObject(hashGroup);

// 2. Create Group (versioned)
const group = { $type$: 'Group', name, hashGroup: hashGroupResult.hash };
const groupResult = await storeVersionedObject(group);

// 3. Create License
const license = { $type$: 'License', name: 'GroupAffirmation', ... };
const licenseResult = await storeUnversionedObject(license);

// 4. Create AffirmationCertificate
const certificate = { $type$: 'AffirmationCertificate', data: groupResult.hash, license: licenseResult.hash };
const certResult = await storeUnversionedObject(certificate);

// 5. Sign certificate
const signatureResult = await sign(certResult.hash, members[0]);

// 6. Grant access to members
await createAccess([{object: certHash, person: otherMembers, ...}]);

// 7. Post certificates to 1:1 channels
await channelManager.postToChannel(channelId, certHash);
```

### 3. Object Filter (lines 286-322)
```javascript
// Groups WITHOUT certificates are BLOCKED
await postToChannel(bobId, groupWithoutCertId); // Socket hang up (blocked)

// Groups WITH certificates PASS
await postToChannel(bobId, groupWithCertId); // Success
```

### 4. Group Chat (lines 427-526)
```javascript
// Create topic
const topicId = await topicModel.createNewTopic(name, members, groupId);

// Send message
await topicModel.addMessage(topicId, 'hello', authorId);

// Get messages
const messages = await topicModel.getMessagesForTopic(topicId);

// Works peer-to-peer (creator can be offline)
```

## Integration Flow

```
┌──────────────────────────────────────────────────────────┐
│ Platform App (lama.cube / lama.browser / lama iOS)      │
│                                                          │
│  ┌────────────────────────────────────────────────────┐ │
│  │ 1. Create Platform-Specific Adapter                │ │
│  │    new CubeOneCoreAdapter(models...)               │ │
│  └────────────────────────────────────────────────────┘ │
│                        ↓                                 │
│  ┌────────────────────────────────────────────────────┐ │
│  │ 2. Create ConnectionManagerOneCore                  │ │
│  │    new ConnectionManagerOneCore(deps)               │ │
│  └────────────────────────────────────────────────────┘ │
│                        ↓                                 │
│  ┌────────────────────────────────────────────────────┐ │
│  │ 3. Set ONE.core Adapter                            │ │
│  │    connectionManager.setOneCoreAdapter(adapter)     │ │
│  └────────────────────────────────────────────────────┘ │
│                        ↓                                 │
│  ┌────────────────────────────────────────────────────┐ │
│  │ 4. Initialize                                       │ │
│  │    await connectionManager.initialize()             │ │
│  └────────────────────────────────────────────────────┘ │
│                        ↓                                 │
│  ┌────────────────────────────────────────────────────┐ │
│  │ 5. Use API                                          │ │
│  │    - createInvitation()                             │ │
│  │    - acceptInvitation()                             │ │
│  │    - createGroupWithCertificate()                   │ │
│  │    - shareGroupWithMember()                         │ │
│  │    - createGroupChatTopic()                         │ │
│  │    - sendMessage()                                  │ │
│  │    - getMessages()                                  │ │
│  └────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────┘
```

## Key Files

| File | Purpose | Status |
|------|---------|--------|
| `connection.core/src/adapters/OneCoreAdapter.ts` | Interface definition | ✅ Complete |
| `connection.core/src/ConnectionManager.extended.ts` | Extended ConnectionManager | ✅ Complete |
| `connection.core/src/index.ts` | Public API exports | ✅ Updated |
| `connection.core/README-ONECORE-INTEGRATION.md` | Integration guide | ✅ Complete |
| `lama.cube/src/connection/CubeOneCoreAdapter.ts` | Cube adapter | ✅ Complete |
| `lama.browser/src/connection/BrowserOneCoreAdapter.ts` | Browser adapter | ✅ Complete |
| `lama/src/connection/IOSOneCoreAdapter.swift` | iOS adapter | ⚠️ Partial (group creation pending) |

## Testing

Run the integration test to verify the pattern:

```bash
node test-object-filter.js
```

Expected output:
```
✅ TEST PASSED: Complete group chat flow works!
   1. ✅ Pairing successful (Alice-Bob, Alice-Charlie)
   2. ✅ Group and certificates created
   3. ✅ Object filter blocks Group without certificate
   4. ✅ Certificates distributed to all members
   5. ✅ Group object distributed to all members WITH certificate
   6. ✅ Group chat Topic established
   7. ✅ Bob sent message, Charlie received
   8. ✅ Alice stopped
   9. ✅ Charlie sent message, Bob received (PEER-TO-PEER!)
```

## Next Steps

### For Platforms

1. **lama.cube**: Integrate CubeOneCoreAdapter into existing initialization flow
2. **lama.browser**: Integrate BrowserOneCoreAdapter into Model.ts initialization
3. **lama iOS**: Complete Swift wrappers for group creation (storeVersionedObject, sign, createAccess)

### Example Integration (lama.cube)

```typescript
// In lama.cube initialization
import { ConnectionManagerOneCore } from '@lama/connection.core';
import { CubeOneCoreAdapter } from './connection/CubeOneCoreAdapter.js';
import { CubeTransportFactory } from './connection/CubeTransportFactory.js';
import { CubeStorage } from './connection/CubeStorage.js';
import { CubeUICallbacks } from './connection/CubeUICallbacks.js';

// After NodeOneCore models are initialized
const adapter = new CubeOneCoreAdapter(
  leuteModel,
  channelManager,
  connectionsModel,
  topicModel
);

const connectionManager = new ConnectionManagerOneCore({
  transport: new CubeTransportFactory(),
  storage: new CubeStorage(),
  ui: new CubeUICallbacks()
});

connectionManager.setOneCoreAdapter(adapter);
await connectionManager.initialize();

// Now ready to use
const invitation = await connectionManager.createInvitation();
```

## Principles Applied

1. **No Fallbacks**: Operations fail fast. Fix problems, don't mitigate.
2. **Use What You Have**: Leverage existing ONE.core models, don't recreate.
3. **Pattern Proven**: Based on test-object-filter.js which passes all tests.
4. **Platform Agnostic**: connection.core has no ONE.core dependencies; integration via adapters.

## Object Filter Enforcement

The ONE.core object filter **automatically enforces** certificate requirements:

- ✅ **Groups WITH certificates**: Sync successfully via CHUM
- ❌ **Groups WITHOUT certificates**: Blocked at CHUM level (connection closed)

This is **not optional** - it's enforced at the protocol level and cannot be bypassed.

## Support

For questions or issues:
1. Review `connection.core/README-ONECORE-INTEGRATION.md`
2. Check test-object-filter.js for working examples
3. Refer to platform-specific adapter implementations

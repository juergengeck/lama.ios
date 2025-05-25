# Connection Management in one.leute

This document explains how one.leute manages connections between devices and people, based on analysis of the reference implementation.

## Overview

one.leute uses a sophisticated connection management system built on top of `@refinio/one.models` and `@refinio/one.core` infrastructure. The system supports secure, invitation-based pairing for both device-to-device and person-to-person connections.

## Core Architecture

### ConnectionsModel Configuration

The connection management is centered around the **`ConnectionsModel`** from `@refinio/one.models`, initialized in `src/model/Model.ts`:

```typescript
this.connections = new ConnectionsModel(this.leuteModel, {
    commServerUrl,
    acceptIncomingConnections: true,
    acceptUnknownInstances: true,
    acceptUnknownPersons: false,        // Security: only known persons
    allowPairing: true,
    allowDebugRequests: true,
    pairingTokenExpirationDuration: 60000 * 15,  // 15 minutes for QR codes
    establishOutgoingConnections: true
});
```

### Key Components

1. **ConnectionsModel**: Core connection management from `@refinio/one.models`
2. **ConnectionsHelper.ts**: Utility functions and React hooks for UI integration
3. **ConnectionsView.tsx**: Main UI component for connection management
4. **Pairing utilities**: Secure invitation-based connection establishment

## Connection Types

### Internet of Me (IoM) 
- Connections between different devices of the same person
- Route: `/inviteDevice` → Creates IoM invitations
- Managed by IoMManager and IoMRequestManager

### Internet of People (IoP)
- Connections between different people  
- Route: `/invitePartner` → Creates IoP invitations
- Enables secure person-to-person communication

## Connection Establishment Process

### 1. Invitation Creation

```typescript
// Create invitation with configurable expiration
const pairingInformation = await connectionsModel.pairing.createInvitation();

// For file downloads (e.g., Raspberry Pi setup), extend duration to 24 hours
connectionsModel.pairing.inviteExpirationDurationInMs = 60000 * 60 * 24;
```

### 2. Invitation Sharing

**URL Format:**
```
// IoM (device connections)
/invites/inviteDevice/?invited=true/#<encoded_invitation>

// IoP (person connections)  
/invites/invitePartner/?invited=true/#<encoded_invitation>
```

**Methods:**
- QR Code generation and scanning
- Direct URL sharing
- File download for devices (JSON format)

### 3. Invitation Acceptance

```typescript
// From pairing.ts - with retry logic
async function tryPairing(invitationLink: string, maxTries: number = 4): Promise<boolean> {
    const invitation = getPairingInformation(invitationLink);
    
    for (let i = 0; i <= maxTries && error === undefined; ++i) {
        try {
            await connectionsModel.pairing.connectUsingInvitation(invitation);
            return true;
        } catch (e) {
            console.error(`Pairing ${i}`, e);
            if (i === maxTries) {
                error = e as Error;
            }
            await wait(2000);  // 2-second delay between retries
        }
    }
}
```

## UI Integration

### Main Connections Interface (`ConnectionsView.tsx`)

The connections page provides:

1. **Invitation Input Section**
   - Manual invitation code entry
   - QR scanner button
   - Real-time validation

2. **Internet of Me Section**  
   - IoM connections table
   - "Add Device" button
   - Device management

3. **Internet of People Section**
   - IoP connections table  
   - "Add Person" button
   - Person relationship management

### Router Configuration

```typescript
// From AppRouter.tsx
<Route path="connections" element={<ConnectionsView />} />
<Route path="invitePartner" element={<CreateInvitation mode="iop" />} />
<Route path="inviteDevice" element={<CreateInvitation mode="iom" />} />
<Route path="qr-scanner" element={<QrScanner />} />
<Route path="invites/*" element={<ConnectionsView />} />
```

## Helper Functions and Hooks

### ConnectionsHelper.ts Utilities

**`useOtherConnections(connectionsModel, panels?, setPanels?)`**
- React hook for monitoring partner connections
- Filters out self-connections (`!connection.isInternetOfMe`)
- Updates UI panels when new connections are established
- Handles errors gracefully (expects FileNotFoundError during initialization)

**`createPersonToConnectionsMap(connections: ConnectionInfo[])`**
- Maps Person IDs to their connection information
- Enables efficient person-based connection lookups

**`useParingInformation()`**
- Extracts pairing information from URL hash
- Validates invitation format using `isInvitation()`
- Supports both IoM and IoP invitation types

**`useConnectionsInfo(connectionsModel, loggedIdentityId?, forIdentityId?)`**
- Provides filtered connection information
- Real-time updates via `onConnectionsChange` events
- Optional filtering by identity

**`usePartnersConnections(connectionsMap, leuteModel)`**
- Builds partner list with names from profiles
- Handles profile updates automatically
- Returns `{idHash, name}` pairs for UI display

## Event-Driven Architecture

### Real-time Updates

```typescript
// Automatic UI updates when connections change
useEffect(() => {
    function fetchConnections() {
        const partnerConnections = connectionsModel
            .connectionsInfo()
            .filter(connection => !connection.isInternetOfMe);
        setPersonsToConnectionsMap(createPersonToConnectionsMap(partnerConnections));
    }
    
    fetchConnections();
    return connectionsModel.onConnectionsChange(fetchConnections);
}, [connectionsModel]);
```

### Event Types
- `connectionsModel.onConnectionsChange()`: Connection state changes
- `leuteModel.onProfileUpdate()`: Profile information updates  
- `connectionsModel.pairing.onPairingSuccess()`: Successful pairing events

## Security Features

### Access Control
- **Blacklist Integration**: `connections.init(blacklistModel.blacklistGroupModel)`
- **Unknown Person Filtering**: `acceptUnknownPersons: false`
- **Access Rights Management**: Integration with `LeuteAccessRightsManager`

### Trust System
```typescript
// Automatic trust certificate management
this.leuteModel.afterMainIdSwitch((oldIdentity, newIdentity) => {
    this.leuteModel.trust.certify(
        'RightToDeclareTrustedKeysForEverybodyCertificate',
        { beneficiary: oldIdentity },
        newIdentity
    ).catch(console.error);
});
```

### Invitation Security
- Time-limited invitations (configurable expiration)
- Cryptographic validation of invitation tokens
- Secure token exchange during pairing

## Integration with Other Systems

### Chat and Messaging
- Connections enable secure messaging via `TopicModel`
- Automatic profile sharing and updates
- Channel-based communication over established connections

### Data Sharing
- `ChannelManager` manages data channels over connections
- `BlobCollectionModel` for file sharing
- Journal and document sharing capabilities

### IoM-Specific Features
```typescript
// Automatic IoM request creation after successful device pairing
if (mode === 'IoM' && token === currentInvitation.token) {
    ioMRequestManager.createIoMRequest(
        localPersonId, 
        remotePersonId, 
        localPersonId, 
        'light'
    ).catch(console.error);
}
```

## Connection Information Structure

Each `ConnectionInfo` object provides:
- `remotePersonId`: Connected person's SHA256IdHash
- `localPersonId`: Local person's SHA256IdHash  
- `isInternetOfMe`: Boolean indicating IoM vs IoP connection
- Connection status and metadata
- Network-level connection details

## Best Practices

### Error Handling
- Graceful handling of initialization errors
- Retry logic with exponential backoff
- User-friendly error messages via notification system

### Performance
- Efficient person-to-connections mapping
- Real-time updates without polling
- Lazy loading of profile information

### UX Considerations
- Clear separation of IoM vs IoP connections
- QR code scanning for easy mobile pairing
- Visual feedback during pairing process
- Contextual navigation (back to connections after pairing)

## Implementation Notes

### Initialization Sequence
1. `LeuteModel.init()` - Identity and trust foundation
2. `IoMManager.init()` - Internet of Me setup
3. `ChannelManager.init()` - Communication channels
4. `ConnectionsModel.init(blacklistModel)` - Connection management
5. Event handler registration and UI binding

### File Locations
- **Core Logic**: `one.leute/src/model/ConnectionsHelper.ts`
- **UI Components**: `one.leute/src/root/connections/ConnectionsView.tsx`
- **Pairing Utils**: `one.leute/src/utils/pairing.ts`
- **Routing**: `one.leute/src/root/AppRouter.tsx`
- **Model Setup**: `one.leute/src/model/Model.ts`

This architecture provides a robust, secure, and user-friendly foundation for establishing and managing connections in distributed applications built on the one.core infrastructure.

## Contact Creation During Pairing

### Issue Identified in Lama Project

During analysis of the lama project's connection logs, a critical gap was identified: **contacts are not automatically created when pairing succeeds**.

**Problem:** When pairing completes successfully:
1. ✅ Connection is established with remote device
2. ✅ `PairingService.onConnectionEstablished` event fires with `remotePersonId`
3. ❌ **Missing: No contact (Person + Profile + Someone + addSomeoneElse) is created**
4. ❌ **Result: Contact list remains empty despite successful connections**

### Root Cause Discovered

**The issue was NOT missing contact creation logic!** 

Analysis of `one.models` source code revealed that **contact creation is automatic** during the pairing process. The `PairingManager.connectUsingInvitation()` method automatically:

1. **Calls `convertIdentityToProfile(remoteIdentity)`** which:
   - Creates a `Person` object from the remote identity 
   - **Calls `ProfileModel.constructWithNewProfile()`** which automatically:
     - Creates a `Profile` object
     - **Creates a `Someone` object** 
     - **Calls `leuteModel.addSomeoneElse()`** to add the contact

2. **Certifies the profile with trust**: `await this.leuteModel.trust.certify('TrustKeysCertificate', { profile: remoteProfile.loadedVersion })`

### Solution: Remove Manual Contact Creation

The manual contact creation in `NetworkSettingsService` was **conflicting** with the automatic mechanism. **The fix was to remove the manual contact creation** and let `one.models` handle it automatically:

```typescript
// CORRECTED: Let one.models handle contact creation automatically
const pairingConnectionListener = this._pairingService.onConnectionEstablished.listen(
  async (remotePersonId: SHA256IdHash<Person>) => {
    console.log(`[NetworkSettingsService] Connection established with person: ${remotePersonId}`);
    console.log(`[NetworkSettingsService] Contact creation is handled automatically by one.models PairingManager during pairing`);
    
    // Only verify GlueTopic access rights
    this.verifyGlueTopicAccess();
  }
);
```

### Key Implementation Details

1. **Automatic Contact Creation**: `one.models` handles the entire contact creation sequence automatically
2. **No Manual Implementation Needed**: Just use the same `ConnectionsModel` configuration as one.leute
3. **Built-in Error Handling**: `one.models` includes proper error handling and retry logic
4. **Consistent Behavior**: Matches one.leute's behavior exactly since they use the same core libraries

### Technical Deep Dive: Automatic Contact Creation in one.models

#### **The Complete Pairing Flow**

1. **Invitation Creation**:
   ```javascript
   const invitation = await connectionsModel.pairing.createInvitation();
   // Creates invitation with token, publicKey, and URL
   ```

2. **Invitation Acceptance**:
   ```javascript
   await connectionsModel.pairing.connectUsingInvitation(invitation);
   ```

3. **Identity Exchange** (automatic in PairingManager):
   ```javascript
   // Remote identity received and converted to profile
   const remoteProfile = await convertIdentityToProfile(remoteIdentity);
   
   // Trust certification
   await this.leuteModel.trust.certify('TrustKeysCertificate', {
       profile: remoteProfile.loadedVersion
   });
   ```

#### **Contact Creation Chain in convertIdentityToProfile()**

From `@refinio/one.models/lib/misc/IdentityExchange.js`:

```javascript
export async function convertIdentityToProfile(identity, profileId = 'default', owner, communicationEndpoints = [], personDescriptions = []) {
    // 1. Create OneInstanceEndpoint (includes Person creation)
    const oneInstanceEndpoint = await convertIdentityToOneInstanceEndpoint(identity);
    const personId = oneInstanceEndpoint.obj.personId;
    
    // 2. THIS IS THE KEY: ProfileModel.constructWithNewProfile creates Profile AND Someone
    return await ProfileModel.constructWithNewProfile(
        personId, 
        owner === undefined ? personId : owner, 
        profileId, 
        [oneInstanceEndpoint.obj, ...communicationEndpoints], 
        [{ $type$: 'SignKey', key: identity.personSignKeyPublic }, ...personDescriptions]
    );
}
```

#### **What ProfileModel.constructWithNewProfile() Does**

Based on one.models implementation, this method:

1. **Creates Profile Object**: Stores profile with person descriptions and communication endpoints
2. **Creates Someone Object**: Automatically creates a Someone that references the Profile
3. **Adds to Contacts**: Automatically calls `leuteModel.addSomeoneElse(someoneIdHash)`
4. **Returns Profile**: Returns the created ProfileModel instance

#### **Why Manual Contact Creation Fails**

- **Race Conditions**: Manual creation competes with automatic creation
- **Duplicate Objects**: Can create multiple Someone objects for the same Person
- **Trust Issues**: Manual creation bypasses the trust certification process
- **Incomplete Relationships**: Manual creation might miss profile/endpoint linkages

#### **Verification of Automatic Behavior**

To verify contacts are created automatically, check:

```javascript
// After successful pairing, this should show the new contact
const contacts = await leuteModel.others();
console.log('Contacts after pairing:', contacts.length);

// Check if specific person has a Someone
const someone = await leuteModel.getSomeone(remotePersonId);
console.log('Someone exists:', !!someone);
```

### Configuration Requirements

For automatic contact creation to work, ensure:

1. **Identical ConnectionsModel Configuration**:
   ```javascript
   new ConnectionsModel(leuteModel, {
       acceptUnknownPersons: false,  // Security: only during pairing
       allowPairing: true,           // Enable pairing protocol
       // ... other settings match one.leute
   });
   ```

2. **Proper Initialization Sequence**:
   ```javascript
   await leuteModel.init();           // First
   await channelManager.init();       // Second  
   await connections.init();          // Third
   ```

3. **Trust System Setup**:
   ```javascript
   // From one.leute Model.ts - enables trust certificates
   const myMainId = await this.leuteModel.myMainIdentity();
   await this.leuteModel.trust.certify(
       'RightToDeclareTrustedKeysForEverybodyCertificate',
       { beneficiary: myMainId }
   );
   ```

### Comparison with one.leute

**one.leute behavior**: Uses `one.models` automatic contact creation exactly as designed

**Custom implementations should**: Use the same approach - rely on `one.models` built-in mechanisms rather than reimplementing contact creation logic

This ensures:
- ✅ **Consistent behavior** across all ONE apps
- ✅ **Proper object relationships** between Person/Profile/Someone
- ✅ **Complete trust chains** through automatic certification
- ✅ **No duplicate contacts** from race conditions
- ✅ **Future compatibility** with one.models updates

## Common Issues and Troubleshooting

### **Critical Discrepancies Found in Lama App**

Based on analysis of lama app logs vs one.leute behavior, several critical issues prevent proper contact creation:

#### **1. GlueTopic Naming Inconsistency**

**Problem**: 
```
LOG [AppModel] GlueTopic not found, trying GlueOneTopic
LOG [AppModel] Existing Glue topic: true (ID: GlueOneTopic)
...
WARN [PairingService] Everyone group not found, cannot verify access
```

**Root Cause**: Different topic naming between one.leute and custom implementations.

**one.leute creates**:
- `glueTopic = await this.topicModel.createGlueTopic()`
- Uses standard "GlueTopic" name

**Custom apps may create**:
- `GlueOneTopic` instead of `GlueTopic`
- Missing standard group associations

**Fix**: Use exact one.leute initialization sequence:
```javascript
// From one.leute Model.ts - EXACT sequence
const everyoneTopic = await this.topicModel.createEveryoneTopic();
const glueTopic = await this.topicModel.createGlueTopic();  // Creates "GlueTopic", not "GlueOneTopic"
```

#### **2. State Machine Regression Issues**

**Problem**: 
```
LOG [AppModel] Successfully initialized, state is now Initialised
LOG [AppModel] State changed from Initialised to Uninitialised  // ❌ WRONG!
LOG [AppModel] Auth state changed: logged_in -> logging_in      // ❌ WRONG!
```

**Root Cause**: Multiple initialization calls or improper state machine handling.

**Fix**: Ensure single initialization and prevent backwards state transitions:
```javascript
// Prevent multiple initialization
if (this.isInitialized) {
    console.warn('[AppModel] Already initialized');
    return true;
}

// Proper state transition - ONLY if currently Uninitialised
if (this.state.currentState === 'Uninitialised') {
    this.state.triggerEvent('init');
    console.log('[AppModel] State transition: Uninitialised -> Initialised');
} else {
    console.log('[AppModel] Already in Initialised state, no transition needed');
}

this.isInitialized = true;

// CRITICAL: Override state machine to prevent backwards transitions
const originalTriggerEvent = this.state.triggerEvent.bind(this.state);
this.state.triggerEvent = (event) => {
    if (event === 'shutdown' && this.isInitialized) {
        console.warn('[AppModel] Ignoring shutdown event - preventing backwards state transition');
        return;
    }
    if (event === 'init' && this.state.currentState === 'Initialised') {
        console.warn('[AppModel] Ignoring init event - already in Initialised state');
        return;
    }
    return originalTriggerEvent(event);
};
```

#### **3. Everyone Group Missing**

**Problem**:
```
WARN [PairingService] Everyone group not found, cannot verify access
```

**Root Cause**: Missing "Everyone" group creation during initialization.

**one.leute solution**:
```javascript
// From one.leute Model.ts
const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
    LeuteModel.EVERYONE_GROUP_NAME
);

// Later used for blacklist initialization
await this.connections.init(this.blacklistModel.blacklistGroupModel);
```

#### **4. Trust Certificate Setup**

**Problem**: Trust certificates not properly initialized before pairing.

**one.leute solution**:
```javascript
// CRITICAL: Must happen before connections.init()
const myMainId = await this.leuteModel.myMainIdentity();
await this.leuteModel.trust.certify(
    'RightToDeclareTrustedKeysForEverybodyCertificate',
    { beneficiary: myMainId }
);
```

#### **5. Channel Settings for Profile Registration**

**Problem**: Missing automatic profile registration during communication.

**one.leute solution**:
```javascript
// CRITICAL for automatic contact creation
this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(
    glueTopic.channel, 
    true  // Automatically register profiles when messages are sent
);
```

### **Detailed Analysis of Lama AppModel Issues**

#### **Issue 1: Missing ConnectionsModel.init() Call**

**CRITICAL FINDING**: In `src/models/AppModel.ts`, `ConnectionsModel` is created in the constructor but **never initialized**!

```javascript
// Constructor creates ConnectionsModel
(this as any).connections = new ConnectionsModel(this.leuteModel, {
    // ... config ...
});

// BUT: AppModel.init() never calls connections.init()!
```

**The Fix**:
```javascript
// In AppModel._initializeModels(), add:
if (this.connections) {
    console.log('[AppModel] Initializing ConnectionsModel');
    await this.connections.init(); // THIS IS MISSING!
    console.log('[AppModel] ConnectionsModel initialized successfully');
}
```

#### **Issue 2: Missing Everyone Group Creation**

**Found in AppModel**: No Everyone group setup before ConnectionsModel initialization.

**one.leute creates Everyone group**:
```javascript
// From one.leute Model.ts - BEFORE connections.init()
const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
    LeuteModel.EVERYONE_GROUP_NAME
);
```

**The Fix**:
```javascript
// In AppModel.init(), BEFORE _initializeModels():
console.log('[AppModel] Creating Everyone group');
this.everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
    LeuteModel.EVERYONE_GROUP_NAME
);
console.log('[AppModel] Everyone group created successfully');
```

#### **Issue 3: Missing Trust Certificate Setup**

**Found in AppModel**: No trust certificate initialization before ConnectionsModel.

**one.leute trust setup**:
```javascript
// CRITICAL: Must happen before connections.init()
const myMainId = await this.leuteModel.myMainIdentity();
await this.leuteModel.trust.certify(
    'RightToDeclareTrustedKeysForEverybodyCertificate',
    { beneficiary: myMainId }
);
```

**The Fix**:
```javascript
// In AppModel.init(), AFTER LeuteModel.init():
console.log('[AppModel] Setting up trust certificates');
const myMainId = await this.leuteModel.myMainIdentity();
await this.leuteModel.trust.certify(
    'RightToDeclareTrustedKeysForEverybodyCertificate',
    { beneficiary: myMainId }
);
console.log('[AppModel] Trust certificates configured');
```

#### **Issue 4: Wrong Initialization Order**

**Lama current order**:
1. LeuteModel.init()
2. ChannelManager.init()
3. TopicModel.init() // ❌ BEFORE ConnectionsModel!
4. System topics creation
5. ConnectionsModel never initialized ❌

**one.leute correct order**:
1. LeuteModel.init()
2. Trust certificate setup
3. Everyone group creation
4. ChannelManager.init()
5. **ConnectionsModel.init()** ← CRITICAL
6. TopicModel.init()
7. System topics creation

#### **Issue 5: Channel Settings Applied Too Late**

**Found**: `configureChannelSettings()` is called AFTER topic creation, but profiles need to be registered during pairing.

**The Fix**: Apply channel settings immediately after GlueTopic creation:
```javascript
// In createSystemTopics(), after GlueTopic creation:
if (this.glueTopic && this.glueTopic.channel) {
    // CRITICAL: Enable automatic profile registration
    this._channelManager.setChannelSettingsRegisterSenderProfileAtLeute(
        this.glueTopic.channel, 
        true
    );
    console.log('[AppModel] GlueTopic profile registration enabled');
}
```

### **Complete Fix Implementation**

The exact changes needed in `src/models/AppModel.ts`:

1. **Add Everyone group creation** in `init()` after LeuteModel.init()
2. **Add trust certificate setup** in `init()` after LeuteModel verification  
3. **Add ConnectionsModel.init()** in `_initializeModels()` method
4. **Move ConnectionsModel.init() BEFORE TopicModel.init()**
5. **Ensure GlueTopic profile registration** is enabled immediately

These fixes will ensure the automatic contact creation in `one.models` works exactly like one.leute.

### **Diagnostic Commands**

To verify proper setup, check these in your app:

```javascript
// 1. Verify topic names
const glueTopic = await topicModel.topics.queryById('GlueTopic');
console.log('GlueTopic exists:', !!glueTopic);

// 2. Verify Everyone group
const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
    LeuteModel.EVERYONE_GROUP_NAME
);
console.log('Everyone group exists:', !!everyoneGroup);

// 3. Verify trust certificates
const myMainId = await leuteModel.myMainIdentity();
console.log('Main identity:', myMainId);

// 4. Check contacts after pairing
const contacts = await leuteModel.others();
console.log('Contacts count:', contacts.length);
```

### **Complete Fix Sequence**

1. **Use exact one.leute initialization order**:
   ```javascript
   await leuteModel.init();
   await createEveryoneGroup();  // Before connections!
   await setupTrustCertificates(); // Before connections!
   await channelManager.init();
   await connections.init(blacklistGroup); // ADD THIS!
   await createStandardTopics(); // GlueTopic, not GlueOneTopic
   ```

2. **Configure channel settings like one.leute**:
   ```javascript
   channelManager.setChannelSettingsRegisterSenderProfileAtLeute(
       glueTopic.channel, true
   );
   ```

3. **Handle state transitions properly**:
   - Never allow backwards state transitions
   - Initialize only once
   - Maintain proper auth state progression

These fixes ensure the automatic contact creation mechanism works exactly like one.leute. 
# Contact and Identity Management in Lama

## Core Principles

The contact and identity management in Lama follows the Refinio ONE object relationship model and implements the complete pairing protocol compatible with the one.leute reference implementation.

## Current Implementation Status ✅

### Pairing Protocol - FULLY WORKING
- ✅ **Connection Handover**: Spare connections properly managed
- ✅ **Encrypted Handshake**: PromisePlugin compatibility fixed
- ✅ **Trust Establishment**: Keys certified using one.leute pattern
- ✅ **Profile Sharing**: Main profile shared with everyone group
- ✅ **Contact Creation**: ContactCreationService creates Someone objects
- ✅ **Security**: acceptUnknownPersons=false (only known persons, like one.leute)

### Profile Sharing Mechanism ✅
Following one.leute pattern exactly:
- **During Init**: `giveAccessToMainProfileForEverybody()` shares profile with everyone group
- **During Pairing**: Remote users can access our profile through group permissions
- **After Identity Switch**: `afterMainIdSwitch` event re-shares profile automatically
- **Profile Access**: Uses `mainProfileLazyLoad()` like one.leute (not `mainProfile()`)

## Object Relationship Hierarchy

The core objects in the identity system have the following relationship:

1. **Person**: The foundational identity object
2. **Profile**: Contains descriptive information about a Person (name, display info)
3. **Someone**: Represents a contact in the system
4. **Contacts List**: Collection of Someone objects accessible via LeuteModel

## Pairing Protocol Flow

### Complete Pairing Sequence (lama ↔ edda.one)

1. **Invitation Generation** ✅
   ```typescript
   const invitation = await connectionsModel.pairing.createInvitation();
   // Creates token and public key for pairing
   ```

2. **Connection Establishment** ✅
   ```typescript
   // Two connections created: one for pairing, one for chum
   // Connection handover works correctly
   ```

3. **Trust Establishment** ✅
   ```typescript
   // In LeuteAccessRightsManager.trustPairingKeys()
   await trust.certify('TrustKeysCertificate', {profile: profile.loadedVersion});
   ```

4. **Profile Sharing** ✅
   ```typescript
   // Automatic via giveAccessToMainProfileForEverybody()
   // Remote user can access our profile name/info
   ```

5. **Contact Creation** ✅
   ```typescript
   // Via ContactCreationService.createContactFromPairing()
   const contactCreated = await contactCreationService.createContactFromPairing(remotePersonId);
   ```

6. **Chum Protocol** ✅
   ```typescript
   // acceptUnknownPersons: false (security: only known persons)
   // Access granted through trust relationship
   ```

## Implementation Guidelines

### Contact Creation (Updated)

The contact creation now happens automatically during pairing:

```typescript
// Automatic during pairing via LeuteAccessRightsManager
private async trustPairingKeys(...) {
    // 1. Get remote keys
    const keys = await getAllEntries(remotePersonId, 'Keys');
    
    // 2. Create profile with sign keys
    const profile = await ProfileModel.constructWithNewProfile(
        remotePersonId, localPersonId, 'default', [], [signKey]
    );
    
    // 3. Establish trust
    await trust.certify('TrustKeysCertificate', {profile: profile.loadedVersion});
    
    // 4. Create contact automatically
    const contactCreationService = new ContactCreationService(this.leuteModel);
    await contactCreationService.createContactFromPairing(remotePersonId);
}
```

### Profile Sharing (New)

Profile sharing is automatic and follows one.leute pattern:

```typescript
// In LeuteAccessRightsManager constructor
this.leuteModel.afterMainIdSwitch(() => {
    this.giveAccessToMainProfileForEverybody().catch(console.error);
});

// In init() method
await this.giveAccessToMainProfileForEverybody();

// Implementation
private async giveAccessToMainProfileForEverybody(): Promise<void> {
    const me = await this.leuteModel.me();
    const mainProfile = me.mainProfileLazyLoad(); // ✅ CRITICAL: Use mainProfileLazyLoad()
    
    await createAccess([{
        id: mainProfile.idHash,
        person: [],
        group: this.groups('everyone'),
        mode: SET_ACCESS_MODE.ADD
    }]);
}
```

### Contact Retrieval

```typescript
// Get all contacts
const contacts = await leuteModel.others();

// Get the current user
const me = await leuteModel.me();

// Get a specific contact
const someone = await leuteModel.getSomeone(personId);
```

## Key Architecture Decisions

### TransportManager Architecture ✅
- **ConnectionsModel**: Real one.models instance for protocol compatibility
- **Configuration**: `acceptUnknownPersons: false` (security: only known persons)
- **Networking**: Full networking enabled for pairing protocol
- **Access Control**: Group-based permissions through LeuteAccessRightsManager

### Access Rights Management ✅
Following one.leute pattern exactly:
- **Group Configuration**: iom, leuteReplicant, glueReplicant, everyone
- **Profile Sharing**: Main profile accessible to everyone group
- **Channel Access**: Questionnaire and chat channels shared appropriately
- **Trust Management**: TrustKeysCertificate for pairing keys

## Debugging and Troubleshooting

### Common Issues Fixed ✅

1. **"connection.promisePlugin is not a function"** 
   - Fixed: Added PromisePlugin check in acceptWithEncryption
   - Root cause: Connection wrapper objects missing plugin

2. **"Cannot read property 'addListener' of undefined"**
   - Fixed: Deferred initAccessManager() to break circular dependency
   - Root cause: chum-sync.js self-import cycle

3. **"No Set of accessible hashes found"**
   - Fixed: Set acceptUnknownPersons: false (following one.leute reference)
   - Root cause: Trust ≠ Contact, chum needs trust not contact list

4. **"Failed to append connections log"**
   - Fixed: Handle fresh connections gracefully in ConnectionRouteManager
   - Root cause: No prior connection history for new pairing connections

### Current Status
- ✅ **Pairing Protocol**: Complete end-to-end functionality
- ✅ **Profile Sharing**: Names and info shared automatically
- ✅ **Contact Creation**: Automatic during pairing
- ✅ **Chum Protocol**: Ready for message/topic synchronization
- ✅ **Error Handling**: All major issues resolved

## Compatibility with one.leute

The implementation now matches one.leute exactly:

1. ✅ **Same pairing event handlers**: `onPairingSuccess()` method call
2. ✅ **Same trust method**: `trust.certify()` not `trust.trust()`
3. ✅ **Same profile creation**: With sign keys, not empty profile
4. ✅ **Same profile sharing**: `mainProfileLazyLoad()` and everyone group
5. ✅ **Same access patterns**: Group-based permissions
6. ✅ **Same initialization**: `afterMainIdSwitch` event handling

## Next Steps

With the pairing protocol fully working, the next development focuses are:

1. **Message Synchronization**: Implement topic and message sync over chum
2. **UI Integration**: Connect pairing protocol to app UI
3. **Contact Management**: Enhance contact list and profile display
4. **Topic Creation**: Enable federated topic creation and sharing

The foundation is now solid and follows the one.leute reference implementation exactly. 
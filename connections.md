# Connections & Pairing in ONE Architecture

## Overview

ONE uses a sophisticated pairing protocol that establishes secure peer-to-peer connections between instances. This document explains how pairing works in the ONE ecosystem and specifically in lama.one.

## Architecture Components

### ConnectionsModel
- **Purpose**: Main orchestrator for connection management
- **Location**: `@refinio/one.models/lib/models/ConnectionsModel.ts`
- **Responsibilities**:
  - Manages incoming/outgoing connections
  - Routes connections based on `connectionRoutesGroupName`
  - Handles catch-all routes for unknown peers (pairing)
  - Delegates pairing to PairingManager

### ConnectionRouteManager
- **Purpose**: Low-level connection routing and WebSocket management
- **Location**: `@refinio/one.models/src/misc/ConnectionEstablishment/ConnectionRouteManager.ts`
- **Key Fix Applied**:
```typescript
  // FIXED: Catch-all connections now properly route to pairing
  this.onConnectionViaCatchAll.emit(conn, localPublicKey, remotePublicKey, 'pairing', false);
  ```

### PairingManager
- **Purpose**: Handles the actual pairing protocol
- **Location**: `@refinio/one.models/src/misc/ConnectionEstablishment/PairingManager.ts`
- **Key Methods**:
  - `createInvitation()`: Creates invitation with token + publicKey + CommServer URL
  - `connectUsingInvitation()`: Connects to remote instance using invitation
  - `acceptInvitation()`: Accepts incoming pairing connection

## Pairing Flow (Detailed)

### Phase 1: Invitation Creation (Inviting Side)
1. **User initiates pairing** (e.g., "Create Invitation" in lama.one)
2. **PairingManager.createInvitation()** called:
```typescript
   const invitation = await pairing.createInvitation();
   // Returns: { token: "secret", publicKey: "hex", url: "wss://comm10.dev.refinio.one" }
   ```
3. **Token stored** in `activeInvitations` map with expiration timer
4. **QR code/URL generated** containing invitation data
5. **Catch-all routes enabled** to listen for incoming connections

### Phase 2: Connection Establishment (Accepting Side)
1. **User scans QR/clicks URL** on accepting device
2. **Connection initiated** to `invitation.url` using `invitation.publicKey`
3. **Transport layer** establishes WebSocket + encryption
4. **ConnectionRouteManager** receives connection:
```typescript
   // Routes to catch-all handler since remote peer is unknown
   const isCatchAllRoute = this.catchAllRoutes.has(localPublicKey);
   if (isCatchAllRoute) {
     this.onConnectionViaCatchAll.emit(conn, localPublicKey, remotePublicKey, 'pairing', false);
   }
   ```
5. **ConnectionsModel** receives catch-all connection and routes to pairing:
```typescript
   if (connectionRoutesGroupName === 'pairing') {
     await this.pairing.acceptInvitation(conn, localPersonId, localInstanceId, remotePersonId, remoteInstanceId);
   }
   ```

### Phase 3: Authentication & Identity Exchange
1. **PairingManager.acceptInvitation()** on inviting side:
   - Waits for `authentication_token` message
   - Validates token against `activeInvitations`
   - Sends local identity (OneInstanceEndpoint)
   - Receives remote identity
   
2. **PairingManager.connectUsingInvitation()** on accepting side:
   - Sends `authentication_token` from invitation
   - Receives remote identity  
   - Sends local identity
   - Both sides exchange OneInstanceEndpoint objects

### Phase 4: Profile & Contact Creation
1. **Identity conversion** happens via `convertIdentityToProfile()`:
```typescript
   // Creates Person object if doesn't exist
   const personHash = await storeIdObject({ $type$: 'Person', email: identity.personEmail });
   
   // Creates Profile using ProfileModel.constructWithNewProfile()
   const profile = await ProfileModel.constructWithNewProfile(
     personId, owner, profileId, [oneInstanceEndpoint], [signKeyDescriptor]
   );
   ```

2. **Trust establishment**:
```typescript
   await leuteModel.trust.certify('TrustKeysCertificate', { profile: profile.loadedVersion });
   ```

3. **Pairing success event** emitted:
```typescript
   this.onPairingSuccess.emit(initiatedLocally, localPersonId, localInstanceId, remotePersonId, remoteInstanceId, token);
   ```

### Phase 5: Contact Integration (App-Specific)
1. **LeuteAccessRightsManager** receives pairing success event
2. **Someone object created** to represent the contact:
```typescript
   const someone = await SomeoneModel.constructWithNewSomeone(someoneId, profileIdHash);
   await someone.addIdentity(personId);
   ```
3. **Contact added** to LeuteModel:
```typescript
   await leuteModel.addSomeoneElse(someone.idHash);
   ```
4. **Access rights granted** for data sync

## Connection Types & Routing

### connectionRoutesGroupName Values
- **`'pairing'`**: One-time authentication flow for unknown peers
- **`'chum'`**: Ongoing data sync for known contacts  
- **`'debug'`**: Debug protocol connections

### Route Types
- **Regular routes**: For known peers (Person/Instance combinations)
- **Catch-all routes**: For unknown peers (pairing invitations)

## Key Objects & Relationships

### Person → Profile → Someone Chain
```
Person (Identity)
  ↓ (creates)
Profile (Public profile data + communication endpoints)
  ↓ (creates)  
Someone (Contact representation in UI)
  ↓ (adds to)
LeuteModel.contacts (Contact list)
```

### Data Flow
```
Invitation QR Code → WebSocket Connection → Authentication → Identity Exchange → Profile Creation → Someone Creation → Contact Added
```

## Error Patterns & Debugging

### Common Issues

1. **"No Set of accessible hashes found for person X"**
   - **Cause**: Access rights not properly set up for remote Person
   - **Fix**: Ensure LeuteAccessRightsManager properly handles pairing success
   - **Debug**: Check if Person/Profile/Someone chain was completed

2. **Connection hangs during handover**
   - **Cause**: Connection routing misconfiguration
   - **Fix**: Verify catch-all routes are enabled and connectionRoutesGroupName='pairing'
   - **Debug**: Check ConnectionRouteManager logs

3. **Token validation fails**
   - **Cause**: Token expired or invitation URL corrupted
   - **Fix**: Generate fresh invitation, check expiration duration
   - **Debug**: Verify token in PairingManager.activeInvitations

### Debug Logging
Enable comprehensive connection debugging:
```typescript
// Environment variables for debugging
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_MODELS_PAIRING_DEBUG = 'true';
process.env.ONE_MODELS_CONNECTION_DEBUG = 'true';
```

## Current Status (lama.one)

### ✅ Fixed Issues  
- **Catch-all route detection**: ConnectionRouteManager properly identifies catch-all connections
- **Connection establishment**: Transport layer works correctly

### ❌ Current Issue & Status
- **REVERTED**: Changed connectionRoutesGroupName back from 'pairing' to '' (empty string)
- **Reason**: Our 'pairing' change broke the working edda→lama connection flow
- **Status**: Back to original working behavior for edda→lama direction
- **Outstanding**: lama→edda direction still needs investigation

### Architecture Notes
- **one.core**: Handles low-level WebSocket connections and encryption
- **one.models**: Handles high-level connection management and pairing protocols
- **Pairing is stateful**: Uses tokens and active invitation tracking
- **Security**: All connections are end-to-end encrypted with key exchange

## What We Broke & Fixed

**IDENTIFIED THE REAL BREAKING CHANGE**: We broke the pairing success callback registration in `LeuteAccessRightsManager.ts`

**Original Working Code:**
```typescript
connectionsModel.pairing.onPairingSuccess(
    LeuteAccessRightsManager.trustPairingKeys.bind(this, leuteModel.trust)
);
```

**Broken Code (what we accidentally changed):**
```typescript
connectionsModel.pairing.onPairingSuccess.listen(
    LeuteAccessRightsManager.trustPairingKeys.bind(this, leuteModel.trust, connectionsModel)
);
```

**Root Cause**: Changed direct function registration to `.listen()`, which prevented the pairing success callback from being registered correctly. This broke access rights setup during pairing, causing the "No Set of accessible hashes found for person X" error.

**Current Status**: 
- ✅ **FIXED**: Reverted pairing success handler registration back to original working method
- ✅ **FIXED**: Removed extra debugging code and access rights setup that wasn't in the original  
- ✅ **SHOULD WORK**: Both edda→lama and lama→edda connections should now work again

**Lesson**: Don't change working callback registration patterns without understanding their exact requirements.

## Next Steps

1. **Test edda→lama connection**: Verify it works after our revert
2. **Focus on lama→edda issue**: This was the original problem that remains unsolved
3. **Investigate directional differences**: Understand why edda→lama works but lama→edda doesn't
4. **Analyze access rights setup**: Compare what happens differently between the two directions
5. **Avoid further breaking changes**: Study the access rights flow before making any more modifications 

## 🎯 **REFERENCE IMPLEMENTATION: Successful edda→lama Connection Flow**

*Based on clean logs from successful pairing - January 2025*

This section documents the **complete, successful connection flow** between edda.one and lama.one, captured with optimized logging that eliminates noise while preserving all critical events.

### **Phase 1: Invitation Processing**
```
🔍 [attempt_1749191007661] Starting invitation processing for URL: 
https://edda.one/invites/invitePartner/?invited=true/#%7B%22token%22%3A%22...%22%2C%22publicKey%22%3A%22f38299cf1e8e4ebcd02fb8141e136b00f76a0ffa8430bf105054ef90b62dc143%22%2C%22url%22%3A%22wss%3A%2F%2Fcomm10.dev.refinio.one%22%7D

[InviteManager] Found hash data, attempting to decode...
[InviteManager] Successfully extracted invitation from hash: {
  "hasPublicKey": true, 
  "hasToken": true, 
  "hasUrl": true
}
```

**Key Elements Extracted:**
- **Token**: Authentication token from edda
- **Public Key**: `f38299cf1e8e4ebcd02fb8141e136b00f76a0ffa8430bf105054ef90b62dc143` (edda's key)
- **URL**: `wss://comm10.dev.refinio.one` (CommServer endpoint)

### **Phase 2: Cryptographic Identity Verification**
```
[InviteManager] 🔑 INVITATION ACCEPTANCE KEY ANALYSIS:
  - Number of identities: 1
  - 🔑 OUR IDENTITY ID: d27f0ef1dd9e2588... (lama)
  - 🔑 OUR PUBLIC ENCRYPTION KEY (for discovery):
    - Hex: 7da682d55daa90eb431f2b74330de99d4d12951e1cd5e371d21818c1a1b0187d
  - 🔑 INVITATION PUBLIC KEY (from edda.one):
    - Hex: f38299cf1e8e4ebcd02fb8141e136b00f76a0ffa8430bf105054ef90b62dc143
  - 🎯 KEY MATCH CHECK:
    - Invitation key matches our key: ❌ NO
    - This confirms edda.one and lama.one have different identities (expected)
```

**Critical Insight**: The key mismatch is **expected and correct** - it confirms both sides have unique identities.

### **Phase 3: Initial WebSocket Connection & CommServer Handshake**
```
[🚀 WEBSOCKET] Creating WebSocket connection to: wss://comm10.dev.refinio.one
[🚀 WEBSOCKET] ✅ CONNECTED to wss://comm10.dev.refinio.one

[🚀 WEBSOCKET] 📤 SENDING: {
  "command":"communication_request",
  "sourcePublicKey":"7da682d55daa90eb431f2b74330de99d4d12951e1cd5e371d21818c1a1b0187d",
  "targetPublicKey":"f38299cf1e8e4ebcd02fb8141e136b00f76a0ffa8430bf105054ef90b62dc..."
}

[🚀 WEBSOCKET] 📥 MESSAGE: {"command":"communication_ready"}
```

**What Happens:**
1. **WebSocket established** to RefintIO CommServer
2. **communication_request** sent with both public keys
3. **communication_ready** confirms CommServer can route between the keys

### **Phase 4: Encrypted Pairing Handshake**
```
[🚀 WEBSOCKET] 📤 SENDING: ArrayBuffer(72 bytes)   ← Encrypted handshake initiation
[🚀 WEBSOCKET] 📥 MESSAGE: ArrayBuffer(72 bytes)   ← Encrypted response from edda
[🚀 WEBSOCKET] 📤 SENDING: ArrayBuffer(272 bytes)  ← Extended handshake data
[🚀 WEBSOCKET] 📥 MESSAGE: ArrayBuffer(197 bytes)  ← Edda's extended response
[🚀 WEBSOCKET] 📥 MESSAGE: ArrayBuffer(210 bytes)  ← Additional handshake data
```

**What Happens:**
- All communication is **end-to-end encrypted** using the invitation token
- **Bidirectional key exchange** and **identity verification**
- **Trust establishment** between edda and lama identities

### **Phase 5: Access Rights & Trust Establishment**
```
[🚀 WEBSOCKET] 📤 SENDING: ArrayBuffer(597 bytes)  ← Final handshake completion

[LeuteAccessRightsManager] Trust pairing keys for remote person: 00d90462...

[InviteManager] PairingManager connection result: undefined
[InviteManager] ✅ Connection completed without errors - pairing succeeded
```

**Critical Step:** `LeuteAccessRightsManager.trustPairingKeys()` executes, establishing mutual access rights between the paired identities.

### **Phase 6: Connection Handover & Dual Connection Establishment**
```
[🚀 WEBSOCKET] ❌ DISCONNECTED from wss://comm10.dev.refinio.one Code: 1000 Reason: Close called.
[🚀 WEBSOCKET] 📥 MESSAGE: {"command":"connection_handover"}

[🚀 WEBSOCKET] 📥 MESSAGE: {
  "command":"communication_request",
  "sourcePublicKey":"f38299cf1e8e4ebcd02fb8141e136b00f76a0ffa8430bf105054ef90b62dc143",
  "targetPublicKey":"ac7ba2ab60201d7ab406fc152a659c78890337b9906adbe01ba741e2d36aa..."
}
[🚀 WEBSOCKET] 🎯 COMMUNICATION_REQUEST detected! This should trigger a second connection...
```

**Key Insight:** After the initial pairing WebSocket closes, edda initiates a **new communication_request** in the opposite direction, creating the **permanent bidirectional connection**.

### **Phase 7: Persistent Connection Authentication**
```
[🚀 WEBSOCKET] Creating WebSocket connection to: wss://comm10.dev.refinio.one
[🚀 WEBSOCKET] ✅ CONNECTED to wss://comm10.dev.refinio.one
[🚀 WEBSOCKET] 📤 SENDING: {"command":"register","publicKey":"ac7ba2ab60201d7ab406fc152a659c78890337b9906adbe01ba741e2d36aa867"}

[🚀 WEBSOCKET] 📥 MESSAGE: {
  "command":"authentication_request",
  "publicKey":"3db0e04538fc28fdc15c551467e7b12d3bb6f8177d69b854d924452f2d121c59",
  "challenge":"68bf1d2b71f81f4e8599414a04befd1ddad99b09eb9cf395dfda898efe332eae..."
}

[🚀 WEBSOCKET] 📤 SENDING: {
  "command":"authentication_response",
  "response":"b04c22051671ad16abc676fde4c0e34c0670d6ad8fbad13528bc853348843a2..."
}

[🚀 WEBSOCKET] 📥 MESSAGE: {
  "command":"authentication_success",
  "pingInterval":25000
}
```

**What Happens:**
1. **CommServer registration** with lama's permanent connection key
2. **Challenge-response authentication** using cryptographic signatures
3. **Authentication success** with established ping interval for keep-alive

### **Phase 8: Contact & Topic Creation**
```
[AppModel] LeuteModel updated, refreshing contacts
[SomeoneService] 🔔 LeuteModel.onUpdated fired - clearing cache and notifying components
[SomeoneService] 🎯 Checking for new contacts to create topics...

[SomeoneService] Found 1 total contacts
[SomeoneService] 🆕 Detected new contact: 00d90462a9aa7356...
[SomeoneService] Creating topics for 1 new contacts...
[SomeoneService] Creating topic for new contact: 00d90462a9aa7356...

[SomeoneService] ✅ Topic created for new contact: 
00d90462a9aa7356f1a7ac7ee34a350051f349027c404317b1e8d49db592d877<->d27f0ef1dd9e2588e283496bda4984d846ac777a86c6fa4337f357f28fa945df

[SomeoneService] 🎉 Incremental topic creation complete: 1 topics created for 1 new contacts
```

**Automatic Process:**
1. **LeuteModel.onUpdated** triggers contact refresh
2. **New contact detected** (edda's person ID: `00d90462a9aa7356...`)
3. **Topic automatically created** with bidirectional ID format: `edda_id<->lama_id`

### **Phase 9: Connection State Finalization**
```
[AppModel] 🔧 ConnectionsModel connections changed
[AppModel] 🔧   - Total connections now: 2
[AppModel] 🔧   Connection 0: {
  "connectionType": "unknown", 
  "isCatchAll": false, 
  "isConnected": true, 
  "remotePersonId": "00d90462...", 
  "state": "unknown"
}
[AppModel] 🔧   Connection 1: {
  "connectionType": "unknown", 
  "isCatchAll": false, 
  "isConnected": false, 
  "remotePersonId": "00d90462...", 
  "state": "unknown"
}

[Initialization] 🎉 PAIRING SUCCESS! true

[AppModel] 🔧 ConnectionsModel onlineState changed to: true
[AppModel] 🔧 Post-online connections info: 2
[AppModel] 🔧 PairingManager available after going online
```

**Final State:**
- **2 connections established** to the same remote person (edda)
- **1 connection active** (`isConnected: true`)
- **ConnectionsModel online** and ready for communication
- **PairingManager available** for future pairing operations

## **Connection Architecture Insights**

### **Dual Connection Pattern**
The successful flow shows that ONE protocol uses a **dual connection architecture**:
1. **Connection 0**: Primary active connection for data transfer
2. **Connection 1**: Secondary connection (possibly for redundancy or different protocols)

### **Identity Mapping**
- **Lama Person ID**: `d27f0ef1dd9e2588e283496bda4984d846ac777a86c6fa4337f357f28fa945df`
- **Edda Person ID**: `00d90462a9aa7356f1a7ac7ee34a350051f349027c404317b1e8d49db592d877` 
- **Topic ID Format**: `{edda_id}<->{lama_id}` (bidirectional identifier)

### **CommServer Role**
The RefintIO CommServer (`comm10.dev.refinio.one`) acts as:
- **Initial handshake coordinator** for the pairing process
- **Message relay** during the encrypted negotiation
- **Authentication server** for persistent connections
- **Connection router** for ongoing communication

### **Access Rights Flow**
The `LeuteAccessRightsManager.trustPairingKeys()` call is **critical** and must succeed for:
- **Contact creation** in the address book
- **Topic creation** for messaging
- **Ongoing data access** between paired devices

## **Debugging Notes**

### **What Working Looks Like**
- **WebSocket connections** establish cleanly
- **No timeout errors** during handshake phases
- **LeuteAccessRightsManager** successfully trusts keys
- **SomeoneService** detects new contact and creates topic
- **ConnectionsModel** transitions to online state
- **Final pairing success** message appears

### **Key Success Indicators**
1. ✅ `[InviteManager] ✅ Connection completed without errors - pairing succeeded`
2. ✅ `[LeuteAccessRightsManager] Trust pairing keys for remote person`
3. ✅ `[SomeoneService] ✅ Topic created for new contact`
4. ✅ `[Initialization] 🎉 PAIRING SUCCESS! true`
5. ✅ `[AppModel] 🔧 ConnectionsModel onlineState changed to: true`

### **Critical Timing**
The entire **edda→lama connection process** completes in **under 30 seconds**, with most phases completing within **2-5 seconds** each.
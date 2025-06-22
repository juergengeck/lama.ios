# Network Connections Architecture

This document describes **how Lama establishes and manages network connections** and how it is meant to evolve.  It replaces earlier drafts that mixed experimental hacks with the planned design.

---

## 1  Current Status (January 2025)

| Area | State | Notes |
|------|-------|-------|
| Comm-Server Registration & Authentication | ✅ Stable | Uses the same *Instance Keys* path the official reference implementation (**edda.one**) uses. |
| Communication Handshake (`communication_request` / `communication_ready`) | ✅ Stable | Implemented in `ProtocolFlowManager` and verified against the browser reference. |
| Person / Instance Exchange | ✅ Complete | Uses `verifyAndExchangePersonId()` and `exchangeInstanceIdObjects()` from *one.models*. Handles 72-byte binary messages. |
| Pairing (QR code / invitation) | ✅ Complete | Full protocol: person/instance exchange → `ConnectionsModel.onUnknownConnection()` → `PairingManager.acceptInvitation()`. |
| Transport Abstraction | ✅ Phase-1 complete | `TransportManager` + `CommServerTransport` coordinate a single WebSocket based transport. |
| Additional Transports (UDP / BLE) | ❌ Not started | Planned for Phase-2 / Phase-3. |
| Chum Sync (ongoing data sync) | ❌ Not implemented | Post-pairing data synchronization via `connectionRoutesGroupName: 'chum'`. |

> **Why revert the "synthetic person_id_object" hack?**  Because the reference implementation in *one.models* already handles encryption, `person_id_object`, `keys_object`, challenges, and so on.  Duplicating that code created incompatibilities and 72-byte "mystery" blobs.

---

## 2  Design Principles

* **Don't re-invent one.models.**  Our app is *not* a fork of the protocol.  Whenever a helper exists in `@refinio/one.models` or `@refinio/one.core` we call it.
* **Single Source of Truth.**  All protocol constants, message schemas and crypto live in the upstream packages.  Lama only adapts transport details.
* **Thin Custom Layer.**  `TransportManager`, `CommServerTransport` and, later, `P2PTransport` / `BLETransport` do *transport* – nothing else.
* **Fail Fast.**  If we receive data we don't understand we close the connection with a clear error log instead of guessing.

---

## 3  Directory Map / Reference Code

| Purpose | Path |
|---------|------|
| **Browser reference implementation (edda.one)** | `one.core/src/system/browser/` |
| **Comm-Server protocol implementation** | `one.models/src/misc/ConnectionEstablishment/` & `one.models/src/misc/Connection/` |
| **Pairing Manager** | `one.models/src/misc/ConnectionEstablishment/PairingManager.ts` |
| **ConnectionsModel** | `one.models/src/models/ConnectionsModel.ts` |
| **Lama custom transports** | `src/models/network/` |

Reading those sources before touching the networking stack is *mandatory*.

---

## 4  How The Pieces Fit Together

```text
UI Components                (screens, hooks, etc.)
└─┬───────────────────────────────────────────────────────────────┐
  │                                                             │
  ▼                                                             ▼
TransportManager  ───► CommServerTransport          (Phase 1)    │
                  └──► P2PTransport                 (Phase 2)    │  custom
                  └──► BLETransport                 (Phase 3)    ▼

ConnectionsModel *(pairing only)*  ──► PairingManager (one.models)
                                     handles invitation / identity exchange

NetworkPlugin  (WebSocket + encryption plugins)  ← used by CommServerTransport
```

### Message Flow During Pairing

**Incoming Connection (QR scan from browser):**
1. Browser connects via WebSocket → **Comm-Server protocol** (register/authenticate/encrypt)
2. Browser sends `communication_request` → Lama replies `communication_ready`  
3. **Person/Instance Exchange** (replicates `LeuteConnectionsModule.acceptConnectionViaCatchAll`):
   - `verifyAndExchangePersonId()` handles 72-byte binary challenge/response
   - `exchangeInstanceIdObjects()` exchanges instance information
4. `ConnectionsModel.onUnknownConnection()` → routes to `PairingManager.acceptInvitation()`
5. **PairingManager** completes pairing protocol (`authentication_token`, `identity`, etc.)

**Outgoing Connection (Lama scans QR):**
1. UI calls `await connections.pairing.connectUsingInvitation(invite)`
2. **PairingManager** establishes connection and performs full protocol
3. Successful pairing emits `onPairingSuccess` which `TransportManager` listens to

**Data Traffic:** Uses transport layer (not ConnectionsModel networking) for ongoing communication.

### Post-Pairing: Chum Sync Protocol

After successful pairing, ongoing data synchronization uses the **"chum" connection route**:

1. **Established connections** reconnect with `connectionRoutesGroupName: 'chum'`
2. **Person/Instance Exchange** (same as pairing) but routes to chum handlers
3. **`ConnectionsModel.onKnownConnection()`** → routes to chum sync protocols
4. **Data synchronization** via one.models protocols (messages, profiles, etc.)

**Implementation Status:** Chum sync is not yet implemented in Lama (Task #184). Currently only pairing works.

### Current Implementation Details (ProtocolFlowManager.ts)

The current implementation replicates `LeuteConnectionsModule.acceptConnectionViaCatchAll()`:

```typescript
// Step 1: Person ID verification and exchange (handles 72-byte binary challenge)
const personInfo = await verifyAndExchangePersonId(
  appModel.leuteModel, 
  connectionWrapper, 
  myPersonId, 
  true, // initiatedLocally = true (browser expects us to respond first)
  null  // matchRemotePersonId = null (unknown person)
);

// Step 2: Instance ID exchange
const instanceInfo = await exchangeInstanceIdObjects(connectionWrapper, myInstanceId);

// Step 3: Handoff to ConnectionsModel with resolved IDs
await appModel.connections.onUnknownConnection(
  connectionWrapper,
  myPersonId, myInstanceId,
  personInfo.personId, instanceInfo.remoteInstanceId,
  false, // isOutgoing = false
  'pairing' // connectionRoutesGroupName
);
```

**Key Fix:** Setting `initiatedLocally = true` because the browser (edda.one) sends the 72-byte binary challenge first, expecting us to respond before sending our own challenge.

---

## 5  Migration Status

**✅ PHASE 1 COMPLETED:**

1. **✅ Custom pairing code deleted** from `ProtocolFlowManager`:
   * ✅ removed "synthetic person_id_object" handling
   * ✅ removed XOR decryption stubs
2. **✅ All pairing calls routed through `ConnectionsModel.pairing`.**  Full compatibility with browser peer restored.
3. **✅ Connection management optimized:** `acceptIncomingConnections` / `establishOutgoingConnections` kept **false** to avoid duplicate sockets.
4. **✅ Documentation updated:** Tasks 172, 179, 178 completed.

**📋 PHASE 2 PLANNING:**

* Additional transport protocols (UDP/BLE)
* Performance optimizations
* Transport quality metrics & auto-failover

---

## 6  Future Work

| ID | Description | Owner |
|----|-------------|-------|
| **P2P-01** | Implement UDP discovery transport | *open* |
| **BLE-01** | Implement BLE transport | *open* |
| **SEC-01** | Add transport quality metrics & auto-failover | *open* |

---

## 7  Troubleshooting Checklist

* Connection closes **after pairing?**  Make sure *only one* NetworkPlugin instance is active.
* See **72-byte binary blob?**  You decoded an encrypted message with the wrong cipher – call the real helper instead.
* Receiving `communication_request` but no `communication_ready`?  Verify the handler in `ProtocolFlowManager` hasn't been removed by accident.

---

Last updated: **2025-01-15** (Phase 1 completion) 
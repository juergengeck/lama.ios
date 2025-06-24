# Network Connections Architecture

This document describes **how Lama establishes and manages network connections** using a simplified, full one.models approach.

---

## 1  Current Status (January 2025)

| Area | State | Notes |
|------|-------|-------|
| **Full one.models Integration** | ✅ **COMPLETE** | **ConnectionsModel handles ALL networking** - no custom protocol handlers |
| Comm-Server Registration & Authentication | ✅ Stable | ConnectionsModel registers with CommServer using standard one.models protocol |
| Pairing (QR code / invitation) | ✅ Complete | **ConnectionsModel.pairing** handles entire protocol - no custom pairing code |
| Connection Management | ✅ Simplified | **TransportManager** creates and manages ConnectionsModel internally |
| WebSocket Ping/Pong Filtering | ✅ Complete | Clean utility-based approach for React Native/Expo compatibility |
| Transport Abstraction | ✅ Phase-1 complete | Ready for additional transports (UDP/BLE) in future phases |
| Additional Transports (UDP / BLE) | ❌ Not started | Planned for Phase-2 / Phase-3 |

> **Key Architecture Decision:** We went **full one.models** - ConnectionsModel handles all networking, pairing, and protocol implementation. No custom protocol handlers or competing networking systems.

---

## 2  Design Principles

* **Full one.models Integration.**  ConnectionsModel handles ALL networking - no custom protocol handlers or competing systems
* **Do Less, Not More.**  Avoid complex workarounds - use one.models as intended and fix root causes
* **Clean Architecture.**  TransportManager manages ConnectionsModel lifecycle, not protocol implementation
* **React Native Compatibility.**  Handle platform differences (ping/pong filtering) with clean utilities, not global patches
* **Fail Fast.**  No defensive programming or complex mitigations - identify and fix actual issues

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

## 4  Simplified Architecture

```text
UI Components (screens, hooks, etc.)
└─► AppModel
    └─► TransportManager (lifecycle management only)
        └─► ConnectionsModel (handles ALL networking)
            ├─► PairingManager (invitation/pairing protocol)
            ├─► NetworkPlugin (WebSocket + encryption)
            └─► LeuteConnectionsModule (message routing)

Future Transports (Phase 2+):
TransportManager ──► P2PTransport (UDP discovery)
                └──► BLETransport (offline communication)
```

**Key Simplification:** ConnectionsModel is the single networking system. TransportManager only manages its lifecycle and coordinates future transport types.

### Message Flow During Pairing

**Simplified Pairing Flow:**
1. **Invitation Generation:** `ConnectionsModel.pairing.createInvitation()` - handled entirely by one.models
2. **QR Code Display:** UI shows invitation URL/QR code
3. **Incoming Connection:** Browser scans QR → ConnectionsModel handles entire protocol automatically
4. **Pairing Completion:** ConnectionsModel.pairing emits success events

**Key Insight:** No custom pairing code needed - ConnectionsModel handles the complete protocol including:
- WebSocket connection establishment
- CommServer registration and authentication  
- `communication_request` / `communication_ready` handshake
- Person/Instance exchange and verification
- Pairing token validation and completion

### Post-Pairing: Chum Sync Protocol

After successful pairing, ongoing data synchronization uses the **"chum" connection route**:

1. **Established connections** reconnect with `connectionRoutesGroupName: 'chum'`
2. **Person/Instance Exchange** (same as pairing) but routes to chum handlers
3. **`ConnectionsModel.onKnownConnection()`** → routes to chum sync protocols
4. **Data synchronization** via one.models protocols (messages, profiles, etc.)

**Implementation Status:** Chum sync is not yet implemented in Lama (Task #184). Currently only pairing works.

### React Native Compatibility

**WebSocket Ping/Pong Filtering:**
React Native/Expo WebSocket implementations don't automatically filter ping/pong frames like browsers do. We handle this with clean utility functions:

```typescript
// Clean utility approach - no global patching
import { createFilteredWebSocket, isPingPongMessage } from '../network/PingPongFilter';

// Usage in specific contexts where needed
const ws = createFilteredWebSocket(url, protocols);
```

**Key Principle:** Handle platform differences with targeted utilities, not global patches or complex workarounds.

---

## 5  Implementation Status

**✅ PHASE 1 COMPLETED - Full one.models Integration:**

1. **✅ Complete architecture simplification:**
   * ✅ Removed all custom protocol handlers (ProtocolFlowManager, CommServerProtocolHandler)
   * ✅ Removed competing networking systems (CommServerManager, custom transports)
   * ✅ ConnectionsModel handles ALL networking - single source of truth
2. **✅ Clean TransportManager design:**
   * ✅ Creates and manages ConnectionsModel lifecycle only
   * ✅ No protocol implementation - pure coordination layer
   * ✅ Ready for additional transport types (UDP/BLE)
3. **✅ React Native compatibility:**
   * ✅ Clean ping/pong filtering utilities (no global patches)
   * ✅ Proper WebSocket handling for Expo environment
4. **✅ Pairing protocol:**
   * ✅ Full ConnectionsModel.pairing integration
   * ✅ No custom pairing code - uses one.models entirely

**📋 PHASE 2 PLANNING:**

* Additional transport protocols (P2P UDP discovery, BLE offline communication)
* Transport quality monitoring and intelligent selection
* Performance optimizations and failover mechanisms

---

## 6  Future Work

| ID | Description | Owner |
|----|-------------|-------|
| **P2P-01** | Implement UDP discovery transport | *open* |
| **BLE-01** | Implement BLE transport | *open* |
| **SEC-01** | Add transport quality metrics & auto-failover | *open* |

---

## 7  Troubleshooting & Lessons Learned

**Key Debugging Insights:**
* **"No listening connection for publicKey" error:** This can be a CommServer-side timing issue, not necessarily a client problem. If CommServer works for edda.one, focus on timing and configuration differences, not complex registration workarounds.
* **Ping/pong JSON parsing errors:** React Native doesn't auto-filter WebSocket ping/pong frames. Use clean utility functions, not global patches.
* **Multiple networking systems:** Having both custom networking AND ConnectionsModel creates competing registrations and connection confusion. Choose one approach and stick to it.

**Architecture Lessons:**
* **Do less, not more:** Complex workarounds often mask simple configuration issues
* **Trust one.models:** It's a mature, tested system - use it as intended rather than reimplementing parts
* **Clean separation:** TransportManager should coordinate, not implement protocols

**Common Issues:**
* **ConnectionsModel not initialized:** Ensure `initializeConnectionManagement()` is called during app initialization
* **Pairing fails:** Check that ConnectionsModel.pairing exists (requires `allowPairing: true`)
* **Connection timing:** ConnectionsModel needs time to establish CommServer connection before accepting invitations

---

Last updated: **2025-01-15** (Full one.models integration completed) 
# Feature Specification: connection.quicvc

**Feature Branch**: `006-connection-quicvc`
**Created**: 2025-11-04
**Status**: Draft
**Package**: `connection.quicvc`

## Overview

QUIC protocol with Verifiable Credentials (QuicVC) - a secure peer-to-peer connection protocol that replaces TLS with verifiable credentials for authentication. Provides platform-agnostic connection management, packet handling, and cryptographic session establishment.

Based on proven implementation from uvc/src/models/network/QuicVCConnectionManager.ts.

## Architecture

connection.quicvc implements the complete QuicVC protocol state machine and packet handling, working across all platforms through dependency injection of transport.

```
connection.quicvc
├── QuicVCConnectionManager.ts   # Connection manager (singleton)
├── QuicVCProtocol.ts            # Protocol state machine
├── packets/
│   ├── PacketBuilder.ts         # Packet construction
│   ├── PacketParser.ts          # Packet parsing
│   └── frames/                  # Frame types
│       ├── VCInitFrame.ts
│       ├── VCResponseFrame.ts
│       ├── StreamFrame.ts
│       ├── HeartbeatFrame.ts
│       └── DiscoveryFrame.ts
├── crypto/
│   ├── KeyDerivation.ts         # Session key derivation
│   ├── PacketProtection.ts     # Encryption/decryption
│   └── HMACAuth.ts              # Packet authentication
├── types.ts                     # QuicVC types
└── index.ts                     # Public exports

Uses from @refinio/one.core/lib/quicvc-protocol:
- Protocol constants (packet types, frame types)
- Varint encoding/decoding
- Packet header parsing
```

## User Scenarios & Testing

### User Story 1 - Connection Establishment (Priority: P1)

As a platform developer, I need to establish secure QuicVC connections to discovered devices so that I can exchange data using Verifiable Credentials instead of TLS.

**Why this priority**: Connection establishment is the core functionality - without it, no secure communication is possible.

**Independent Test**: Can be fully tested by initiating connection, exchanging VC frames, verifying handshake completion, and checking connection state.

**Acceptance Scenarios**:

1. **Given** device discovered with address/port, **When** connectToDevice() is called, **Then** INITIAL packet with VC_INIT frame is sent containing client credentials
2. **Given** INITIAL packet received, **When** server processes VC_INIT, **Then** server validates credentials and sends HANDSHAKE packet with VC_RESPONSE frame
3. **Given** VC_RESPONSE received, **When** client validates server credentials, **Then** session keys are derived from credential exchange
4. **Given** handshake complete, **When** both parties have session keys, **Then** connection state transitions to 'established' and onConnectionEstablished event fires
5. **Given** connection established, **When** getConnection() is called, **Then** connection info includes: deviceId, state, isServer, remoteVC, sessionKey

---

### User Story 2 - Encrypted Data Transmission (Priority: P1)

As a platform developer, I need to send encrypted data over QuicVC connections so that application data is protected using session keys derived from credentials.

**Why this priority**: Data protection is essential for secure communication - the core value proposition of QuicVC over plain UDP.

**Independent Test**: Can be fully tested by establishing connection, sending data, receiving encrypted packets, and verifying decryption.

**Acceptance Scenarios**:

1. **Given** established connection, **When** sendStream() is called with data and service type, **Then** PROTECTED packet is sent with encrypted STREAM frame
2. **Given** STREAM frame being sent, **When** packet is built, **Then** payload is encrypted with session key, packet number incremented, HMAC calculated
3. **Given** PROTECTED packet received, **When** packet is processed, **Then** HMAC validated, payload decrypted, packet number checked for replay
4. **Given** STREAM frame decrypted, **When** service type handler exists, **Then** handler is invoked with decrypted data and device ID
5. **Given** multiple STREAM frames sent, **When** packets processed, **Then** packet numbers strictly increase and out-of-order packets are handled

---

### User Story 3 - Connection Lifecycle Management (Priority: P2)

As a platform developer, I need connections to maintain liveness through heartbeats and timeout gracefully when inactive.

**Why this priority**: Connection health monitoring is important for reliability but doesn't block basic functionality.

**Independent Test**: Can be fully tested by establishing connection, monitoring heartbeats, simulating inactivity, and verifying timeout.

**Acceptance Scenarios**:

1. **Given** connection established, **When** HEARTBEAT_INTERVAL (30s) elapses, **Then** HEARTBEAT frame is sent over encrypted channel
2. **Given** HEARTBEAT frame received, **When** processed, **Then** lastActivity timestamp is updated and connection remains active
3. **Given** no activity for IDLE_TIMEOUT (120s), **When** idle timer fires, **Then** connection transitions to 'closed' and onConnectionClosed event fires
4. **Given** disconnect requested, **When** disconnect() is called, **Then** CONNECTION_CLOSE frame sent, timers cleared, connection removed
5. **Given** handshake not completed in 5 seconds, **When** handshake timeout fires, **Then** connection retried or closed depending on retry policy

---

### User Story 4 - Service-Type Message Routing (Priority: P2)

As a platform developer, I need to register handlers for different message types so that my application can handle discovery, LED control, and custom messages.

**Why this priority**: Service routing enables multiple application features over same connection but is secondary to basic connection establishment.

**Independent Test**: Can be fully tested by registering handlers, sending STREAM frames with service types, and verifying correct handler invocation.

**Acceptance Scenarios**:

1. **Given** connection established, **When** registerService() is called with service type and handler, **Then** handler is stored in connection's serviceHandlers map
2. **Given** STREAM frame received with service type 0x30 (DISCOVERY), **When** frame processed, **Then** discovery handler is invoked with device ID and data
3. **Given** STREAM frame with service type 0x40 (LED_CONTROL), **When** frame processed, **Then** LED control handler is invoked
4. **Given** STREAM frame with unknown service type, **When** frame processed, **Then** warning logged and frame ignored (no crash)
5. **Given** multiple handlers registered, **When** messages arrive, **Then** correct handler invoked based on service type byte in STREAM payload

---

### Edge Cases

- What happens when credentials fail validation during handshake?
  - Connection rejected, onConnectionRetryNeeded fired with retry info
- What happens when session key derivation fails?
  - Connection closed with error, onError event fired
- What happens when packet decryption fails?
  - Packet discarded, error logged, connection continues (resilient to corrupted packets)
- What happens when HMAC validation fails?
  - Packet dropped as potential attack, connection monitored for repeated failures
- What happens when duplicate packet numbers detected?
  - Replay attack detected, packet dropped, security event logged
- What happens when connection exists to device that times out and rediscovers?
  - Old connection cleaned up, new connection can be established

## Requirements

### Functional Requirements

**Protocol Basics**:
- **FR-001**: QuicVC MUST implement packet types: INITIAL (0x00), HANDSHAKE (0x01), PROTECTED (0x02), RETRY (0x03)
- **FR-002**: QuicVC MUST implement frame types: VC_INIT (0x20), VC_RESPONSE (0x21), VC_ACK (0x22), STREAM (0x10), ACK (0x11), HEARTBEAT (0x12), DISCOVERY (0x30), CONNECTION_CLOSE (0x13)
- **FR-003**: INITIAL packets MUST contain VC_INIT frame with DeviceIdentityCredential
- **FR-004**: HANDSHAKE packets MUST contain VC_RESPONSE frame with server's DeviceIdentityCredential
- **FR-005**: PROTECTED packets MUST be encrypted with session keys derived from credential exchange

**Connection State Machine**:
- **FR-006**: Connection states MUST be: initial → handshake → established → closed
- **FR-007**: Client MUST track isServer: false, server MUST track isServer: true
- **FR-008**: Connection MUST track: dcid (8 bytes), scid (8 bytes), deviceId, address, port, state, remoteVC, sessionKey
- **FR-009**: Connection MUST maintain packet tracking: nextPacketNumber (bigint), highestReceivedPacket (bigint), ackQueue

**Cryptography**:
- **FR-010**: Session keys MUST be derived from: local VC + remote VC using crypto hash function
- **FR-011**: Packet payload MUST be encrypted with AES-GCM or XOR (ESP32 compatibility)
- **FR-012**: Packet integrity MUST be protected with HMAC using packet number
- **FR-013**: Packet numbers MUST strictly increase to prevent replay attacks
- **FR-014**: Connection IDs (dcid/scid) MUST be 8 bytes for short header compatibility (ESP32)

**Heartbeat & Timeout**:
- **FR-015**: HEARTBEAT frames MUST be sent every 30 seconds (HEARTBEAT_INTERVAL)
- **FR-016**: Connections MUST timeout after 120 seconds of inactivity (IDLE_TIMEOUT)
- **FR-017**: Handshake MUST complete within 5 seconds (HANDSHAKE_TIMEOUT) or connection retried/closed

**Service Routing**:
- **FR-018**: STREAM frames MUST contain: service type byte + payload data
- **FR-019**: QuicVCConnectionManager MUST route STREAM frames to registered service handlers
- **FR-020**: Service handlers MUST be called with: (data: Uint8Array, deviceId: string)
- **FR-021**: Unhandled service types MUST log warning and continue (no crash)

**Manager Operations**:
- **FR-022**: QuicVCConnectionManager MUST be singleton per PersonId
- **FR-023**: Manager MUST provide: getConnection(), connectToDevice(), sendStream(), disconnect()
- **FR-024**: Manager MUST emit events: onConnectionEstablished, onConnectionClosed, onConnectionRetryNeeded, onHandshakeComplete, onPacketReceived, onError
- **FR-025**: Manager MUST track connections by deviceId in Map for O(1) lookup

### Key Entities

**QuicVCConnection**:
```typescript
interface QuicVCConnection {
  // Identifiers
  deviceId: string;
  dcid: Uint8Array;              // Destination Connection ID (8 bytes)
  scid: Uint8Array;              // Source Connection ID (8 bytes)

  // Network
  address: string;
  port: number;

  // State
  state: 'initial' | 'handshake' | 'established' | 'closed';
  isServer: boolean;

  // Packet tracking
  nextPacketNumber: bigint;
  highestReceivedPacket: bigint;
  ackQueue: bigint[];

  // Credentials
  localVC: DeviceIdentityCredential | null;
  remoteVC: VerifiedVCInfo | null;
  challenge: string;

  // Crypto
  initialKeys: CryptoKeys | null;
  handshakeKeys: CryptoKeys | null;
  applicationKeys: CryptoKeys | null;
  sessionKey: Uint8Array | null;

  // Service routing
  serviceHandlers: Map<number, (data: Uint8Array, deviceId: string) => void>;

  // Timers
  handshakeTimeout: NodeJS.Timeout | null;
  heartbeatInterval: NodeJS.Timeout | null;
  idleTimeout: NodeJS.Timeout | null;

  // Metadata
  createdAt: number;
  lastActivity: number;
}
```

**QuicVCPacketHeader**:
```typescript
interface QuicVCPacketHeader {
  type: QuicVCPacketType;        // INITIAL | HANDSHAKE | PROTECTED | RETRY
  version: number;                // Protocol version
  dcid: Uint8Array;              // Destination Connection ID
  scid: Uint8Array;              // Source Connection ID
  packetNumber: bigint;          // Packet sequence number
  headerLength?: number;          // Total header bytes
}
```

**CryptoKeys**:
```typescript
interface CryptoKeys {
  encryptionKey: Uint8Array;
  decryptionKey: Uint8Array;
  sendIV: Uint8Array;
  receiveIV: Uint8Array;
  sendHMAC: Uint8Array;
  receiveHMAC: Uint8Array;
}
```

**DeviceIdentityCredential** (from connection.core):
```typescript
interface DeviceIdentityCredential {
  '@context': string[];
  type: string[];
  issuer: string;                // Person ID who owns device
  issuanceDate: string;
  credentialSubject: {
    id: string;                  // Device ID
    type: string;
    publicKey: string;           // Device public key
  };
  proof: {
    type: string;
    created: string;
    proofPurpose: string;
    verificationMethod: string;
    jws: string;                 // Signature
  };
}
```

### Non-Functional Requirements

- **NFR-001**: QuicVC MUST be platform-agnostic (works via injected transport)
- **NFR-002**: QuicVC MUST be compatible with ESP32 implementation (8-byte DCIDs, XOR encryption option)
- **NFR-003**: QuicVC MUST use @refinio/one.core/lib/quicvc-protocol for protocol primitives
- **NFR-004**: QuicVC MUST handle packet loss gracefully (retransmission, timeouts)
- **NFR-005**: QuicVC MUST prevent replay attacks via packet number validation
- **NFR-006**: QuicVC MUST support both client and server roles
- **NFR-007**: QuicVC MUST allow disabling encryption for debugging (ENABLE_ENCRYPTION flag)
- **NFR-008**: Packet processing MUST not crash on malformed packets
- **NFR-009**: Connection manager MUST be thread-safe (singleton pattern)

## Implementation Plan

### Phase 1: Packet Handling

1. Port packet types from @refinio/one.core/lib/quicvc-protocol
2. Implement PacketBuilder for constructing long-header and short-header packets
3. Implement PacketParser for parsing packet headers
4. Add frame parsing for all frame types (VC_INIT, VC_RESPONSE, STREAM, etc.)
5. Add varint encoding/decoding support

### Phase 2: Connection State Machine

1. Port QuicVCConnectionManager from uvc
2. Implement connection state transitions
3. Add connection tracking with Map storage
4. Implement connection ID generation (dcid/scid)
5. Add packet number management with bigint

### Phase 3: Cryptography

1. Implement session key derivation from credential exchange
2. Add packet encryption (AES-GCM and XOR for ESP32)
3. Add HMAC packet authentication
4. Implement packet protection (encrypt + HMAC)
5. Add packet number-based replay protection

### Phase 4: Handshake & Lifecycle

1. Implement VC_INIT frame sending (client initiates)
2. Implement VC_RESPONSE frame sending (server responds)
3. Add credential validation during handshake
4. Implement heartbeat mechanism (30s interval)
5. Add idle timeout handling (120s inactivity)
6. Add handshake timeout (5s)

### Phase 5: Service Routing

1. Implement service handler registration
2. Add STREAM frame service type routing
3. Implement standard service types (DISCOVERY, LED_CONTROL)
4. Add error handling for unknown service types
5. Support custom service types

### Phase 6: Testing & Documentation

1. Unit tests for packet building/parsing
2. Unit tests for crypto (key derivation, encryption, HMAC)
3. Integration tests for handshake flow
4. Integration tests for service routing
5. API documentation
6. ESP32 interoperability tests

## Out of Scope

- **Transport Layer**: Implemented in connection.udp-expo, connection.udp-node
- **Discovery Protocol**: Implemented in connection.discovery
- **Credential Creation**: Application-level responsibility
- **QUIC Congestion Control**: Simplified protocol, no advanced QUIC features
- **Stream Multiplexing**: Single logical stream per connection
- **Connection Migration**: Connections tied to IP:port

## API Design

```typescript
import { QuicVCConnectionManager } from 'connection.quicvc';
import { UdpServiceTransport } from 'connection.udp-node';

// Initialize manager
const manager = QuicVCConnectionManager.getInstance(ownPersonId);
await manager.init(ownVC, vcManager, transport);

// Connect to discovered device
const connection = await manager.connectToDevice(
  deviceId,
  address,
  port,
  deviceVC
);

// Register service handler
manager.registerService(
  connection,
  ServiceType.LED_CONTROL,
  (data, deviceId) => {
    console.log('LED response from', deviceId, data);
  }
);

// Send data
await manager.sendStream(
  deviceId,
  ServiceType.LED_CONTROL,
  new TextEncoder().encode(JSON.stringify({ blue_led: 'on' }))
);

// Listen for events
manager.onConnectionEstablished.addListener((deviceId, vcInfo) => {
  console.log('Connected to', deviceId);
});

manager.onConnectionClosed.addListener((deviceId, reason) => {
  console.log('Connection closed:', deviceId, reason);
});

// Disconnect
await manager.disconnect(deviceId);
```

## Dependencies

- `@refinio/one.models` - For OEvent
- `@refinio/one.core` - For quicvc-protocol, crypto-helpers, type-checks
- `tweetnacl` - For crypto primitives
- `expo-crypto` - For hashing (platform-specific)
- Platform transport (injected):
  - `connection.udp-node` for Node.js/Electron
  - `connection.udp-expo` for React Native/Expo

## Integration with Discovery

```typescript
import { DiscoveryProtocol } from 'connection.discovery';
import { QuicVCConnectionManager } from 'connection.quicvc';

const discovery = new DiscoveryProtocol(config, transport);
const quicvc = QuicVCConnectionManager.getInstance(personId);

await discovery.init();
await quicvc.init(ownVC, vcManager, transport);

// When device discovered, connect
discovery.onDeviceDiscovered.addListener(async (device) => {
  await quicvc.connectToDevice(
    device.deviceId,
    device.address,
    device.port,
    device.credential // from discovery
  );
});

// When connection established, register handlers
quicvc.onConnectionEstablished.addListener((deviceId) => {
  quicvc.registerService(
    quicvc.getConnection(deviceId)!,
    ServiceType.CUSTOM,
    (data) => { /* handle */ }
  );
});
```

## Open Questions

1. Should QuicVC support connection migration when IP changes?
2. Should QuicVC implement QUIC congestion control or stay simple?
3. Should session keys be rotatable after N packets?
4. How should QuicVC handle NAT traversal?
5. Should QuicVC support stream multiplexing within single connection?

## Success Criteria

- [ ] QuicVC establishes connections with credential-based handshake
- [ ] Packets are encrypted/decrypted with session keys
- [ ] Heartbeats maintain connection liveness
- [ ] Idle connections timeout appropriately
- [ ] Service routing works for all frame types
- [ ] Compatible with ESP32 QuicVC implementation
- [ ] Works with both Node.js and Expo transports
- [ ] No platform-specific dependencies in core package
- [ ] Full TypeScript type coverage
- [ ] Comprehensive test coverage (>80%)
- [ ] Interoperability with uvc implementation verified

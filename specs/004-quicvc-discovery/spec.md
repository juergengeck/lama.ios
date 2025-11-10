# Feature Specification: QuicVC Discovery Integration

**Feature Branch**: `004-quicvc-discovery`
**Created**: 2025-11-04
**Status**: Draft
**Input**: User description: "Create a specification for QuicVC Discovery Integration in connection.core. This feature provides platform-agnostic device discovery for QuicVC (QUIC with Verifiable Credentials) connections. It includes: 1) Type definitions for QuicVC protocol (packet/frame types, credentials, discovered devices, connections), 2) DiscoveryHandler for managing BTLE and UDP discovery services via dependency injection, 3) Integration with ConnectionHandler for discovery lifecycle and connection management, 4) Platform-agnostic interfaces for future connection.btle and connection.udp packages. The implementation is complete with full TypeScript types, handlers, and documentation."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Device Discovery Lifecycle (Priority: P1)

As a platform developer, I need to discover nearby devices via BTLE or UDP so that users can connect to their own devices (Internet of Me) or trusted contacts' devices.

**Why this priority**: Device discovery is the foundational capability required for peer-to-peer connections. Without it, no devices can be found or connected.

**Independent Test**: Can be fully tested by initializing discovery services, starting discovery, observing device discovery events, and verifying discovered devices are tracked correctly. Delivers immediate value by enabling device awareness.

**Acceptance Scenarios**:

1. **Given** a ConnectionHandler configured with BTLE and UDP discovery services, **When** developer calls startDiscovery(), **Then** discovery begins on both services and returns success status
2. **Given** discovery is running, **When** a nearby device broadcasts its credentials via BTLE or UDP, **Then** the device is added to discovered devices list with all metadata (ID, address, port, credential, discovery method, signal strength)
3. **Given** multiple devices are discovered, **When** developer calls getDiscoveredDevices(), **Then** all currently visible devices are returned with their last-seen timestamps
4. **Given** discovery is running, **When** a device stops broadcasting for 30 seconds (default timeout), **Then** the device is removed from discovered devices and device-lost callback is triggered
5. **Given** discovery is running, **When** developer calls stopDiscovery(), **Then** both BTLE and UDP discovery services stop and cleanup is performed

---

### User Story 2 - QuicVC Connection Management (Priority: P2)

As a platform developer, I need to establish and manage QuicVC connections to discovered devices so that users can securely exchange data using Verifiable Credentials instead of traditional TLS.

**Why this priority**: Once devices are discovered, connections must be established. This is the next critical step after discovery, enabling actual peer-to-peer communication.

**Independent Test**: Can be fully tested by discovering a device, connecting to it, checking connection state, and disconnecting. Delivers value by enabling secure peer-to-peer connections.

**Acceptance Scenarios**:

1. **Given** a device is in the discovered devices list, **When** developer calls connectToDevice() with the device ID, **Then** a QuicVC connection is initiated and connection info is tracked
2. **Given** a QuicVC connection exists, **When** developer calls getQuicVCConnections(), **Then** all active connections are returned with their states (initial, handshake, established, closed)
3. **Given** a QuicVC connection is established, **When** developer calls sendQuicVCData() with device ID and data, **Then** data is transmitted and last activity timestamp is updated
4. **Given** an active connection exists, **When** developer calls disconnectDevice(), **Then** the connection is gracefully closed and removed from active connections
5. **Given** connection attempt to unknown device, **When** developer calls connectToDevice(), **Then** error is returned indicating device not found

---

### User Story 3 - Credential Verification and Trust (Priority: P3)

As a platform developer, I need to verify device credentials during discovery and connection so that users only connect to trusted devices owned by themselves or their contacts.

**Why this priority**: Security through credential verification is essential but can be tested independently of discovery/connection flows. Platform implementations can provide their own verifiers.

**Independent Test**: Can be fully tested by providing mock credentials, verifying them through the credential verifier interface, and checking trust decisions. Delivers security value independently.

**Acceptance Scenarios**:

1. **Given** a discovered device broadcasts a credential, **When** the credential contains a valid signature from a known person, **Then** the device is considered trusted
2. **Given** a device credential is received, **When** credential verification is performed, **Then** issuer Person ID, device ID, and public key are extracted
3. **Given** a device credential from unknown issuer, **When** verification is performed, **Then** the device can be marked as untrusted but still discoverable
4. **Given** platform-specific trust requirements, **When** ConnectionHandler is initialized, **Then** platform can inject custom CredentialVerifier implementation

---

### Edge Cases

- What happens when discovery is started but no discovery services are configured (neither BTLE nor UDP)?
  - System returns error indicating discovery not configured
- What happens when a device is discovered via both BTLE and UDP simultaneously?
  - Device is tracked once with lastSeen timestamp updated from both sources
- What happens when attempting to connect to a device that was recently removed due to timeout?
  - System returns error "device not found" and suggests restarting discovery
- What happens when platform lacks BTLE support (e.g., browser environment)?
  - System gracefully handles missing BTLE service and uses only UDP discovery
- What happens when device cleanup runs while callbacks are being processed?
  - Cleanup waits for active callbacks to complete before removing devices
- What happens when connection state transitions fail (e.g., network interruption during handshake)?
  - Connection state remains in current state, platform implementation handles retry logic

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST provide platform-agnostic type definitions for QuicVC protocol including packet types (INITIAL, HANDSHAKE, PROTECTED, RETRY) and frame types (VC_INIT, VC_RESPONSE, VC_ACK, STREAM, ACK, HEARTBEAT, DISCOVERY, CONNECTION_CLOSE)
- **FR-002**: System MUST define interfaces for BTLE discovery service (startScanning, stopScanning, startAdvertising, stopAdvertising, getDeviceRSSI) and UDP discovery service (startListening, stopListening, startAnnouncing, stopAnnouncing, setMulticastGroup)
- **FR-003**: System MUST provide DiscoveryHandler that aggregates devices from multiple discovery services (BTLE and UDP) via dependency injection pattern
- **FR-004**: DiscoveryHandler MUST track discovered devices with metadata: device ID, network address, port, device credential, discovery method, RSSI (BTLE only), discovered timestamp, last-seen timestamp
- **FR-005**: DiscoveryHandler MUST automatically remove devices that haven't been seen for configurable timeout period (default 30 seconds)
- **FR-006**: DiscoveryHandler MUST provide event callbacks for device discovered and device lost events
- **FR-007**: ConnectionHandler MUST support optional discoveryConfig parameter to enable QuicVC discovery capabilities
- **FR-008**: ConnectionHandler MUST provide methods for discovery lifecycle: startDiscovery (with methods filter), stopDiscovery, getDiscoveredDevices
- **FR-009**: ConnectionHandler MUST provide methods for QuicVC connection management: connectToDevice, sendQuicVCData, getQuicVCConnections, disconnectDevice
- **FR-010**: ConnectionHandler MUST track QuicVC connections with state information: device ID, address, port, connection state, isServer flag, remote credential, creation timestamp, last activity timestamp
- **FR-011**: System MUST define DeviceIdentityCredential type with credential subject (device ID, public key), proof (signature), and issuer information
- **FR-012**: System MUST provide CredentialVerifier interface for platform-specific credential verification and creation
- **FR-013**: DiscoveryHandler MUST support cleanup interval (default 5 seconds) for periodic removal of stale devices
- **FR-014**: System MUST export all QuicVC types, handlers, and interfaces from connection.core public API
- **FR-015**: ConnectionHandler MUST handle gracefully when discovery services are not configured (return appropriate errors)

### Key Entities *(include if feature involves data)*

- **DiscoveredDevice**: Represents a device found via BTLE or UDP discovery. Contains device ID, network location (address/port), device identity credential (signed by owner), discovery method, signal strength (BTLE), and temporal metadata (discovered time, last seen).
- **QuicVCConnectionInfo**: Represents an active or pending QuicVC connection. Contains device ID, network location, connection state (initial, handshake, established, closed), server/client role, verified remote credential information, and temporal metadata.
- **DeviceIdentityCredential**: A Verifiable Credential that identifies a device and its owner. Contains credential ID, subject (device ID, public key), cryptographic proof (signature), and issuer (owner Person ID). Used for trust verification during discovery and connection.
- **DiscoveryService**: Abstract interface for platform-specific discovery implementations (BTLE or UDP). Provides start/stop operations, device notification callbacks, and service-specific capabilities.
- **CredentialVerifier**: Abstract interface for platform-specific credential verification. Validates device credentials, extracts trust information, and creates new credentials for local devices.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Platform developers can discover nearby devices within 5 seconds of starting discovery (assuming devices are actively broadcasting)
- **SC-002**: System tracks up to 100 simultaneous discovered devices without performance degradation
- **SC-003**: Device discovery supports both BTLE and UDP discovery methods concurrently without conflicts
- **SC-004**: Stale devices are automatically removed within configured timeout period (30 seconds default) plus cleanup interval (5 seconds default), ensuring discovered device list stays current
- **SC-005**: Platform developers can successfully establish QuicVC connections to discovered devices and track connection state transitions
- **SC-006**: System handles missing discovery services gracefully (e.g., BTLE unavailable in browser) by continuing with available services
- **SC-007**: Type system prevents incorrect usage at compile time through comprehensive TypeScript type definitions and interfaces
- **SC-008**: All QuicVC types, handlers, and interfaces are accessible through connection.core public API for platform integration
- **SC-009**: Platform developers can inject custom credential verifiers to implement platform-specific trust models
- **SC-010**: Developer documentation enables platform teams to implement connection.btle and connection.udp packages by following defined interfaces

## Implementation Status

**Status**: Complete

The following components have been implemented:

- ✅ `/Users/gecko/src/lama/connection.core/src/types/quicvc-types.ts` - Complete type definitions (334 lines)
- ✅ `/Users/gecko/src/lama/connection.core/src/handlers/DiscoveryHandler.ts` - Discovery handler implementation (351 lines)
- ✅ `/Users/gecko/src/lama/connection.core/src/handlers/ConnectionHandler.ts` - QuicVC integration (additions ~230 lines)
- ✅ `/Users/gecko/src/lama/connection.core/src/index.ts` - Public API exports
- ✅ `/Users/gecko/src/lama/connection.core/README.md` - Comprehensive documentation

### Assumptions

1. **Platform Responsibility**: Platform-specific implementations (connection.btle, connection.udp) will be created in separate packages that implement the defined interfaces
2. **Credential Format**: Device identity credentials follow Verifiable Credentials specification with device ID, public key, and owner signature
3. **Trust Model**: Platforms verify credentials by checking issuer is in user's contacts or own identity list
4. **Network Protocols**: BTLE uses standard Bluetooth Low Energy advertising/scanning; UDP uses multicast for local network discovery
5. **Connection Lifecycle**: Platforms handle actual QuicVC protocol handshake (VC_INIT, VC_RESPONSE packets) and encrypted data transfer
6. **Device Timeout**: 30-second timeout for device presence is reasonable default for local network discovery scenarios
7. **Concurrent Discovery**: BTLE and UDP discovery can run simultaneously without interference
8. **Credential Broadcasting**: Discovered devices broadcast their full device identity credential in discovery announcements
9. **Connection Placeholders**: ConnectionHandler provides placeholder connection management; platforms override with actual QuicVC protocol implementation

### Dependencies

- **@refinio/one.core**: For Person type and SHA256IdHash branded string type
- **@refinio/one.models**: For integration with ConnectionsModel (existing dependency)
- **Future: connection.btle**: Platform-specific BTLE discovery implementation
- **Future: connection.udp**: Platform-specific UDP discovery implementation
- **Future: connection.quicvc**: Full QuicVC protocol implementation with QUIC bindings

### Out of Scope

- Actual BTLE scanning/advertising implementation (to be provided by connection.btle)
- Actual UDP multicast discovery implementation (to be provided by connection.udp)
- QuicVC protocol handshake and encryption (to be provided by connection.quicvc)
- Platform-specific native bindings (noble, CoreBluetooth, etc.)
- UI components for device discovery
- Device pairing workflows beyond credential verification
- Credential revocation lists
- Certificate pinning or advanced trust mechanisms
- Network traversal (NAT, firewall) solutions

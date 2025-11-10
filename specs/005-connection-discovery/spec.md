# Feature Specification: connection.discovery

**Feature Branch**: `005-connection-discovery`
**Created**: 2025-11-04
**Status**: Draft
**Package**: `connection.discovery`

## Overview

Platform-agnostic device discovery protocol implementation for the lama ecosystem. Provides UDP-based discovery with broadcast announcements, device registry management, and automatic device lifecycle handling.

Based on proven implementation from uvc/src/models/network/discovery/DiscoveryProtocol.ts.

## Architecture

connection.discovery provides the core discovery logic that works across all platforms through dependency injection of platform-specific transport implementations.

```
connection.discovery
├── DiscoveryProtocol.ts         # Main discovery implementation
├── DiscoveryService.ts          # Simplified discovery wrapper
├── types.ts                     # Discovery types and interfaces
└── index.ts                     # Public exports

Platform-specific transports (injected):
- connection.udp-expo → UdpServiceTransport for React Native/Expo
- connection.udp-node → UdpServiceTransport for Node.js/Electron
```

## User Scenarios & Testing

### User Story 1 - UDP Discovery Broadcast (Priority: P1)

As a platform developer, I need devices to broadcast their presence on the network so that other devices can discover them.

**Why this priority**: Broadcasting is the foundation of discovery - without it, no devices can be found.

**Independent Test**: Can be fully tested by starting discovery, capturing UDP broadcasts, and verifying message format and frequency.

**Acceptance Scenarios**:

1. **Given** DiscoveryProtocol initialized with device info, **When** startDiscovery() is called, **Then** UDP broadcasts are sent every 5 seconds (default interval) to 255.255.255.255:49497
2. **Given** discovery is running, **When** broadcast message is sent, **Then** message contains: type='discovery_request', deviceId, deviceName, deviceType, capabilities[], version, timestamp
3. **Given** another device receives discovery request, **When** request is processed, **Then** device responds with discovery_response containing its own device info
4. **Given** device config specifies custom interval, **When** discovery starts, **Then** broadcasts use custom interval instead of default
5. **Given** discovery is running, **When** stopDiscovery() is called, **Then** broadcasts stop immediately and timers are cleared

---

### User Story 2 - Device Registry Management (Priority: P1)

As a platform developer, I need discovered devices to be tracked in a registry so that I can query available devices at any time.

**Why this priority**: The device registry is essential for applications to know what devices are available for connection.

**Independent Test**: Can be fully tested by simulating discovery messages and verifying registry state.

**Acceptance Scenarios**:

1. **Given** DiscoveryProtocol is running, **When** discovery_request is received from new device, **Then** device is added to registry and onDeviceDiscovered event fires
2. **Given** device already in registry, **When** discovery message received from same device, **Then** device's lastSeen timestamp is updated and onDeviceUpdated event fires
3. **Given** devices in registry, **When** getDevices() is called, **Then** all current devices are returned with complete metadata
4. **Given** specific device ID, **When** getDevice(deviceId) is called, **Then** device info is returned or undefined if not found
5. **Given** device hasn't been seen for 30 seconds (maxAge), **When** pruning timer runs, **Then** device is removed and onDeviceLost event fires

---

### User Story 3 - Transport Dependency Injection (Priority: P2)

As a platform developer, I need to provide platform-specific UDP transport so that discovery works on my target platform.

**Why this priority**: Platform abstraction is critical for cross-platform support but doesn't affect core discovery logic.

**Independent Test**: Can be fully tested by injecting mock transport and verifying all transport methods are called correctly.

**Acceptance Scenarios**:

1. **Given** platform-specific transport instance, **When** DiscoveryProtocol is constructed with transport parameter, **Then** discovery uses provided transport
2. **Given** no transport provided, **When** DiscoveryProtocol is constructed, **Then** transport is created lazily from UdpServiceTransport
3. **Given** transport is externally provided, **When** shutdown() is called, **Then** transport is NOT closed (external owner controls lifecycle)
4. **Given** transport is internally created, **When** shutdown() is called, **Then** transport is closed automatically
5. **Given** transport fails to initialize, **When** init() is called, **Then** error is propagated and discovery does not start

---

### Edge Cases

- What happens when discovery receives malformed JSON?
  - Message is logged and ignored, discovery continues
- What happens when device broadcasts same ID on both WiFi interfaces?
  - Device is tracked once, lastSeen updated from all sources
- What happens when port 49497 is already in use?
  - Initialization fails with clear error: "All instances must share the same port – please enable SO_REUSEPORT/ADDR"
- What happens when broadcast fails due to network error?
  - Error is logged, discovery continues, onError event fires
- What happens when cleanup runs during device-discovered callback?
  - Callbacks complete before cleanup modifies registry

## Requirements

### Functional Requirements

- **FR-001**: DiscoveryProtocol MUST broadcast discovery_request messages every discoveryInterval milliseconds (default 5000ms)
- **FR-002**: Discovery messages MUST be sent to broadcastAddress:discoveryPort (default: 255.255.255.255:49497)
- **FR-003**: Discovery message format MUST be: [ServiceType byte 0x01][JSON payload] compatible with ESP32
- **FR-004**: JSON payload MUST contain: type, deviceId, deviceName, deviceType, capabilities, version, timestamp
- **FR-005**: DiscoveryProtocol MUST respond to discovery_request with discovery_response (except to own requests)
- **FR-006**: Device registry MUST track: deviceId, name, type, address, port, lastSeen, capabilities, online, ownerId, hasValidCredential, blueLedStatus, wifiStatus, btleStatus
- **FR-007**: DiscoveryProtocol MUST prune devices older than maxAge (default 30000ms) every maxAge/2 milliseconds
- **FR-008**: DiscoveryProtocol MUST emit events: onDeviceDiscovered, onDeviceUpdated, onDeviceLost, onDeviceActivity, onError
- **FR-009**: DiscoveryProtocol MUST support dependency injection of IQuicTransport implementation
- **FR-010**: DiscoveryProtocol MUST NOT close externally-provided transport on shutdown
- **FR-011**: DiscoveryProtocol MUST validate JSON structure and handle parse errors gracefully
- **FR-012**: DiscoveryProtocol MUST preserve device ownership (ownerId) and credential status (hasValidCredential) across updates
- **FR-013**: DiscoveryProtocol MUST preserve manual LED control state (blueLedStatus) - never update from broadcasts
- **FR-014**: DiscoveryProtocol MUST set transport status (wifiStatus=active, btleStatus=inactive) for UDP-discovered devices
- **FR-015**: DiscoveryProtocol MUST support updateDeviceId() for dynamic device ID changes
- **FR-016**: DiscoveryProtocol MUST register with NetworkServiceType.DISCOVERY_SERVICE (0x01) on transport

### Key Entities

**DiscoveryConfig**:
```typescript
interface DiscoveryConfig {
  deviceId: string;              // This device's ID
  deviceName: string;            // Human-readable device name
  deviceType: string;            // Device type (e.g., "ESP32", "Desktop", "Mobile")
  capabilities: string[];        // Device capabilities
  version: string;               // Protocol version
  discoveryPort: number;         // UDP port (default: 49497)
  discoveryInterval: number;     // Broadcast interval (default: 5000ms)
  maxAge: number;                // Device timeout (default: 30000ms)
  broadcastAddress: string;      // Broadcast address (default: 255.255.255.255)
}
```

**Device**:
```typescript
interface Device {
  id: string;                    // Device ID
  deviceId: string;              // Device ID (duplicate for compatibility)
  name: string;                  // Device name
  type: string;                  // Device type
  deviceType: string;            // Device type (duplicate for compatibility)
  address: string;               // IP address
  port: number;                  // UDP port
  lastSeen: number;              // Last seen timestamp
  capabilities: string[];        // Device capabilities
  online: boolean;               // Online status
  ownerId?: string;              // Owner person ID
  hasValidCredential?: boolean;  // Has valid VC
  blueLedStatus?: 'on' | 'off'; // LED status (ESP32 only, manual control)
  status?: string;               // Device status
  wifiStatus: 'active' | 'inactive';
  btleStatus: 'active' | 'inactive';
}
```

**DiscoveryMessage**:
```typescript
interface DiscoveryMessage {
  type: 'discovery_request' | 'discovery_response';
  deviceId: string;
  deviceName: string;
  deviceType: string;
  capabilities: string[];
  version: string;
  timestamp: number;
  deviceStatus?: string;
}
```

**IQuicTransport** (Injected):
```typescript
interface IQuicTransport {
  init(options?: QuicTransportOptions): Promise<void>;
  send(data: Uint8Array, address: string, port: number): Promise<void>;
  close(): Promise<void>;
  addService(serviceType: number, handler: (data: Uint8Array, rinfo: UdpRemoteInfo) => void): void;
  removeService(serviceType: number): void;
  isInitialized(): boolean;
  on(event: string, listener: (...args: any[]) => void): this;
}
```

### Non-Functional Requirements

- **NFR-001**: Discovery MUST be platform-agnostic (works via injected transport on Node.js, Electron, Expo)
- **NFR-002**: Discovery message encoding MUST match ESP32 format (service type byte + JSON)
- **NFR-003**: Discovery MUST handle JSON parsing errors without crashing
- **NFR-004**: Discovery MUST not log excessive debug output (rate-limit broadcast logging to every 10th broadcast)
- **NFR-005**: Discovery MUST use OEvent from @refinio/one.models for event handling
- **NFR-006**: Device registry MUST use Map for O(1) lookups by device ID
- **NFR-007**: Discovery MUST support multiple instances sharing same UDP port via SO_REUSEPORT

## Implementation Plan

### Phase 1: Core Discovery Protocol

1. Port DiscoveryProtocol.ts from uvc to connection.discovery
2. Adapt transport abstraction to use IQuicTransport interface
3. Implement message encoding/decoding (service type byte + JSON)
4. Implement device registry with Map-based storage
5. Add device pruning with configurable maxAge
6. Implement OEvent-based event system

### Phase 2: Transport Integration

1. Define IQuicTransport interface for platform abstraction
2. Implement dependency injection for transport
3. Add transport lifecycle management (who owns, who closes)
4. Handle transport initialization errors
5. Add transport diagnostics support

### Phase 3: ESP32 Compatibility

1. Ensure message format matches ESP32 implementation
2. Add blueLedStatus tracking (manual control only)
3. Implement transport status tracking (WiFi/BTLE)
4. Add device status field support
5. Test with actual ESP32 devices

### Phase 4: Testing & Documentation

1. Unit tests for discovery protocol
2. Integration tests with mock transport
3. Platform-specific transport tests
4. API documentation
5. Migration guide from connection.core

## Out of Scope

- **BTLE Discovery**: Future work in connection.btle-expo
- **Platform-Specific Transports**: Implemented in connection.udp-expo and connection.udp-node
- **QuicVC Connections**: Implemented in connection.quicvc
- **Credential Verification**: Application-level concern
- **Device Pairing**: Handled by ConnectionHandler in connection.core

## API Design

```typescript
import { DiscoveryProtocol } from 'connection.discovery';
import { UdpServiceTransport } from 'connection.udp-node'; // or connection.udp-expo

// Create transport
const transport = new UdpServiceTransport();

// Create discovery with config
const discovery = new DiscoveryProtocol({
  deviceId: 'my-device-001',
  deviceName: 'My Laptop',
  deviceType: 'Desktop',
  capabilities: ['chat', 'file-transfer'],
  version: '1.0.0'
}, transport);

// Initialize and start
await discovery.init();
await discovery.startDiscovery();

// Listen for devices
discovery.onDeviceDiscovered.addListener((device) => {
  console.log('Found:', device.name, device.address);
});

discovery.onDeviceLost.addListener((deviceId) => {
  console.log('Lost:', deviceId);
});

// Get devices
const devices = discovery.getDevices();
const specific = discovery.getDevice('device-id');

// Stop discovery
await discovery.stopDiscovery();
await discovery.shutdown();
```

## Dependencies

- `@refinio/one.models` - For OEvent event system
- `@refinio/one.core` - For type utilities (SHA256IdHash, etc.)
- Platform transport (injected at runtime):
  - `connection.udp-node` for Node.js/Electron
  - `connection.udp-expo` for React Native/Expo

## Migration from connection.core

Applications currently using DiscoveryHandler from connection.core should:

1. Install `connection.discovery` and platform-specific transport
2. Replace DiscoveryHandler with DiscoveryProtocol
3. Inject platform transport instead of discovery service interfaces
4. Update event handlers to use OEvent API

## Open Questions

1. Should discovery support multiple broadcast addresses for multi-homed hosts?
2. Should device registry support custom metadata fields?
3. Should discovery support signed announcements for authenticity?
4. How should discovery handle IPv6 addresses?

## Success Criteria

- [ ] DiscoveryProtocol broadcasts and receives discovery messages
- [ ] Device registry tracks devices with automatic pruning
- [ ] Events fire correctly (discovered, updated, lost)
- [ ] Works with both Node.js and Expo transports
- [ ] Compatible with ESP32 device discovery
- [ ] No platform-specific dependencies in core package
- [ ] Full TypeScript type coverage
- [ ] Comprehensive test coverage (>80%)

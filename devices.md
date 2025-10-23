# Device Management Architecture

## Overview

The device management system in uvc.one handles discovery, ownership, persistence, and organization of IoT devices (primarily ESP32 devices). It follows ONE.core patterns for data persistence and uses a multi-layer architecture separating runtime state from stored state.

## Core Principles

1. **DeviceModel is Single Source of Truth** - All owned devices MUST be persisted through DeviceModel
2. **ONE.core Versioned Objects** - No AsyncStorage or non-versioned storage for device data
3. **Device ID Hash Pattern** - References use `SHA256IdHash({ $type$: 'Device', owner, name })` not plain strings
4. **Runtime vs Stored State** - Merge stored device data with real-time discovery/connection state
5. **VC-Exchange Protocol** - Device ownership uses Verifiable Credential exchange

## Architecture Layers

```
┌─────────────────────────────────────────────────────────────┐
│                     UI Layer (React Components)              │
│  - HierarchicalDeviceList.tsx                               │
│  - DeviceItem.tsx                                           │
│  - room-assignment.tsx                                      │
└─────────────────────────────────────────────────────────────┘
                              ↕
┌─────────────────────────────────────────────────────────────┐
│                   Model Layer (Business Logic)               │
│  ┌──────────────────┐  ┌─────────────────┐  ┌─────────────┐│
│  │ DeviceDiscovery  │  │  DeviceModel    │  │ Organisation││
│  │     Model        │  │                 │  │    Model    ││
│  │ (Runtime State)  │  │ (Persistence)   │  │ (Hierarchy) ││
│  └──────────────────┘  └─────────────────┘  └─────────────┘│
└─────────────────────────────────────────────────────────────┘
                              ↕
┌─────────────────────────────────────────────────────────────┐
│              ONE.core Storage Layer (Versioned Objects)      │
│  - Device (versioned)                                       │
│  - DeviceSettings (versioned)                               │
│  - DeviceList (versioned)                                   │
│  - Room (unversioned with Device ID hash references)        │
└─────────────────────────────────────────────────────────────┘
```

## Core Models

### DeviceDiscoveryModel
**Location**: `src/models/network/DeviceDiscoveryModel.ts`

**Purpose**: Real-time device discovery and runtime state management

**Key Responsibilities**:
- UDP/BTLE device discovery
- Device heartbeat monitoring
- Online/offline status tracking
- VC-Exchange protocol for ownership claiming
- Integration with ESP32ConnectionManager
- Emit device update events

**Key Methods**:
- `claimDeviceOwnership(deviceId)` - Line 1619 - Initiates VC-Exchange protocol
- `registerDeviceOwner(deviceId, ownerPersonId)` - Line 1889 - Completes ownership claim
- `getDevice(deviceId)` - Returns runtime device state
- `emitDeviceUpdate(deviceId)` - Triggers UI updates

**Important**: Does NOT persist devices directly - delegates to DeviceModel

### DeviceModel
**Location**: `src/models/device/DeviceModel.ts`

**Purpose**: Single source of truth for device persistence using ONE.core objects

**Key Responsibilities**:
- Create/store Device versioned objects
- Create/store DeviceSettings versioned objects
- Maintain DeviceList versioned object
- Merge stored data with runtime discovery state
- Emit ownership and settings change events

**Key Methods**:
- `persistDeviceOwnership(deviceId, ownerId)` - Line 413 - Creates ONE.core objects
- `getDevice(deviceId)` - Returns stored Device object
- `getRuntimeDevice(deviceId)` - Merges stored + discovery state
- `_addToDeviceList(deviceIdHash)` - Maintains ownership list

**Important**: Always use this for device persistence, never AsyncStorage

### OrganisationModel
**Location**: `src/models/OrganisationModel.ts`

**Purpose**: Organizational hierarchy and room assignments

**Key Responsibilities**:
- Create/manage Organisation, Department, Room objects
- Assign devices to rooms using Device ID hashes
- Query device location in hierarchy
- Remove devices from rooms

**Key Methods**:
- `addDeviceToRoom(roomHash, deviceId)` - Line 390 - Stores deviceIdHash in Room.devices[]
- `removeDeviceFromRoom(roomHash, deviceId)` - Line 455 - Removes by deviceIdHash
- `getDeviceOrganisationPath(deviceId)` - Line 512 - Returns "Org - Dept - Room"
- `getDeviceRooms(deviceId)` - Line 587 - Returns all rooms containing device

**Important**: Must calculate deviceIdHash before storing/searching

### ESP32ConnectionManager
**Location**: `src/models/network/ESP32ConnectionManager.ts`

**Purpose**: ESP32-specific protocol handling

**Key Responsibilities**:
- Manage QUIC/UDP connections to ESP32 devices
- LED control commands (on/off/blink)
- Device-specific authentication
- Heartbeat monitoring

## Device Lifecycle

### 1. Discovery Phase
```typescript
// DeviceDiscoveryModel discovers device via UDP/BTLE
const device = {
  id: 'esp32-abc123',
  name: 'ESP32 Device',
  type: 'ESP32',
  address: '192.168.1.100',
  port: 49152,
  online: true,
  connected: false,
  ownerId: undefined
};
```

### 2. Ownership Claim Phase
```typescript
// User initiates claim
await deviceDiscoveryModel.claimDeviceOwnership(deviceId);

// VC-Exchange protocol runs (automatic)
// - Device signs challenge
// - Credential exchange
// - Ownership verification

// On success: registerDeviceOwner is called
await deviceDiscoveryModel.registerDeviceOwner(deviceId, currentPersonId);
```

### 3. Persistence Phase
```typescript
// DeviceDiscoveryModel.registerDeviceOwner (Line 1889-1930)
const deviceModel = DeviceModel.getInstance();
const result = await deviceModel.persistDeviceOwnership(deviceId, ownerPersonId);

// Creates THREE ONE.core objects:
// 1. Device (versioned) - with owner as isID field
// 2. DeviceSettings (versioned) - references Device by idHash
// 3. DeviceList (versioned) - updated to include deviceIdHash
```

**Device Object Created**:
```typescript
const newDevice: Device = {
  $type$: 'Device',
  owner: personId,  // isID field - makes this a person-specific object
  name: 'ESP32 Device',
  deviceId: 'esp32-abc123',
  deviceType: 'ESP32',
  address: '192.168.1.100',
  port: 49152,
  capabilities: ['led_control'],
  hasValidCredential: true,
  firstSeen: 1234567890,
  lastSeen: 1234567890
};
await storeVersionedObject(newDevice);
```

**Device ID Hash Calculation**:
```typescript
const deviceIdObject = {
  $type$: 'Device',
  owner: personId,
  name: 'ESP32 Device'
};
const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash<Device>;
// Result: "sha256:abc123..." - stable identifier based on owner + name
```

### 4. Room Assignment Phase
```typescript
// User assigns device to room
await organisationModel.addDeviceToRoom(roomHash, deviceId);

// OrganisationModel.addDeviceToRoom (Line 390-450):
// 1. Load Device from DeviceModel
const device = await deviceModel.getDevice(deviceId);

// 2. Calculate deviceIdHash
const deviceIdHash = await calculateIdHashOfObj({
  $type$: 'Device',
  owner: device.owner,
  name: device.name
}) as SHA256IdHash<Device>;

// 3. Add to Room.devices[]
room.devices = [...room.devices, deviceIdHash];
await storeUnversionedObject(room);
```

**Room Object Updated**:
```typescript
const room: Room = {
  $type$: 'Room',
  name: 'Conference Room A',
  description: 'Main meeting space',
  owner: personId,
  department: departmentHash,
  created: 1234567890,
  modified: 1234567891,
  devices: [
    'sha256:abc123...',  // deviceIdHash, NOT plain deviceId!
    'sha256:def456...'
  ]
};
```

### 5. Display Phase
```typescript
// HierarchicalDeviceList.loadHierarchy (Line 281-331)

// 1. Load Device object from hash
const device = await getObject<Device>(deviceIdHash as unknown as SHA256Hash<Device>);

// 2. Get runtime state using deviceId
const runtimeDevice = await deviceModel.getRuntimeDevice(device.deviceId);

// 3. Merge stored + runtime state
const displayDevice = {
  ...device,              // Stored: owner, name, deviceType
  ...runtimeDevice,       // Runtime: online, connected, lastSeen
  organisationPath: path  // From OrganisationModel
};
```

## Critical Hash Calculation Pattern

**ALWAYS use this pattern when working with Device references:**

```typescript
// Calculate Device ID Hash
const deviceIdHash = await calculateIdHashOfObj({
  $type$: 'Device',
  owner: device.owner,    // MUST be the Person ID who owns the device
  name: device.name        // MUST be the device name (isID field)
}) as SHA256IdHash<Device>;
```

**Why This Matters**:
- Device ID hash is based on owner + name (isID fields)
- This makes it stable and predictable
- Room.devices[] MUST store these hashes, not plain deviceId strings
- deviceId (runtime identifier) ≠ deviceIdHash (ONE.core object reference)

## Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         Discovery                                │
│  DeviceDiscoveryModel discovers device via UDP/BTLE             │
│  Device appears in UI as "Available for Claiming"               │
└──────────────────────────┬──────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                    Ownership Claim                               │
│  1. User taps "Take Ownership"                                  │
│  2. claimDeviceOwnership() initiates VC-Exchange                │
│  3. Device signs challenge, exchanges credentials               │
│  4. registerDeviceOwner() called on success                     │
└──────────────────────────┬──────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                       Persistence                                │
│  1. DeviceModel.persistDeviceOwnership() creates:               │
│     - Device (versioned object)                                 │
│     - DeviceSettings (versioned object)                         │
│     - DeviceList updated with deviceIdHash                      │
│  2. Events emitted: onDeviceOwnershipChanged                    │
└──────────────────────────┬──────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                    Room Assignment                               │
│  1. User navigates to room-assignment screen                    │
│  2. Selects room from hierarchy                                 │
│  3. OrganisationModel.addDeviceToRoom():                        │
│     - Calculates deviceIdHash                                   │
│     - Adds to Room.devices[]                                    │
│     - Posts update to organisations channel                     │
└──────────────────────────┬──────────────────────────────────────┘
                           ↓
┌─────────────────────────────────────────────────────────────────┐
│                         Display                                  │
│  1. HierarchicalDeviceList loads hierarchy                      │
│  2. For each room, load devices by deviceIdHash                 │
│  3. Merge stored Device + runtime discovery state               │
│  4. Add organisationPath for display                            │
│  5. Render in hierarchical UI                                   │
└─────────────────────────────────────────────────────────────────┘
```

## Important Patterns

### ✅ CORRECT: Storing Device References in Rooms

```typescript
// OrganisationModel.addDeviceToRoom
const device = await deviceModel.getDevice(deviceId);
const deviceIdHash = await calculateIdHashOfObj({
  $type$: 'Device',
  owner: device.owner,
  name: device.name
}) as SHA256IdHash<Device>;

room.devices = [...room.devices, deviceIdHash];
```

### ❌ INCORRECT: Storing Plain Device IDs

```typescript
// DON'T DO THIS!
room.devices = [...room.devices, deviceId];  // Wrong! This is a plain string
```

### ✅ CORRECT: Loading Devices from Rooms

```typescript
// HierarchicalDeviceList.loadHierarchy
for (const deviceIdHash of room.devices) {
  const device = await getObject<Device>(deviceIdHash as unknown as SHA256Hash<Device>);
  const runtimeDevice = await deviceModel.getRuntimeDevice(device.deviceId);
  // Use merged data
}
```

### ❌ INCORRECT: Using Hash as Device ID

```typescript
// DON'T DO THIS!
for (const deviceIdHash of room.devices) {
  const device = deviceModel.getDevice(deviceIdHash);  // Wrong! Hash ≠ deviceId
}
```

### ✅ CORRECT: Persisting Device Ownership

```typescript
// DeviceDiscoveryModel.registerDeviceOwner
const deviceModel = DeviceModel.getInstance();
await deviceModel.persistDeviceOwnership(deviceId, ownerPersonId);
```

### ❌ INCORRECT: Using AsyncStorage

```typescript
// DON'T DO THIS!
await AsyncStorage.setItem('device_' + deviceId, JSON.stringify(device));
```

## Testing Checklist

- [ ] Device discovered via UDP/BTLE appears in device list
- [ ] "Take Ownership" initiates VC-Exchange protocol
- [ ] Device persisted as ONE.core versioned object after claim
- [ ] DeviceSettings created with correct forDevice reference
- [ ] DeviceList updated with deviceIdHash
- [ ] Room assignment stores deviceIdHash not plain deviceId
- [ ] HierarchicalDeviceList loads devices correctly from rooms
- [ ] Device shows correct organisationPath ("Org - Dept - Room")
- [ ] Removing device from room works correctly
- [ ] Multiple rooms can contain same device
- [ ] Runtime state (online/connected) merges with stored data
- [ ] LED control works for ESP32 devices after authentication
- [ ] Device persists across app restarts
- [ ] Room assignments persist across app restarts

## File Locations

| Component | File Path | Key Lines |
|-----------|-----------|-----------|
| Device Discovery | `src/models/network/DeviceDiscoveryModel.ts` | 1619, 1889 |
| Device Persistence | `src/models/device/DeviceModel.ts` | 413-514 |
| Room Assignment | `src/models/OrganisationModel.ts` | 390-621 |
| Device Display | `src/components/devices/HierarchicalDeviceList.tsx` | 281-331 |
| Device UI Item | `src/components/devices/DeviceItem.tsx` | 169-194 |
| Room Assignment Screen | `app/(screens)/devices/room-assignment.tsx` | 87-114 |
| ESP32 Protocol | `src/models/network/ESP32ConnectionManager.ts` | - |

## Debugging Tips

### Check Device Ownership Status
```typescript
const deviceModel = DeviceModel.getInstance();
const device = await deviceModel.getDevice(deviceId);
console.log('Device owner:', device?.owner);
console.log('Has credential:', device?.hasValidCredential);
```

### Calculate Device ID Hash Manually
```typescript
const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
const hash = await calculateIdHashOfObj({
  $type$: 'Device',
  owner: device.owner,
  name: device.name
});
console.log('Device ID Hash:', hash);
```

### Check Room Device References
```typescript
const room = await getObject<Room>(roomHash);
console.log('Room devices:', room.devices);
// Should see: ['sha256:abc123...', 'sha256:def456...']
// NOT: ['esp32-abc123', 'esp32-def456']
```

### Verify Device in Room
```typescript
const organisationModel = OrganisationModel.getInstance();
const path = await organisationModel.getDeviceOrganisationPath(deviceId);
console.log('Device location:', path);
// Should see: "My Organisation - Engineering - Lab A"
```

## Related Documentation

- [CLAUDE.md](./CLAUDE.md) - Main project documentation
- [ONE Platform Docs](https://github.com/refinio/one) - Core platform concepts
- [Device Types](./src/models/network/deviceTypes.ts) - Device type definitions
- [Object Interfaces](./src/@OneObjectInterfaces.d.ts) - ONE.core object schemas

---

**Last Updated**: 2025-10-18  
**Maintainer**: uvc.one team

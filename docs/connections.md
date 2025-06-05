# Network Connections Architecture

This document describes the architecture and implementation of the network connections stack in Lama. The stack handles device discovery, connections to leute.one servers, and peer-to-peer communication.

## ⚠️ **CURRENT PAIRING STATUS** ⚠️

### **Working Configurations**
- ✅ **edda.one ↔ edda.one**: Perfect bidirectional pairing
- ✅ **edda.one creates invite → lama accepts**: Full pairing and CHUM sync
- ✅ **lama → lama**: IOM (Instance of Mine) pairing works

### **Known Issues**
- ❌ **lama creates invite → edda.one accepts**: Connection setup fails
  - **Problem**: edda.one cannot connect to lama-generated invitations
  - **Impact**: Prevents lama from acting as pairing host for IOP (Instance of Person) connections
  - **Status**: Under investigation - connection flow breaks before pairing handler is called

### **Technical Analysis**

#### **Root Cause Analysis**
The asymmetric pairing behavior indicates a **lama-specific issue** when acting as invitation host:

1. **PairingManager.createInvitation()** ✅ Works - invitation URL generated successfully
2. **ConnectionsModel routing** ❌ Fails - incoming connections from edda.one don't reach lama's handlers
3. **onUnknownConnection handler** ❌ Not triggered - no logs show incoming connection attempts

#### **Key Discoveries**
- **Timing Dependencies**: ConnectionsModel must be initialized **after login completion**, not during app startup
- **Event Handler Registration**: `onPairingSuccess.listen()` vs incorrect `onPairingSuccess()` function call
- **IOM vs IOP Distinction**: Different parameter patterns for `enableConnectionsToPerson()`
  - **IOM**: `enableConnectionsToPerson(remotePersonId, localPersonId)` 
  - **IOP**: `enableConnectionsToPerson(remotePersonId)` (no second parameter)

#### **Implemented Fixes**
1. **LeuteAccessRightsManager**: Moved creation to post-login handler ✅
2. **ConnectionsModel**: Moved initialization to post-login handler ✅  
3. **Event Handler Syntax**: Fixed `.listen()` method call ✅
4. **IOM/IOP Logic**: Added proper distinction in `trustPairingKeys` ✅
5. **onUnknownConnection**: Attempted to register handler via `leuteConnectionsModule` ✅

#### **Remaining Issue**
Despite all fixes, **no connection logs appear** when edda.one tries to connect to lama's invitation. This suggests:
- Network routing issue specific to lama as host
- Missing connection handler registration
- Platform-specific networking limitation

### **Next Steps**
1. **Add comprehensive connection debugging** to trace exactly where the flow breaks
2. **Compare working vs non-working scenarios** in detail
3. **Verify network listener setup** in lama vs edda.one
4. **Document working patterns** for future reference

---

## Architecture Overview

The network stack follows a layered architecture:

```
┌─────────────────────────────────────────────────────────────┐
│                     UI Components                           │
│  NetworkSettings.tsx         NetworkSettingsScreen.tsx      │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Network Hooks                           │
│  useNetworkSettings.ts    useDeviceSettings.ts              │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Service Layer                           │
│  NetworkSettingsService.ts   LeuteConnectService.ts         │
│  DeviceSettingsService.ts    PairingService.ts              │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Model Layer                             │
│  AppModel.ts   ConnectionsModel   DeviceDiscoveryModel      │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Core Libraries                          │
│  @refinio/one.core        @refinio/one.models               │
└─────────────────────────────────────────────────────────────┘
```

## Key Components

### 1. Service Layer

#### NetworkSettingsService

This service centralizes network settings management, including:
- Device discovery settings
- Leute.one connection settings
- Network diagnostics

```typescript
// Main responsibilities
public isLeuteConnected(): boolean
public isDeviceDiscoveryEnabled(): boolean
public setDeviceDiscoveryEnabled(enabled: boolean): Promise<void>
public isDeviceAutoConnectEnabled(): boolean
public setDeviceAutoConnectEnabled(enabled: boolean): Promise<void>
public connectToLeute(): Promise<boolean>
public disconnectFromLeute(): Promise<void>
public runNetworkDiagnostics(): {...}
```

#### LeuteConnectService

Handles connections to leute.one servers:
- Connection establishment and maintenance
- Person-to-person connections
- Connection status events

```typescript
// Main responsibilities
public async connect(): Promise<boolean>
public async disconnect(): Promise<boolean>
public enableConnections(): void
public disableConnections(): void
public getConnections(): ConnectionInfo[]
public isConnectedToPerson(personId: SHA256IdHash<Person>): boolean
public async enableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean>
public async disableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean>
```

#### DeviceSettingsService

Manages device-related settings:
- Device discovery settings
- Device auto-connect settings
- Device association with persons

```typescript
// Main responsibilities
public getSettings(): DeviceSettingsGroup
public async updateSettings(settings: Partial<DeviceSettingsGroup>): Promise<void>
public async setDiscoveryEnabled(enabled: boolean): Promise<void>
public async setDiscoveryPort(port: number): Promise<void>
public async setAutoConnect(enabled: boolean): Promise<void>
public async associateDeviceWithPerson(deviceId: string, personId: SHA256IdHash<Person>): Promise<void>
```

#### PairingService

Facilitates device pairing and invitation management:
- Creating connection invitations
- Processing invitation QR codes
- Managing pairing token lifecycle

```typescript
// Main responsibilities
public async createInvitation(): Promise<Invitation>
public async acceptInvitation(invitation: Invitation): Promise<boolean>
public async invalidateInvitation(invitationId: string): Promise<void>
public async generateInvitationQRCode(): Promise<string>
```

### 2. Model Layer

#### ConnectionsModel (from one.models)

Core model for managing network connections:
- Handles connection protocols
- Manages pairing information
- Tracks connection state

#### DeviceDiscoveryModel

Handles device discovery on the local network:
- UDP-based discovery
- QUIC transport for direct connections
- Device capability negotiation

### 3. Hooks Layer

#### useNetworkSettings

React hook that provides access to network settings and actions:
- Connection status
- Discovery toggles
- Auto-connect toggles
- Network diagnostics

```typescript
// Usage
const {
  leuteConnected,
  discoveryEnabled,
  autoConnectEnabled,
  isLoading,
  error,
  connectToLeute,
  disconnectFromLeute,
  toggleDiscovery,
  toggleAutoConnect
} = useNetworkSettings();
```

### 4. UI Components

#### NetworkSettings

Simple settings component for basic network controls:
- Device discovery toggle
- Link to detailed network settings

#### NetworkSettingsScreen

Detailed network settings screen with multiple tabs:
- Discovery settings tab
- Connection management tab
- Advanced network diagnostics tab
- QR code scanner for pairing

## Connection Flow

### Device Discovery

1. User enables device discovery in settings
2. DeviceDiscoveryModel starts broadcasting UDP packets
3. Discovered devices appear in the connection tab
4. User can associate devices with persons

### Leute.one Connection

1. User initiates connection to leute.one
2. LeuteConnectService connects using ConnectionsModel
3. Connection status is propagated to UI
4. Connected persons appear in the contacts list

### Pairing Flow

#### **Working Flow: edda.one → lama**
1. ✅ edda.one creates invitation via `PairingManager.createInvitation()`
2. ✅ lama connects to invitation via `PairingManager.connectUsingInvitation()`
3. ✅ edda.one calls `PairingManager.acceptInvitation()` 
4. ✅ Both sides emit `onPairingSuccess` with proper parameters
5. ✅ `LeuteAccessRightsManager.trustPairingKeys()` called on both sides
6. ✅ `enableConnectionsToPerson()` establishes CHUM connections
7. ✅ CHUM sync transfers objects and completes pairing

#### **Broken Flow: lama → edda.one**
1. ✅ lama creates invitation via `PairingManager.createInvitation()`
2. ❌ edda.one attempts to connect to lama's invitation - **FAILS HERE**
3. ❌ No connection logs appear in lama
4. ❌ lama's `onUnknownConnection` handler never triggered
5. ❌ Pairing never completes

### **Pairing Implementation Details**

#### **LeuteAccessRightsManager Integration**
```typescript
// Post-login initialization (CRITICAL TIMING)
if (model && !model.leuteAccessRightsManager) {
  model.leuteAccessRightsManager = new LeuteAccessRightsManager(
    model.channelManager,
    model.connections,  // Must be initialized first
    model.leuteModel
  );
}

// Event handler registration
connectionsModel.pairing.onPairingSuccess.listen(  // .listen() NOT direct call
  LeuteAccessRightsManager.trustPairingKeys.bind(this, leuteModel.trust, connectionsModel)
);
```

#### **IOM vs IOP Distinction**
```typescript
const isIOM = localPersonId.toString() === remotePersonId.toString();

if (isIOM) {
    // Same user's devices - provide localPersonId for bidirectional trust
    await connectionsModel.enableConnectionsToPerson(remotePersonId, localPersonId);
} else {
    // Different users - only establish one-way connection  
    await connectionsModel.enableConnectionsToPerson(remotePersonId);
}
```

## Connection Issues and Fixes

### **Resolved Issues** ✅

1. **Timing Dependencies**
   - **Problem**: ConnectionsModel initialized too early (before login)
   - **Fix**: Moved to post-login handler in initialization sequence

2. **Event Handler Syntax** 
   - **Problem**: `onPairingSuccess()` called as function instead of `.listen()`
   - **Fix**: Corrected to use proper event listener registration

3. **Access Rights Manager**
   - **Problem**: Created before dependencies were ready
   - **Fix**: Moved to post-login initialization after ConnectionsModel

4. **IOM/IOP Parameter Confusion**
   - **Problem**: Always passed `localPersonId` to `enableConnectionsToPerson`
   - **Fix**: Added logic to distinguish between same-user and different-user pairings

### **Outstanding Issues** ❌

1. **lama as Invitation Host**
   - **Problem**: Incoming connections from edda.one don't reach lama's connection handlers
   - **Evidence**: No debug logs show connection attempts
   - **Status**: Network/routing issue - connection flow breaks before application layer

### **Current Investigation**

## Implementation Guidelines

1. **Error Handling**: All network operations should have proper error handling with specific error messages
2. **State Management**: Use events to propagate state changes
3. **Offline Mode**: All components should gracefully handle offline scenarios
4. **Security**: Use proper encryption for all network communications
5. **Performance**: Minimize network calls and batch operations when possible

## Integration with one.core and one.models

The network stack integrates with @refinio/one.core and @refinio/one.models libraries:

1. **ConnectionsModel**: Used for all connection management
2. **LeuteModel**: Used for person/identity management
3. **SHA256IdHash**: Used for secure identity representation
4. **PairingManager**: Used for invitation creation and acceptance

## Implementation Progress

### Completed Components

1. **Core Services**
   - ✓ `PairingService` - Handles device pairing and invitation management
   - ✓ Enhanced `LeuteConnectService` - Improved connection management
   - ✓ Updated `NetworkSettingsService` - Integrated with all network components

2. **Hooks Layer**
   - ✓ `usePairing` - New hook for pairing functionality
   - ✓ Enhanced `useNetworkSettings` - Exposed more network capabilities
   
3. **Key Features**
   - ✓ Device Discovery - Toggle for enabling/disabling, port configuration, auto-connect
   - ✓ Leute.one Connections - Connect/disconnect from servers, per-person connection management
   - ✓ Pairing System - Create/accept invitations, QR code URL generation, event handling

### Next Steps

1. **UI Integration**
   - Update NetworkSettingsScreen to use the new pairing hooks
   - Add QR code generator and scanner components
   - Improve connection management UI

2. **Testing**
   - Test with real devices
   - Verify all connection paths
   - Optimize performance of network operations

3. **Additional Documentation**
   - Add code examples for common use cases
   - Create user-facing documentation for connection features
   - Add troubleshooting guide for common issues

## Future Improvements

1. **Mesh Networking**: Add support for device-to-device mesh networking
2. **Connection Prioritization**: Add support for prioritizing connections
3. **Bandwidth Management**: Add controls for managing bandwidth usage
4. **Connection Analytics**: Add detailed connection analytics
5. **Enhanced Diagnostics**: Add more comprehensive network diagnostics 
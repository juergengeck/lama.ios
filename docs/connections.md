# Network Connections Architecture

This document describes the architecture and implementation of the network connections stack in Lama. The stack handles device discovery, connections to leute.one servers, and peer-to-peer communication.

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

1. User requests a pairing invitation
2. PairingService creates invitation through ConnectionsModel
3. QR code is generated and displayed
4. Another device scans the QR code
5. ConnectionsModel validates and accepts the invitation
6. Devices are paired and connection is established

## Connection Issues and Fixes

After analyzing the connection flow, we've identified several issues that are preventing successful connections. This section outlines the problems and proposes solutions.

### Current Issues

1. **Service Registration Problem**
   - DeviceSettingsService is not properly registered with the AppModel's services map
   - When NetworkSettingsScreen tries to access it via `appModel.services?.get('deviceSettings')`, it returns null
   - This forces fallback to hooks which don't properly update all state

2. **State Synchronization Failure**
   - After connecting to the commserver (switch), the connection state isn't properly propagated:
     ```
     Connection model state: {"newRoutesEnabled": true, "onlineState": true}
     Network settings state: {"autoConnectEnabled": false, "discoveryEnabled": false, "leuteConnected": false}
     ```
   - NetworkSettingsService is unaware of the successful commserver connection

3. **Incomplete Connection Establishment**
   - The app successfully connects to the commserver (switch) but fails to establish data paths:
     ```
     Active connections: 0
     ```
   - After commserver connection, no additional connections are being established

4. **Missing Event Propagation**
   - LeuteConnectService reports successful connection, but NetworkSettingsService isn't notified
   - Events aren't flowing properly between service layers

### Required Fixes

1. **Fix DeviceSettingsService Registration**

   ```typescript
   // In AppModel.ts - make sure DeviceSettingsService is properly registered
   
   /**
    * Initialize device settings service and register it with services map
    */
   private async initializeDeviceSettingsService(): Promise<void> {
     try {
       // Create device settings service
       const deviceSettingsService = new DeviceSettingsService();
       await deviceSettingsService.init();
       
       // Register with services map
       this.services.set('deviceSettings', deviceSettingsService);
       console.log('[AppModel] DeviceSettingsService registered successfully');
     } catch (error) {
       console.error('[AppModel] Failed to initialize DeviceSettingsService:', error);
     }
   }
   
   // Call this during AppModel initialization
   public async init(): Promise<boolean> {
     // Existing initialization code...
     
     // Initialize and register DeviceSettingsService
     await this.initializeDeviceSettingsService();
     
     // Continue with other initialization...
   }
   ```

2. **Improve State Synchronization**

   ```typescript
   // In NetworkSettingsService.ts - enhance synchronization to check LeuteConnectService directly
   
   /**
    * Synchronize internal state with device settings and LeuteConnectService
    */
   private _syncWithDeviceSettings(): void {
     try {
       // Check device settings service first
       const deviceSettingsAvailable = !!this._deviceSettingsService;
       console.log(`[NetworkSettingsService] Device settings service available: ${deviceSettingsAvailable}`);
       
       // Even if device settings are unavailable, sync with LeuteConnectService
       const leuteConnected = this._leuteConnectService.isConnected;
       
       // Get connection status directly from ConnectionsModel if possible
       let onlineState = false;
       const appModel = ModelService.getModel();
       if (appModel?.connections) {
         onlineState = !!appModel.connections.onlineState;
       }
       
       // Log current state
       console.log('[NetworkSettingsService] Current connection state:', {
         leuteServiceConnected: leuteConnected,
         connectionsModelOnline: onlineState
       });
       
       // Force consistent state
       if (leuteConnected && this.onNetworkStateChanged) {
         console.log('[NetworkSettingsService] Forcing connection state update to:', leuteConnected);
         this.onNetworkStateChanged.emit(leuteConnected);
       }
     } catch (error) {
       console.error('[NetworkSettingsService] Error in _syncWithDeviceSettings:', error);
     }
   }
   ```

3. **Improve Connection Establishment**

   ```typescript
   // In NetworkSettingsScreen.tsx - after commserver connection success
   
   // After successful commserver connection
   if (connectionSuccess) {
     console.log('Attempting to establish data path connections...');
     
     try {
       // Ensure connections are enabled
       if (appModel.connections) {
         appModel.connections.newRoutesEnabled = true;
         
         // Force token-based connection if needed
         if (typeof appModel.connections.enableConnection === 'function' && connectionData.token) {
           console.log('Using token to establish direct connection');
           await appModel.connections.enableConnection(connectionData.token);
         }
         
         // Attempt connection with other parameters
         if (connectionData.publicKey && typeof appModel.connections.connectToPublicKey === 'function') {
           console.log('Using public key to establish connection');
           await appModel.connections.connectToPublicKey(connectionData.publicKey);
         }
       }
     } catch (error) {
       console.error('Error establishing data path connection:', error);
     }
   }
   ```

4. **Add Event Hooks Between Services**

   ```typescript
   // In LeuteConnectService.ts - ensure events propagate
   
   public async connect(): Promise<boolean> {
     // Existing connect code...
     
     // If connection succeeds
     if (connectionEstablished) {
       this._isConnected = true;
       
       // Emit events with multiple attempts to ensure delivery
       this.onConnectionStateChanged.emit(true);
       
       // Log to confirm event was emitted
       console.log('[LeuteConnectService] Emitted onConnectionStateChanged(true)');
       
       // Force notification to NetworkSettingsService if available
       try {
         const networkSettingsService = require('./NetworkSettingsService').getNetworkSettingsService();
         if (networkSettingsService) {
           networkSettingsService.onNetworkStateChanged.emit(true);
           console.log('[LeuteConnectService] Directly notified NetworkSettingsService of connection');
         }
       } catch (notifyError) {
         console.error('[LeuteConnectService] Error notifying NetworkSettingsService:', notifyError);
       }
       
       return true;
     }
     
     return false;
   }
   ```

### Implementation Plan

1. **Phase 1: Service Registration**
   - Fix AppModel to properly register DeviceSettingsService
   - Add diagnostic logging to verify service registration
   - Test service access from NetworkSettingsScreen

2. **Phase 2: State Synchronization**
   - Update NetworkSettingsService to properly sync with LeuteConnectService
   - Enhance event handling to ensure state changes propagate
   - Add redundant state checks to prevent inconsistencies

3. **Phase 3: Connection Establishment**
   - Update NetworkSettingsScreen to use all connection parameters from invitation
   - Improve connection attempt sequence with proper logging
   - Implement connection recovery if first attempt fails

4. **Phase 4: Testing and Verification**
   - Test full connection flow with diagnostic logging
   - Verify state consistency between all services
   - Add runtime verification checks to catch state inconsistencies

### Deviation from Event-Driven Approach and Refactoring Plan

**Current Deviation:**

Analysis of the current `lama` codebase (`PairingService.ts` and `NetworkSettingsScreen.tsx`) has revealed a deviation from the intended event-driven connection handling described above and implemented in the reference `one.leute` application. Specifically:
- `PairingService.acceptInvitation` includes an explicit retry loop with `setTimeout` delays (1 second) to repeatedly check `connectionsModel.connectionsInfo()` after initiating a connection via `connectUsingInvitation`. It also incorrectly marks success based solely on `connectionsModel.onlineState` even if no peer connections are active.
- `NetworkSettingsScreen.tsx` implements a polling mechanism using `setTimeout` with increasing delays (5s, 10s, 20s) to monitor connection status after attempting an invitation acceptance.

This approach violates the `delaysaredumb` rule, introduces unnecessary complexity, and masks potential underlying issues in the connection establishment process that should ideally be handled by `ConnectionsModel` events.

**Refactoring Plan:**

To align `lama` with the `one.leute` reference, the `delaysaredumb` rule, and best practices for using `ConnectionsModel`, the following refactoring will be performed:

1.  **Remove Retries from `PairingService`:**
    -   The `while` loop, associated `setTimeout`, and connection checking logic within `PairingService.acceptInvitation` will be removed.
    -   The function will simply initiate the connection using `connectionsModel.pairing.connectUsingInvitation`.
    -   Success/failure indication will rely entirely on events propagated from `ConnectionsModel`.

2.  **Remove Polling from `NetworkSettingsScreen`:**
    -   The `setTimeout`-based `checkConnectionStatus` loop will be removed from the invitation acceptance flow in `NetworkSettingsScreen.tsx`.
    -   The UI will be updated to react *only* to state changes driven by events from `ConnectionsModel`, likely propagated through existing hooks (`useConnection`, `useNetworkSettings`) and services (`LeuteConnectService`, `NetworkSettingsService`).

3.  **Verify Event Propagation:**
    -   Ensure that `ConnectionsModel` events (e.g., `onConnectionsChange`, `onOnlineStateChange`) are correctly listened to by the relevant services (`LeuteConnectService`) and hooks (`useConnection`), and that these updates reliably propagate to the UI components to reflect the true connection status without manual polling.

This refactoring aims to simplify the connection logic, improve reliability by relying on the core model's events, and adhere to the project's development principles.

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
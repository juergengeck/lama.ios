# Network Connections Architecture

This document describes the architecture and implementation of the network connections stack in Lama. The stack handles device discovery, connections to leute.one servers, and peer-to-peer communication.

## ⚠️ **CURRENT PAIRING STATUS** ⚠️

### **New CommServer Protocol Implementation (December 2024)**
- ✅ **Direct CommServer Protocol**: Implemented direct 5-step CommServer protocol handler
- ✅ **Simplified Architecture**: Replaced complex one.models routing with direct message processing
- ✅ **Immediate Connection Creation**: Connection objects created immediately on communication_request
- 🔄 **Testing Required**: New implementation needs validation with edda.one pairing

### **Previous Issues (Now Resolved)**
- ❌ **lama creates invite → edda.one accepts**: Connection setup failed
  - **Solution**: Implemented direct CommServer protocol handler bypassing routing complexity
- ❌ **Circular dependency in connection initialization**: 
  - **Solution**: Direct protocol processing eliminates dependency cycles

### **New Architecture Benefits**
1. **Direct Protocol Handling**: CommServerProtocol.ts handles all 5 CommServer steps directly
2. **Simplified Coordination**: CommServerManager.ts coordinates between NetworkPlugin and protocol
3. **Immediate Processing**: Connection objects created immediately when communication_request received
4. **No Routing Complexity**: Bypasses complex one.models ConnectionsModel routing system

---

## Architecture Overview

The network stack now follows a simplified, direct protocol architecture:

```
┌─────────────────────────────────────────────────────────────┐
│                     UI Components                           │
│  NetworkSettings.tsx         InviteScreen.tsx               │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Service Layer                           │
│  NetworkSettingsService.ts   InviteManager.ts               │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Direct Protocol Layer                   │
│  CommServerManager.ts     CommServerProtocol.ts             │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Network Layer                           │
│  NetworkPlugin.ts         AppModel.ts                       │
└───────────────────────────┬─────────────────────────────────┘
                           │
┌───────────────────────────┴─────────────────────────────────┐
│                     Core Libraries                          │
│  @refinio/one.core        @refinio/one.models               │
└─────────────────────────────────────────────────────────────┘
```

## Key Components

### 1. Direct Protocol Layer (New)

#### CommServerProtocol

Implements the 5-step CommServer protocol directly:
1. **register**: Register with CommServer using public key
2. **authentication_request**: Handle challenge from CommServer
3. **authentication_response**: Send signed challenge response
4. **authentication_success**: Confirm authentication completion
5. **communication_request**: Process incoming connection requests

```typescript
// Main responsibilities
public handleMessage(message: any): void
public processRegister(message: any): void
public processAuthenticationRequest(message: any): void
public processAuthenticationSuccess(message: any): void
public processCommunicationRequest(message: any): void
private createConnectionFromRequest(message: any): Connection
```

#### CommServerManager

Coordinates between NetworkPlugin and CommServerProtocol:
- Manages multiple CommServer connections
- Provides event forwarding and connection statistics
- Handles connection lifecycle

```typescript
// Main responsibilities
public handleMessage(connectionId: string, message: any): void
public getStats(): CommServerStats
public getActiveConnections(): Connection[]
public setIdentity(publicKey: string, privateKey: string): void
public on(event: string, callback: Function): void
```

### 2. Service Layer (Updated)

#### NetworkSettingsService

Updated to work with CommServerManager instead of ConnectionsModel:
- Simplified connection management
- Direct access to CommServer statistics
- Streamlined pairing flow

```typescript
// Updated responsibilities
public getCommServerStats(): CommServerStats
public getActiveConnections(): Connection[]
public isCommServerConnected(): boolean
```

#### InviteManager

Handles invitation creation and processing:
- Creates invitation URLs for pairing
- Processes incoming invitations
- Manages invitation lifecycle

```typescript
// Main responsibilities
public async generateInvitationUrl(): Promise<string>
public async connectUsingInvitation(invitation: any): Promise<boolean>
public parseInvitationUrl(url: string): InvitationData
```

### 3. Model Layer (Simplified)

#### AppModel

Now uses CommServerManager directly instead of complex ConnectionsModel:
- Simplified initialization sequence
- Direct CommServer message handling
- Event-driven connection management

```typescript
// Updated responsibilities
public handleCommServerMessage(connectionId: string, message: any): void
public getCommServerStats(): CommServerStats
public getActiveConnections(): Connection[]
public setCommServerIdentity(publicKey: string, privateKey: string): void
```

### 4. Network Layer

#### NetworkPlugin

Handles low-level network communication:
- WebSocket connection management
- Message routing to CommServerManager
- Connection state tracking

```typescript
// Main responsibilities
public onMessage(callback: (connectionId: string, message: any) => void): void
public send(connectionId: string, message: any): void
public getConnectionState(connectionId: string): string
```

## Protocol Flow

### Invitation Creation Flow
1. User opens InviteScreen
2. InviteScreen calls InviteManager.generateInvitationUrl()
3. InviteManager uses CommServerManager to create invitation
4. CommServerProtocol handles CommServer registration
5. Invitation URL generated with token and public key

### Invitation Acceptance Flow
1. User scans/enters invitation URL
2. NetworkSettingsService.acceptInvitationFromUrl() called
3. InviteManager.connectUsingInvitation() processes invitation
4. CommServerManager establishes connection to target
5. CommServerProtocol handles authentication sequence
6. communication_request triggers Connection object creation
7. Connection object immediately available for use

### Message Processing Flow
1. NetworkPlugin receives WebSocket message
2. Message routed to AppModel.handleCommServerMessage()
3. AppModel delegates to CommServerManager.handleMessage()
4. CommServerManager routes to appropriate CommServerProtocol
5. CommServerProtocol processes message and creates Connection if needed
6. Events emitted for connection establishment

## Benefits of New Architecture

1. **Simplified Flow**: Direct protocol handling eliminates complex routing
2. **Immediate Processing**: Connection objects created immediately on communication_request
3. **No Circular Dependencies**: Direct protocol processing eliminates dependency cycles
4. **Better Debugging**: Clear, linear message flow easier to trace
5. **Reduced Complexity**: Fewer layers and abstractions to maintain

## Testing Strategy

The new implementation includes comprehensive test coverage:
- Unit tests for CommServerProtocol message handling
- Integration tests for CommServerManager coordination
- End-to-end tests for complete pairing flow
- Real message examples from logs for validation

## Migration Notes

The new architecture maintains compatibility with existing UI components while simplifying the underlying implementation. Key changes:
- NetworkSettingsService updated to use CommServerManager
- AppModel simplified to use direct protocol handling
- ConnectionsModel dependency removed from critical path
- Event handling streamlined for better reliability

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
# Network Architecture in Lama Application

This document outlines the complete multi-transport network architecture in the Lama application, which uses `@refinio/one.models` as the underlying protocol implementation. Understanding this layered architecture is critical for debugging connection issues and extending transport capabilities.

## High-Level Overview

The networking stack is a **multi-layered architecture** designed to support multiple transport types while maintaining compatibility with the one.models protocol framework. The architecture follows a clear separation of concerns:

```mermaid
graph TD
    A[Application Layer: React Native UI] --> B[AppModel: Central Coordination];
    B --> C[TransportManager: Multi-transport Coordinator];
    C --> D[CommServerTransport: ITransport Implementation];
    D --> E[ConnectionsModel: Actual CommServer Implementation];
    E --> F[NetworkPlugin: WebSocket Management];
    F --> G[Plugin Chain: Promise → KeepAlive → Fragmentation → Encryption];
    G --> H[Physical Layer: WebSocket Connection];
```

## Layered Architecture Components

### **1. TransportManager** (Top Level)
**Location**: `src/models/network/TransportManager.ts`
**Role**: Multi-transport coordination and management

**Responsibilities**:
- **Transport Registration**: Manages multiple transport types (CommServer, UDP P2P, BLE, future transports)
- **Transport Selection**: Chooses optimal transport based on preferences and target capabilities
- **Event Coordination**: Bridges events between transports and upper application layers
- **Lifecycle Management**: Handles initialization, shutdown, and failover for all transports
- **Connection Routing**: Routes connection requests to appropriate transport implementations

**Architecture Philosophy**:
```typescript
// TransportManager will eventually manage a plethora of different comms channels:
// - CommServerTransport: Legacy WebSocket-based CommServer approach
// - P2PTransport: UDP discovery and direct local network connections  
// - BLETransport: Offline Bluetooth Low Energy communication
// - Future transports can be added without changing existing architecture
```

### **2. CommServerTransport** (ITransport Implementation)
**Location**: `src/models/network/transports/ConnectionsModelTransport.ts`
**Role**: CommServer transport wrapper implementing ITransport interface

**Responsibilities**:
- **Interface Compliance**: Implements ITransport interface for TransportManager compatibility
- **ConnectionsModel Management**: Wraps and manages the actual ConnectionsModel instance
- **Event Bridging**: Bridges autonomous ConnectionsModel events to transport interface
- **Configuration Management**: Handles CommServer-specific configuration and lifecycle
- **Quality Reporting**: Provides transport-specific capabilities and connection quality metrics

**Key Features**:
```typescript
// CommServerTransport implements our legacy CommServer approach:
// - Wraps ConnectionsModel to conform to unified ITransport interface
// - Manages ConnectionsModel lifecycle (init, shutdown, error handling)
// - Bridges ConnectionsModel's autonomous events to TransportManager
// - Provides CommServer-specific capabilities and quality reporting
```

### **3. ConnectionsModel** (Actual Implementation)
**Location**: `@refinio/one.models/lib/models/ConnectionsModel.js`
**Role**: Real one.models CommServer protocol implementation

**Responsibilities**:
- **Protocol Implementation**: Handles all CommServer protocol details autonomously
- **WebSocket Management**: Manages WebSocket connections via NetworkPlugin
- **Pairing Protocol**: Implements device pairing and authentication flows
- **Encryption & Security**: Handles authentication, encryption, and access control
- **Event Emission**: Emits events for connection state changes and protocol events

**Configuration** (Current Production Settings):
```typescript
{
  commServerUrl: 'wss://comm10.dev.refinio.one',
  acceptIncomingConnections: true,    // ✅ Required for pairing protocol
  establishOutgoingConnections: true, // ✅ Required for pairing protocol  
  allowPairing: true,                 // ✅ Required for pairing protocol
  acceptUnknownInstances: true,       // ✅ Accept pairing from unknown instances
  acceptUnknownPersons: false,        // ✅ Security: Only known persons
  allowDebugRequests: true,
  pairingTokenExpirationDuration: 60000 * 15 // 15 minutes like one.leute
}
```

**Architecture Philosophy**:
```typescript
// ConnectionsModel IS the actual implementation of CommServer based communications:
// - Handles all CommServer protocol details without external coordination
// - Manages WebSocket connections autonomously via NetworkPlugin
// - Implements pairing, authentication, encryption protocols
// - Emits events for connection state changes and protocol completion
// - Requires no external coordination once configured and started
```

## Component Relationships

### **Data Flow** (Outgoing Messages)
```
Application → AppModel → TransportManager → CommServerTransport → ConnectionsModel → NetworkPlugin → WebSocket
```

### **Event Flow** (Incoming Events)
```
WebSocket → NetworkPlugin → ConnectionsModel → CommServerTransport → TransportManager → AppModel → Application
```

### **Initialization Sequence**
```
1. AppModel creates TransportManager with dependencies
2. TransportManager creates CommServerTransport with ConnectionsModel
3. CommServerTransport configures ConnectionsModel with proper settings
4. TransportManager.init() → CommServerTransport.init() → ConnectionsModel.init()
5. Event bridging established for autonomous operation
6. System ready for connections and pairing
```

## Transport Interface Abstraction

The `ITransport` interface provides a unified API for all transport types:

```typescript
interface ITransport {
  readonly type: TransportType;
  status: TransportStatus;
  
  // Lifecycle
  init(): Promise<void>;
  shutdown(): Promise<void>;
  
  // Connections
  connect(target: ConnectionTarget): Promise<any>;
  disconnect(connectionId: string): Promise<void>;
  
  // Capabilities
  getCapabilities(): TransportCapabilities;
  getConnectionQuality(connectionId: string): Promise<ConnectionQuality>;
  
  // Events
  onConnectionEstablished: OEvent<(connection: any) => void>;
  onConnectionClosed: OEvent<(connectionId: string, reason?: string) => void>;
  onStatusChanged: OEvent<(status: TransportStatus) => void>;
}
```

This abstraction allows the TransportManager to:
- Treat all transports uniformly regardless of underlying implementation
- Add new transport types without changing existing code
- Implement transport selection and failover logic generically
- Provide unified connection management across all transport types 
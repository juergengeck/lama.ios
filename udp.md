# Modern UDP Module for React Native

## Overview

This document outlines the design for a modern UDP implementation for React Native using native networking APIs directly, replacing the outdated `react-native-udp` package and its dependency on `CocoaAsyncSocket`.

## Implementation

We've created a modern UDP implementation using:

1. **iOS**: Network.framework (introduced in iOS 12)
2. **C++ TurboModule**: For better performance and type safety
3. **TypeScript Interface**: For a clean, modern API

## Files Created

### iOS Native Implementation

- `ios/UDPModule/UDPModuleSpec.h` - TurboModule specification
- `ios/UDPModule/UDPModule.mm` - C++ implementation using Network.framework
- `ios/UDPModule/UDPModulePackage.h` - TurboModule package header
- `ios/UDPModule/UDPModulePackage.mm` - TurboModule package implementation

### JavaScript Interface

- `src/UDPModule.ts` - TypeScript interface with compatibility layer

## Architecture

### iOS Implementation

The iOS implementation uses Network.framework, which provides modern networking capabilities:

- `NWConnection` for UDP socket connections
- `NWListener` for receiving UDP datagrams
- Pure C++ implementation without Objective-C dependencies

### Android Implementation

The Android implementation will use Java's networking APIs directly:

- `DatagramSocket` and `DatagramPacket` for UDP communication
- Native Java implementation

### TurboModule Integration

The module is implemented as a TurboModule to take advantage of the new React Native architecture:

- Type-safe interfaces using C++ specs
- Direct C++ to native code communication
- Improved performance through JSI

## API Design

The UDP module exposes the following methods:

```typescript
// Create a UDP socket
createSocket(options: UDPSocketOptions): UDPSocket;

// Socket methods
bind(port: number, address?: string): Promise<void>;
send(data: Uint8Array | string, port: number, address: string): Promise<void>;
close(): Promise<void>;

// Event handling
on(event: 'message' | 'listening' | 'close' | 'error', listener: Function): this;
```

## Proposed Model-Based Architecture

### Motivation

The current implementation of UDP and QUIC transport in the application has several issues:

1. **Inconsistent Patterns**: Network components don't follow the established model pattern used throughout the app
2. **Initialization Complexity**: Direct initialization leads to timing issues and "already initialized" errors
3. **Poor Integration**: Standalone utilities don't integrate well with the app's lifecycle management
4. **Maintenance Challenges**: Different patterns make the codebase harder to maintain

### Proposed Solution: QuicModel

We propose creating a proper `QuicModel` following the one.models pattern that would manage QUIC transport and UDP functionality:

```typescript
/**
 * QuicModel - Manages QUIC transport and UDP functionality
 * 
 * Follows the one.models pattern for consistency with other models
 * Provides a single point of initialization and management for QUIC and UDP
 */
export class QuicModel extends BaseModel {
  private _quicTransport: QuicTransport | null = null;
  private _udpManager: UDPManager | null = null;
  
  // Events
  public readonly onQuicReady = new OEvent<() => void>();
  public readonly onUdpReady = new OEvent<() => void>();
  public readonly onQuicError = new OEvent<(error: Error) => void>();
  
  constructor() {
    super();
  }
  
  /**
   * Initialize the QUIC model
   */
  async init(): Promise<void> {
    try {
      // Initialize QUIC transport
      await this.initQuicTransport();
      
      // Initialize UDP manager
      await this.initUdpManager();
    } catch (error) {
      this.onQuicError.emit(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
  
  /**
   * Initialize QUIC transport
   */
  private async initQuicTransport(): Promise<void> {
    // Create and initialize QUIC transport
    const transport = new ExpoQuicTransport();
    setPlatformForQt(transport);
    this._quicTransport = transport;
    this.onQuicReady.emit();
  }
  
  /**
   * Initialize UDP manager
   */
  private async initUdpManager(): Promise<void> {
    this._udpManager = new UDPManager();
    await this._udpManager.init();
    this.onUdpReady.emit();
  }
  
  /**
   * Get QUIC transport instance
   */
  get quicTransport(): QuicTransport {
    if (!this._quicTransport) {
      throw new Error('QUIC transport not initialized');
    }
    return this._quicTransport;
  }
  
  /**
   * Get UDP manager instance
   */
  get udpManager(): UDPManager {
    if (!this._udpManager) {
      throw new Error('UDP manager not initialized');
    }
    return this._udpManager;
  }
  
  /**
   * Create a UDP socket
   */
  createUdpSocket(options: UDPSocketOptions = {}): UDPSocket {
    return this.udpManager.createSocket(options);
  }
  
  /**
   * Shutdown QUIC components
   */
  async shutdown(): Promise<void> {
    // Shutdown UDP manager
    if (this._udpManager) {
      await this._udpManager.shutdown();
      this._udpManager = null;
    }
    
    // Shutdown QUIC transport
    if (this._quicTransport) {
      // Close any open connections
      this._quicTransport = null;
    }
  }
}
```

### UDPManager Class

```typescript
/**
 * UDPManager - Manages UDP sockets
 */
export class UDPManager {
  private _sockets: Map<number, UDPSocket> = new Map();
  private _nextSocketId: number = 1;
  
  // Events
  public readonly onSocketCreated = new OEvent<(socket: UDPSocket) => void>();
  public readonly onSocketClosed = new OEvent<(socketId: number) => void>();
  
  constructor() {}
  
  /**
   * Initialize the UDP manager
   */
  async init(): Promise<void> {
    // Initialization logic
  }
  
  /**
   * Create a UDP socket
   */
  createSocket(options: UDPSocketOptions = {}): UDPSocket {
    const socket = new UDPSocket(options);
    const socketId = this._nextSocketId++;
    
    this._sockets.set(socketId, socket);
    this.onSocketCreated.emit(socket);
    
    // Handle socket closure
    socket.on('close', () => {
      this._sockets.delete(socketId);
      this.onSocketClosed.emit(socketId);
    });
    
    return socket;
  }
  
  /**
   * Close all sockets
   */
  async shutdown(): Promise<void> {
    const closePromises = Array.from(this._sockets.values()).map(socket => socket.close());
    await Promise.all(closePromises);
    this._sockets.clear();
  }
}
```

### Integration with AppModel

The QuicModel would be integrated with the AppModel, following the same pattern as all other models in the system:

```typescript
export class AppModel extends Model {
  // Existing models
  public readonly leuteModel: LeuteModel;
  public readonly channelManager: ChannelManager;
  public readonly topicModel: TopicModel;
  // Add QuicModel
  public readonly quicModel: QuicModel;
  
  constructor(commServerUrl: string) {
    super();
    // Initialize other models
    this.leuteModel = new LeuteModel(commServerUrl);
    this.channelManager = new ChannelManager();
    this.topicModel = new TopicModel();
    
    // Initialize QuicModel
    this.quicModel = new QuicModel();
    
    // Register QuicModel with model registry
    this.registerModel('quic', this.quicModel);
  }
  
  async init(): Promise<void> {
    // Initialize QUIC model first to ensure QUIC capabilities
    // are available to other models that might need them
    await this.quicModel.init();
    
    // Initialize other models that might depend on QUIC functionality
    await this.leuteModel.init();
    await this.channelManager.init();
    await this.topicModel.init();
    
    // Set up cross-model dependencies
    this.setupModelDependencies();
    
    // Emit ready event
    this.onReady.emit();
  }
  
  private setupModelDependencies(): void {
    // Example: DeviceDiscoveryManager can now use QuicModel instead of direct QUIC access
    if (this.deviceModel?.discoveryManager) {
      this.deviceModel.discoveryManager.setQuicModel(this.quicModel);
    }
    
    // Other models can access QUIC functionality through the QuicModel
    // This centralizes QUIC access and prevents duplicate initialization
  }
  
  /**
   * Access to QUIC transport through the QuicModel
   * This provides a convenient shorthand while maintaining proper architecture
   */
  get quicTransport(): QuicTransport {
    return this.quicModel.quicTransport;
  }
  
  /**
   * Create a UDP socket through the QuicModel
   * This provides a convenient shorthand while maintaining proper architecture
   */
  createUdpSocket(options: UDPSocketOptions = {}): UDPSocket {
    return this.quicModel.createUdpSocket(options);
  }
  
  async shutdown(): Promise<void> {
    // Shutdown in reverse order of initialization
    await this.topicModel.shutdown();
    await this.channelManager.shutdown();
    await this.leuteModel.shutdown();
    
    // Shutdown QUIC model last
    await this.quicModel.shutdown();
  }
}
```

### Usage Examples

#### Device Discovery Using QuicModel

```typescript
export class DeviceDiscoveryManager {
  private quicModel: QuicModel | null = null;
  
  setQuicModel(quicModel: QuicModel): void {
    this.quicModel = quicModel;
  }
  
  async startDiscovery(): Promise<void> {
    if (!this.quicModel) {
      throw new Error('QuicModel not set');
    }
    
    // Use QUIC transport from QuicModel
    const quicTransport = this.quicModel.quicTransport;
    
    // Start discovery using QUIC transport
    await quicTransport.startBroadcasting({
      port: DISCOVERY_PORT,
      message: JSON.stringify({ type: 'discovery' })
    });
  }
}
```

#### Using UDP in Components

```typescript
import { useAppModel } from '../hooks/useAppModel';

function NetworkComponent() {
  const appModel = useAppModel();
  const [messages, setMessages] = useState<string[]>([]);
  
  useEffect(() => {
    // Create UDP socket through AppModel
    const socket = appModel.createUdpSocket({ type: 'udp4' });
    
    // Bind to port
    socket.bind(12345);
    
    // Listen for messages
    socket.on('message', (msg, rinfo) => {
      setMessages(prev => [...prev, `${rinfo.address}:${rinfo.port} - ${msg}`]);
    });
    
    return () => {
      // Close socket when component unmounts
      socket.close();
    };
  }, [appModel]);
  
  return (
    <View>
      {messages.map((msg, i) => (
        <Text key={i}>{msg}</Text>
      ))}
    </View>
  );
}
```

### Benefits of the Model-Based Approach

1. **Consistent Architecture**: Follows the same pattern as other models in the application
2. **Centralized Initialization**: Single point of initialization prevents duplicate initialization issues
3. **Lifecycle Management**: Proper shutdown and cleanup of resources
4. **Event-Based Communication**: Uses the OEvent pattern for consistent event handling
5. **Dependency Injection**: Models can be easily injected where needed
6. **Testability**: Easier to mock and test in isolation
7. **Error Handling**: Centralized error handling and reporting
8. **Clear Separation of Concerns**: The QuicModel focuses specifically on QUIC and UDP functionality, avoiding mixing with other network concerns

### Migration Strategy

1. **Create the QuicModel**: Implement the QuicModel and UDPManager classes
2. **Update AppModel**: Add the QuicModel to the AppModel
3. **Update Initialization**: Modify the initialization process to use the QuicModel
4. **Refactor Existing Code**: Update code that directly uses QUIC transport or UDP to use the QuicModel
5. **Remove Standalone Implementations**: Once migration is complete, remove or deprecate standalone implementations

This model-based architecture provides a more consistent, maintainable, and robust approach to managing QUIC and UDP functionality in the application.

## Benefits Over react-native-udp

1. **Modern Native APIs**: Uses Network.framework instead of the outdated CocoaAsyncSocket
2. **Better Performance**: Implemented as a TurboModule for direct C++ to native communication
3. **Type Safety**: Full TypeScript definitions and C++ type checking
4. **Maintainability**: Clean, modern codebase without legacy dependencies
5. **Future-Proof**: Compatible with the new React Native architecture

## Next Steps

1. Implement the Android version using Java's DatagramSocket
2. Add comprehensive tests
3. Create a migration guide for users of react-native-udp
4. Add support for additional UDP features (TTL, etc.)

## Integration Guide

To integrate this module into your React Native project:

1. Add the native files to your iOS project
2. Register the TurboModule in your AppDelegate
3. Import the TypeScript interface
4. Use the module in your JavaScript/TypeScript code 
# Bluetooth Low Energy (BLE) TurboModule for React Native

This document outlines the architecture and implementation of a Bluetooth Low Energy (BLE) TurboModule for React Native applications using the New Architecture (Fabric) with JSI.

## Architecture Overview

The BLE TurboModule follows React Native's New Architecture pattern and provides direct JavaScript-to-native communication using JSI (JavaScript Interface), bypassing the traditional bridge for improved performance.

### Key Components

1. **JavaScript API Layer** - Provides a clean, promise-based interface for React Native applications
2. **C++ Spec (BLEModuleSpec)** - Defines the interface between JavaScript and native code
3. **TurboModule Implementation (BLEModuleTurbo)** - JSI binding layer that connects JS calls to native implementation
4. **Native Module (BLEModule)** - Objective-C implementation that handles BLE operations
5. **BLE Manager (BLEManager)** - Core manager that interfaces with CoreBluetooth framework

### Data Flow

```
React Native App → JavaScript API → JSI → BLEModuleTurbo → BLEModule → BLEManager → CoreBluetooth
```

## Module Capabilities

The BLE TurboModule will provide the following core capabilities:

1. **Device Discovery**
   - Scan for BLE devices
   - Filter devices by service UUIDs or names
   - Get signal strength (RSSI)
   - Handle device discovery events

2. **Connection Management**
   - Connect to devices
   - Maintain and monitor connections
   - Disconnect handling
   - Automatic reconnection options

3. **Service & Characteristic Interactions**
   - Discover services
   - Read/write characteristics
   - Subscribe to notifications
   - Handle MTU negotiation

4. **Permission Management**
   - Request and verify Bluetooth permissions
   - Handle system Bluetooth state changes

## Implementation Details

### Native Components (iOS)

#### BLEModuleSpec.h

Defines the C++ abstract interface for the TurboModule:
- Device scanning methods
- Connection methods
- Data transfer methods
- Permission handling methods

#### BLEModule.h/.mm

Objective-C class that:
- Implements the RCTTurboModule protocol
- Exposes methods to JavaScript
- Manages the BLEManager instance

#### BLEManager.h/.m

Core Bluetooth functionality:
- Implements CBCentralManagerDelegate and CBPeripheralDelegate
- Manages device discovery and connections
- Handles characteristic operations
- Maintains state of connected peripherals

#### BLEModuleTurbo.h/.mm

JSI binding layer that:
- Implements the BLEModuleSpec
- Converts between JSI values and native types
- Handles promises and callbacks

### JavaScript API

```javascript
// High-level API (simplified example)
const BLE = {
  // Initialization
  initialize(): Promise<void>,
  
  // Scanning
  startScan(options?: ScanOptions): Promise<void>,
  stopScan(): Promise<void>,
  
  // Connection
  connect(deviceId: string): Promise<Device>,
  disconnect(deviceId: string): Promise<void>,
  
  // Data operations
  discoverServices(deviceId: string): Promise<Service[]>,
  readCharacteristic(deviceId: string, serviceUuid: string, charUuid: string): Promise<Uint8Array>,
  writeCharacteristic(deviceId: string, serviceUuid: string, charUuid: string, data: Uint8Array, withResponse: boolean): Promise<void>,
  startNotifications(deviceId: string, serviceUuid: string, charUuid: string): Promise<void>,
  stopNotifications(deviceId: string, serviceUuid: string, charUuid: string): Promise<void>,
  
  // Events
  onStateChange(listener: (state: BluetoothState) => void): Subscription,
  onDeviceFound(listener: (device: Device) => void): Subscription,
  onDeviceConnected(listener: (deviceId: string) => void): Subscription,
  onDeviceDisconnected(listener: (deviceId: string) => void): Subscription,
  onCharacteristicValueChanged(listener: (deviceId: string, serviceUuid: string, charUuid: string, value: Uint8Array) => void): Subscription,
};
```

## Dependency Management

The module will be packaged as a local pod for iOS development:

```ruby
# BLEModule.podspec
Pod::Spec.new do |s|
  s.name         = "BLEModule"
  s.version      = "0.1.0"
  s.summary      = "Bluetooth Low Energy TurboModule for React Native"
  
  # Standard Pod configuration
  s.homepage     = "https://yourorganization.com"
  s.license      = "MIT"
  s.author       = { "Your Name" => "your.email@example.com" }
  s.platform     = :ios, "13.0"  # iOS 13+ for best BLE support
  
  s.source       = { :git => "https://github.com/yourusername/BLEModule.git", :tag => "#{s.version}" }
  s.source_files = "*.{h,m,mm}"
  
  # React Native dependencies
  s.dependency "React-Core"
  s.dependency "React-jsi"
  s.dependency "React-callinvoker"
  s.dependency "ReactCommon"
  s.dependency "React-NativeModulesApple"
  
  # Configure build settings for proper C++ support
  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => "$(PODS_ROOT)/Headers/Public/React-Core $(PODS_ROOT)/Headers/Public/React-jsi $(PODS_ROOT)/Headers/Public/React-callinvoker $(PODS_ROOT)/Headers/Public/ReactCommon $(PODS_ROOT)/Headers/Public/React-NativeModulesApple",
    "CLANG_CXX_LANGUAGE_STANDARD" => "c++17",
    "CLANG_CXX_LIBRARY" => "libc++"
  }
end
```

## Integration with React Native Project

The module will be integrated using an Expo config plugin that:
1. Copies native module files to the iOS build directory
2. Adds necessary permissions to Info.plist
3. Links the module in the Podfile

## Implementation Roadmap

1. Setup module structure and basic files
2. Implement core device scanning functionality
3. Add connection management
4. Implement service and characteristic operations
5. Add permission handling and event system
6. Create JavaScript API wrapper
7. Add comprehensive error handling
8. Write tests and documentation
9. Performance optimization

## Considerations & Challenges

1. **Memory Management** - Proper cleanup of resources when devices disconnect
2. **Background Mode** - Supporting connections in background mode
3. **Error Handling** - Robust error propagation from native to JavaScript
4. **Permissions** - Handling of Bluetooth permission changes
5. **Compatibility** - Ensuring compatibility with various iOS versions
6. **Performance** - Efficient handling of large data transfers 
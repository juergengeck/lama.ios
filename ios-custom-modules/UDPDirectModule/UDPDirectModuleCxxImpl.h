#pragma once

#include "UDPDirectModuleSpecJSI.h"
#import "UDPDirectModule.h"

namespace facebook {
namespace react {

// Forward declare RCTBridge
@class RCTBridge;

#warning "COMPILING THIS EXACT UDPDirectModuleCxxImpl.h - MARKER 12345"

// Create a concrete implementation of the abstract NativeUdpModuleCxxSpecJSI class
// The base class is defined in the generated UDPDirectModuleSpecJSI.h (codegen output)
class UDPDirectModuleCxxImpl : public facebook::react::NativeUdpModuleCxxSpecJSI {
public:
  UDPDirectModuleCxxImpl(std::shared_ptr<facebook::react::CallInvoker> jsInvoker, RCTBridge *bridge);
  UDPDirectModuleCxxImpl(UDPDirectModule* objcModule);
  
  // Socket Management
  jsi::Value createSocket(jsi::Runtime &rt, jsi::Object options) override;
  jsi::Value bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address) override;
  jsi::Value close(jsi::Runtime &rt, jsi::String socketId) override;
  jsi::Value closeAllSockets(jsi::Runtime &rt) override;
  
  // Data Transmission
  jsi::Value send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data, double port, jsi::String address, std::optional<jsi::Object> options) override;
  jsi::Value sendFromArrayBuffer(jsi::Runtime &rt, jsi::String socketId, double bufferId, double offset, double length, double port, jsi::String address, std::optional<jsi::Object> options) override;
            
  // Buffer Management (for zero-copy)
  jsi::Value createSharedArrayBuffer(jsi::Runtime &rt, double size) override;
  jsi::Value releaseSharedArrayBuffer(jsi::Runtime &rt, double bufferId) override;
  jsi::Value getSharedBufferObject(jsi::Runtime &rt, double bufferId) override;
            
  // Network Information
  jsi::Array getLocalIPAddresses(jsi::Runtime &rt) override;
  jsi::Value address(jsi::Runtime &rt, jsi::String socketId) override;
  
  // Socket Options
  jsi::Value setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool flag) override;
  jsi::Value setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) override;
  jsi::Value setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) override;
  jsi::Value setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag) override;
  jsi::Value setMulticastInterface(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastInterfaceAddress) override;
  
  // Multicast Operations
  jsi::Value addMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) override;
  jsi::Value dropMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) override;
  
  // Event Handling
  jsi::Value setDataEventHandler(jsi::Runtime &rt, jsi::String socketId) override;
  
  // Optional: For releasing ports if needed
  jsi::Value forciblyReleasePort(jsi::Runtime &rt, double port) override;
  
  // Event Emitter support
  void addListener(jsi::Runtime &rt, jsi::String eventName) override;
  void removeListeners(jsi::Runtime &rt, double count) override;
  
  // Constants
  jsi::Object getConstants(jsi::Runtime &rt) override;

  // TurboModule Invalidation - REMOVED invalidate() as it's not in base TurboModule for this RN version
  // void invalidate() override;

private:
  __weak UDPDirectModule* objcModule_;
};

} // namespace react
} // namespace facebook 
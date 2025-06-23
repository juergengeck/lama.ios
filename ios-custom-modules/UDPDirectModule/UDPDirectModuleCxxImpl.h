#pragma once

// Standard C++ Headers
#include <optional>
#include <memory>

// React Native / JSI / Codegen Headers - use ReactCodegen public header
#include <ReactCodegen/UDPDirectModuleSpecJSI.h>
#include <ReactCommon/TurboModuleUtils.h>
#include <jsi/jsi.h>

// Forward declare the Objective-C socket manager
#ifdef __OBJC__
@class UDPSocketManager;
#endif

// Forward declarations
namespace facebook {
namespace react {
class Promise;

// UDPDirectModuleCxxImpl extends the generated template spec, not the JSI base class
class UDPDirectModuleCxxImpl : public NativeUdpModuleCxxSpec<UDPDirectModuleCxxImpl> {
public:
    explicit UDPDirectModuleCxxImpl(std::shared_ptr<CallInvoker> jsInvoker);
    virtual ~UDPDirectModuleCxxImpl();

    // Implementation of TurboModule spec methods
    jsi::Object getConstants(jsi::Runtime &rt);
    void addListener(jsi::Runtime &rt, jsi::String eventName);
    void removeListeners(jsi::Runtime &rt, double count);

    // UDP socket method implementations
    jsi::Value createSocket(jsi::Runtime &rt, jsi::Object options);
    jsi::Value bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address);
    jsi::Value close(jsi::Runtime &rt, jsi::String socketId);
    jsi::Value closeAllSockets(jsi::Runtime &rt);
    jsi::Value send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data, double port, jsi::String address, std::optional<jsi::Object> options);
    jsi::Value sendFromArrayBuffer(jsi::Runtime &rt, jsi::String socketId, double bufferId, double offset, double length, double port, jsi::String address, std::optional<jsi::Object> options);
    jsi::Value createSharedArrayBuffer(jsi::Runtime &rt, double size);
    jsi::Value releaseSharedArrayBuffer(jsi::Runtime &rt, double bufferId);
    jsi::Value getSharedBufferObject(jsi::Runtime &rt, double bufferId);
    jsi::Array getLocalIPAddresses(jsi::Runtime &rt);
    jsi::Value address(jsi::Runtime &rt, jsi::String socketId);
    jsi::Value setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool flag);
    jsi::Value setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl);
    jsi::Value setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl);
    jsi::Value setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag);
    jsi::Value setMulticastInterface(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastInterfaceAddress);
    jsi::Value addMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress);
    jsi::Value dropMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress);
    jsi::Value setDataEventHandler(jsi::Runtime &rt, jsi::String socketId);
    jsi::Value forciblyReleasePort(jsi::Runtime &rt, double port);
    
    // Test method for debugging
    jsi::Value testMethod(jsi::Runtime &rt);
    
    // Event emission method for TurboModule events  
    void emitDeviceEvent(const std::string& eventName, const std::function<void(jsi::Runtime& rt, jsi::Object& eventData)>& eventDataBuilder);
    
    // Simplified event emission for testing - just logs events
    void logEvent(const std::string& eventName, const std::string& data);

private:
    void* socketManager_; // Opaque pointer to UDPSocketManager to avoid Objective-C++ mixing
    bool isBeingDestroyed_; // Flag to prevent callbacks during destruction
    std::shared_ptr<CallInvoker> jsInvoker_; // JSI invoker for thread-safe JavaScript calls
    
    // Event listener registry
    std::map<std::string, int> eventListenerCounts_;
    
    // Helper methods
#ifdef __OBJC__
    UDPSocketManager* getSocketManager();
#endif
};

} // namespace react
} // namespace facebook 
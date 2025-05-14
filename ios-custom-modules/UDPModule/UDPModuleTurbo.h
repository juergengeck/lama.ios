#pragma once

#include <ReactCommon/CallInvoker.h>
#include <ReactCommon/TurboModule.h>
#include <jsi/jsi.h>
#import <React/RCTBridgeModule.h>

#import "UDPSocketManager.h"

// Forward declare Objective-C class
@class UDPModule;

namespace facebook {
namespace react {

// Forward declare ObjCTurboModule from RCTTurboModule.h
class ObjCTurboModule;

/**
 * UDPModuleTurbo - Direct implementation of TurboModule for UDP functionality
 */
class UDPModuleTurbo : public TurboModule {
public:
    // Constructors
    UDPModuleTurbo(const std::shared_ptr<CallInvoker> &jsInvoker);
    UDPModuleTurbo(const char* name, UDPModule* instance, std::shared_ptr<CallInvoker> jsInvoker);

    // UDP Protocol Methods
    jsi::Value createSocket(jsi::Runtime &rt, const jsi::Object &options);
    jsi::Value bind(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Value &port, const jsi::String &address);
    jsi::Value send(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Object &buffer, const jsi::Value &port, const jsi::String &address);
    jsi::Value close(jsi::Runtime &rt, const jsi::Value &socketId);
    
    // UDP Socket Options
    jsi::Value setBroadcast(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Value &flag);
    jsi::Value setTTL(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Value &ttl);
    jsi::Value setMulticastTTL(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Value &ttl);
    jsi::Value setMulticastLoopback(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::Value &flag);
    
    // Multicast Group Management
    jsi::Value addMembership(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::String &multicastAddress, const jsi::String &interfaceAddress);
    jsi::Value dropMembership(jsi::Runtime &rt, const jsi::Value &socketId, const jsi::String &multicastAddress, const jsi::String &interfaceAddress);
    
    // Socket Information
    jsi::Value address(jsi::Runtime &rt, const jsi::Value &socketId);

private:
    UDPModule *objcInstance_;         // Pointer to the Objective-C module instance
    UDPSocketManager *socketManager_; // Instance of the socket manager
};

// Provider function signature
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker);

} // namespace react
} // namespace facebook 
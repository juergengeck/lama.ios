#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// C++ system headers must come first before any other includes
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT 1
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION 1
#endif

// Standard C++ headers
#include <functional>
#include <memory>
#include <cassert>
#include <string>
#include <vector>

// Now include other headers
#import "UDPModuleTurbo.h"
#import "UDPModule.h"
#import "UDPSocketManager.h"

#import <React/RCTConvert.h>
#import <React/RCTLog.h>
#import <jsi/jsi.h>

using namespace facebook::jsi;
using namespace facebook::react;

namespace facebook {
namespace react {

// Function declarations used in the module - defined below
static jsi::Value __hostFunction_UDPModuleSpec_createSocket(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_bind(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_send(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_close(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_setBroadcast(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_addMembership(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_dropMembership(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_setTTL(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_setMulticastTTL(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_setMulticastLoopback(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);
static jsi::Value __hostFunction_UDPModuleSpec_address(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count);

// Updated constructor implementation for direct TurboModule inheritance
UDPModuleTurbo::UDPModuleTurbo(const char* name, UDPModule* instance, std::shared_ptr<CallInvoker> jsInvoker)
    : TurboModule(name, jsInvoker),
      objcInstance_(instance),
      socketManager_([UDPSocketManager sharedManager]) {
    // Do not set the delegate here - UDPModule should set it in init
    if (!objcInstance_) {
        RCTLogWarn(@"[UDPModuleTurbo] Warning: Objective-C UDPModule instance is nil. Event emissions to JS might not work.");
    }
    
    // Initialize method map with the function pointers
    methodMap_["createSocket"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_createSocket};
    methodMap_["bind"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_bind};
    methodMap_["send"] = MethodMetadata{4, __hostFunction_UDPModuleSpec_send};
    methodMap_["close"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_close};
    methodMap_["setBroadcast"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setBroadcast};
    methodMap_["addMembership"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_addMembership};
    methodMap_["dropMembership"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_dropMembership};
    methodMap_["setTTL"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setTTL};
    methodMap_["setMulticastTTL"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setMulticastTTL};
    methodMap_["setMulticastLoopback"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setMulticastLoopback};
    methodMap_["address"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_address};
}

// Added constructor for new param name pattern
UDPModuleTurbo::UDPModuleTurbo(const std::shared_ptr<CallInvoker> &jsInvoker)
    : TurboModule("UDPModule", jsInvoker),
      objcInstance_(nil),
      socketManager_([UDPSocketManager sharedManager]) {
    RCTLogWarn(@"[UDPModuleTurbo] Warning: Created with const reference params.");
    
    // Initialize method map with the function pointers
    methodMap_["createSocket"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_createSocket};
    methodMap_["bind"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_bind};
    methodMap_["send"] = MethodMetadata{4, __hostFunction_UDPModuleSpec_send};
    methodMap_["close"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_close};
    methodMap_["setBroadcast"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setBroadcast};
    methodMap_["addMembership"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_addMembership};
    methodMap_["dropMembership"] = MethodMetadata{3, __hostFunction_UDPModuleSpec_dropMembership};
    methodMap_["setTTL"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setTTL};
    methodMap_["setMulticastTTL"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setMulticastTTL};
    methodMap_["setMulticastLoopback"] = MethodMetadata{2, __hostFunction_UDPModuleSpec_setMulticastLoopback};
    methodMap_["address"] = MethodMetadata{1, __hostFunction_UDPModuleSpec_address};
}

// Helper to convert NSError to jsi::JSError
static void throwJSIError(facebook::jsi::Runtime &rt, NSError * _Nullable error, const std::string& messagePrefix) {
    std::string errorMessage = messagePrefix;
    if (error && error.localizedDescription) {
        errorMessage += ": " + std::string([error.localizedDescription UTF8String]);
    } else if (!error && (messagePrefix.find("Failed") != std::string::npos || messagePrefix.find("failed") != std::string::npos) ) { 
        // Only add this generic part if it seems like a failure message already
        errorMessage += ": Native operation failed without specific error details.";
    }
    throw facebook::jsi::JSError(rt, errorMessage);
}

// Helper to convert jsi::Object to NSDictionary (simplified)
static NSDictionary * _Nullable convertJSIObjectToNSDictionary(facebook::jsi::Runtime &rt, const facebook::jsi::Object &jsiObject) {
    if (jsiObject.getPropertyNames(rt).size(rt) == 0) {
        return nil;
    }
    NSMutableDictionary *dict = [NSMutableDictionary dictionary];
    facebook::jsi::Array propertyNames = jsiObject.getPropertyNames(rt);
    for (size_t i = 0; i < propertyNames.size(rt); i++) {
        facebook::jsi::String name = propertyNames.getValueAtIndex(rt, i).asString(rt);
        std::string keyStr = name.utf8(rt);
        NSString *key = [NSString stringWithUTF8String:keyStr.c_str()];
        
        facebook::jsi::Value val = jsiObject.getProperty(rt, name);
        if (val.isString()) {
            dict[key] = [NSString stringWithUTF8String:val.asString(rt).utf8(rt).c_str()];
        } else if (val.isNumber()) {
            dict[key] = @(val.asNumber());
        } else if (val.isBool()) {
            dict[key] = @(val.asBool());
        } // TODO: Add more types as needed (e.g., nested objects, arrays)
    }
    return dict;
}

// Helper to convert jsi::Object (expected to be an ArrayBuffer or TypedArray view) to NSData
static NSData* _Nullable convertJSIBufferToNSData(facebook::jsi::Runtime& rt, const facebook::jsi::Object& jsiBufferObject) {
    if (jsiBufferObject.isArrayBuffer(rt)) {
        facebook::jsi::ArrayBuffer arrayBuffer = jsiBufferObject.getArrayBuffer(rt);
        return [NSData dataWithBytes:arrayBuffer.data(rt) length:arrayBuffer.size(rt)]; // Creates a copy
    }

    if (jsiBufferObject.hasProperty(rt, "buffer")) {
        facebook::jsi::Value underlyingBufferValue = jsiBufferObject.getProperty(rt, "buffer");
        if (underlyingBufferValue.isObject() && underlyingBufferValue.asObject(rt).isArrayBuffer(rt)) {
            facebook::jsi::ArrayBuffer arrayBuffer = underlyingBufferValue.asObject(rt).getArrayBuffer(rt);
            size_t byteOffset = 0;
            if (jsiBufferObject.hasProperty(rt, "byteOffset")) {
                facebook::jsi::Value offsetVal = jsiBufferObject.getProperty(rt, "byteOffset");
                if (offsetVal.isNumber()) byteOffset = static_cast<size_t>(offsetVal.asNumber());
            }
            size_t byteLength = arrayBuffer.size(rt) - byteOffset;
            if (jsiBufferObject.hasProperty(rt, "byteLength")) {
                facebook::jsi::Value lengthVal = jsiBufferObject.getProperty(rt, "byteLength");
                if (lengthVal.isNumber()) byteLength = static_cast<size_t>(lengthVal.asNumber());
            }
            if (byteOffset + byteLength > arrayBuffer.size(rt)) {
                 throw facebook::jsi::JSError(rt, "TypedArray view extends beyond underlying ArrayBuffer.");
            }
            return [NSData dataWithBytes:static_cast<const uint8_t*>(arrayBuffer.data(rt)) + byteOffset length:byteLength];
        }
    }
    throw facebook::jsi::JSError(rt, "convertJSIBufferToNSData expects an ArrayBuffer or a TypedArray view.");
}

// --- Host Function Definitions (Corrected argument passing for jsi::Value) ---
static jsi::Value __hostFunction_UDPModuleSpec_createSocket(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count > 1) throw jsi::JSError(rt, "createSocket: Too many arguments.");
    jsi::Object options_obj = (count == 1 && args[0].isObject()) ? args[0].asObject(rt) : jsi::Object(rt);
    return module.createSocket(rt, std::move(options_obj));
}

static jsi::Value __hostFunction_UDPModuleSpec_bind(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 3) throw jsi::JSError(rt, "bind: Expected 3 arguments.");
    return module.bind(rt, args[0], args[1], std::move(args[2].asString(rt)));
}

static jsi::Value __hostFunction_UDPModuleSpec_send(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value *args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 4) throw jsi::JSError(rt, "send: Expected 4 arguments.");
    return module.send(rt, args[0], std::move(args[1].asObject(rt)), args[2], std::move(args[3].asString(rt)));
}

static jsi::Value __hostFunction_UDPModuleSpec_close(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 1) throw jsi::JSError(rt, "close: Expected 1 argument.");
    return module.close(rt, args[0]);
}

static jsi::Value __hostFunction_UDPModuleSpec_setBroadcast(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 2) throw jsi::JSError(rt, "setBroadcast: Expected 2 arguments.");
    return module.setBroadcast(rt, args[0], args[1]);
}

static jsi::Value __hostFunction_UDPModuleSpec_addMembership(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 3) throw jsi::JSError(rt, "addMembership: Expected 3 arguments.");
    return module.addMembership(rt, args[0], std::move(args[1].asString(rt)), std::move(args[2].asString(rt)));
}

static jsi::Value __hostFunction_UDPModuleSpec_dropMembership(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
     if (count != 3) throw jsi::JSError(rt, "dropMembership: Expected 3 arguments.");
    return module.dropMembership(rt, args[0], std::move(args[1].asString(rt)), std::move(args[2].asString(rt)));
}

static jsi::Value __hostFunction_UDPModuleSpec_setTTL(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 2) throw jsi::JSError(rt, "setTTL: Expected 2 arguments.");
    return module.setTTL(rt, args[0], args[1]);
}

static jsi::Value __hostFunction_UDPModuleSpec_setMulticastTTL(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 2) throw jsi::JSError(rt, "setMulticastTTL: Expected 2 arguments.");
    return module.setMulticastTTL(rt, args[0], args[1]);
}

static jsi::Value __hostFunction_UDPModuleSpec_setMulticastLoopback(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 2) throw jsi::JSError(rt, "setMulticastLoopback: Expected 2 arguments.");
    return module.setMulticastLoopback(rt, args[0], args[1]);
}

static jsi::Value __hostFunction_UDPModuleSpec_address(jsi::Runtime &rt, TurboModule &turboModule, const jsi::Value* args, size_t count) {
    auto &module = static_cast<UDPModuleTurbo &>(turboModule);
    if (count != 1) throw jsi::JSError(rt, "address: Expected 1 argument.");
    return module.address(rt, args[0]);
}

jsi::Value UDPModuleTurbo::createSocket(jsi::Runtime &rt, const jsi::Object &options) {
    NSDictionary *optionsDict = convertJSIObjectToNSDictionary(rt, options);
    NSError *error = nil;
    NSInteger socketId = [socketManager_ createSocketWithOptions:optionsDict error:&error];
    if (error || socketId < 0) {
      throwJSIError(rt, error, "Failed to create socket");
    }
    // Note: startListeningOnSocket is called in bind, assuming that's the desired behavior.
    return jsi::Value(static_cast<double>(socketId));
}

jsi::Value UDPModuleTurbo::bind(jsi::Runtime &rt, const jsi::Value &socketIdValue, const jsi::Value &portValue, const jsi::String &addressJSI) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "bind: socketId must be a number");
    if (!portValue.isNumber()) throwJSIError(rt, nil, "bind: port must be a number");
    NSInteger socketId = static_cast<NSInteger>(socketIdValue.asNumber());
    uint16_t port = static_cast<uint16_t>(portValue.asNumber());
    NSString *address = [NSString stringWithUTF8String:addressJSI.utf8(rt).c_str()];
    NSError *error = nil;
    BOOL success = [socketManager_ bindSocket:socketId toPort:port address:address error:&error];
    if (!success) {
      throwJSIError(rt, error, "Failed to bind socket");
    }
    // Start listening after successful bind for events.
    NSError *listenError = nil;
    [socketManager_ startListeningOnSocket:socketId error:&listenError];
    if (listenError) {
        RCTLogWarn(@"[UDPModuleTurbo] Warning: Failed to start listening on socket %ld after bind: %@", (long)socketId, listenError.localizedDescription);
        // Decide if this should throw or just be a warning.
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::send(jsi::Runtime &rt, const jsi::Value &socketIdValue, const jsi::Object &bufferJSI, const jsi::Value &portValue, const jsi::String &addressJSI) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "send: socketId must be a number");
    if (!portValue.isNumber()) throwJSIError(rt, nil, "send: port must be a number");
    NSInteger socketId = static_cast<NSInteger>(socketIdValue.asNumber());
    uint16_t port = static_cast<uint16_t>(portValue.asNumber());
    NSString *address = [NSString stringWithUTF8String:addressJSI.utf8(rt).c_str()];
    NSData *data = convertJSIBufferToNSData(rt, bufferJSI);
    if (!data) {
        throwJSIError(rt, nil, "send: Failed to convert JSI buffer to NSData");
    }
    NSError *error = nil;
    NSInteger bytesSent = [socketManager_ sendFromSocket:socketId data:data toPort:port address:address error:&error];
    if (error || bytesSent < 0) {
        throwJSIError(rt, error, "Failed to send data");
    }
    return jsi::Value(static_cast<double>(bytesSent));
}

jsi::Value UDPModuleTurbo::close(jsi::Runtime &rt, const jsi::Value &socketIdValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "close: socketId must be a number");
    NSInteger socketId = static_cast<NSInteger>(socketIdValue.asNumber());
    BOOL success = [socketManager_ closeSocket:socketId];
    return jsi::Value(success);
}

jsi::Value UDPModuleTurbo::setBroadcast(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::Value &flagValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "setBroadcast: socketId must be a number");
    if (!flagValue.isBool()) throwJSIError(rt, nil, "setBroadcast: flag must be a boolean");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    BOOL bFlag = flagValue.asBool();
    NSError *error = nil;
    BOOL success = [socketManager_ setBroadcast:bFlag onSocket:sockId error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to set broadcast");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::addMembership(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::String &multicastAddressJSI, const jsi::String &interfaceAddressJSI) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "addMembership: socketId must be a number");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    NSString *mcAddr = [NSString stringWithUTF8String:multicastAddressJSI.utf8(rt).c_str()];
    NSString *ifAddr = [NSString stringWithUTF8String:interfaceAddressJSI.utf8(rt).c_str()];
    NSError *error = nil;
    BOOL success = [socketManager_ addMembershipOnSocket:sockId multicastAddress:mcAddr interfaceAddress:ifAddr error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to add membership");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::dropMembership(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::String &multicastAddressJSI, const jsi::String &interfaceAddressJSI) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "dropMembership: socketId must be a number");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    NSString *mcAddr = [NSString stringWithUTF8String:multicastAddressJSI.utf8(rt).c_str()];
    NSString *ifAddr = [NSString stringWithUTF8String:interfaceAddressJSI.utf8(rt).c_str()];
    NSError *error = nil;
    BOOL success = [socketManager_ dropMembershipOnSocket:sockId multicastAddress:mcAddr interfaceAddress:ifAddr error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to drop membership");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::setTTL(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::Value &ttlValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "setTTL: socketId must be a number");
    if (!ttlValue.isNumber()) throwJSIError(rt, nil, "setTTL: ttl must be a number");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    uint8_t ttl = static_cast<uint8_t>(ttlValue.asNumber());
    NSError *error = nil;
    BOOL success = [socketManager_ setTTL:ttl onSocket:sockId error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to set TTL");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::setMulticastTTL(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::Value &ttlValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "setMulticastTTL: socketId must be a number");
    if (!ttlValue.isNumber()) throwJSIError(rt, nil, "setMulticastTTL: ttl must be a number");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    uint8_t ttl = static_cast<uint8_t>(ttlValue.asNumber());
    NSError *error = nil;
    BOOL success = [socketManager_ setMulticastTTL:ttl onSocket:sockId error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to set multicast TTL");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::setMulticastLoopback(jsi::Runtime& rt, const jsi::Value &socketIdValue, const jsi::Value &flagValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "setMulticastLoopback: socketId must be a number");
    if (!flagValue.isBool()) throwJSIError(rt, nil, "setMulticastLoopback: flag must be a boolean");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    BOOL flag = flagValue.asBool();
    NSError *error = nil;
    BOOL success = [socketManager_ setMulticastLoopback:flag onSocket:sockId error:&error];
    if (!success) {
        throwJSIError(rt, error, "Failed to set multicast loopback");
    }
    return jsi::Value(true);
}

jsi::Value UDPModuleTurbo::address(jsi::Runtime& rt, const jsi::Value &socketIdValue) {
    if (!socketIdValue.isNumber()) throwJSIError(rt, nil, "address: socketId must be a number");
    NSInteger sockId = static_cast<NSInteger>(socketIdValue.asNumber());
    NSError *error = nil;
    NSDictionary *addrInfo = [socketManager_ getAddressForSocket:sockId error:&error];
    if (!addrInfo || error) {
        throwJSIError(rt, error, "Failed to get socket address");
    }
    jsi::Object result = jsi::Object(rt);
    NSString *nsAddress = addrInfo[@"address"];
    NSNumber *nsPort = addrInfo[@"port"];
    if (nsAddress) {
        result.setProperty(rt, "address", jsi::String::createFromUtf8(rt, [nsAddress UTF8String]));
    }
    if (nsPort) {
        result.setProperty(rt, "port", jsi::Value([nsPort intValue]));
    }
    result.setProperty(rt, "family", jsi::String::createFromUtf8(rt, "IPv4")); // UDPSocketManager implies IPv4
    return result;
}

// Provider function should be defined once, typically where the module registry can find it.
// Updated to use our simple jsInvoker pattern
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker) {
    return std::make_shared<UDPModuleTurbo>(jsInvoker);
}

} // namespace react
} // namespace facebook

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
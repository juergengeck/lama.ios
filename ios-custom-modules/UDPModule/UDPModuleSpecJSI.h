/**
 * ========================================================================
 * IMPORTANT: iOS CUSTOM MODULES STAGING AREA
 * ========================================================================
 * 
 * This file is part of the ios-custom-modules directory which serves as a 
 * STAGING AREA for Expo prebuild process. 
 * 
 * During the Expo prebuild process, files from this directory will be copied 
 * into the generated iOS project. This allows us to maintain custom native 
 * modules separately from the auto-generated iOS code.
 * 
 * DO NOT modify files directly in the generated iOS project as those changes
 * will be overwritten on subsequent prebuilds. Instead, make changes here
 * and then run the prebuild process again.
 * 
 * ========================================================================
 * 
 * UDPModuleSpecJSI.h - JSI interface specification for the UDP module
 * This file defines the JSI interface for the UDP module used by the TurboModule system.
 */

#pragma once

#include "UDPModuleSpec.h"
#include <ReactCommon/TurboModule.h>
#include <React/RCTBridgeModule.h>
#include <jsi/jsi.h>

namespace facebook {
namespace react {

/**
 * UDPModuleSpecJSI - Implements the TurboModule interface for UDPModule
 * This class bridges the Objective-C implementation to JavaScript
 */
class UDPModuleSpecJSI : public UDPModuleSpec {
public:
  UDPModuleSpecJSI(std::shared_ptr<CallInvoker> jsInvoker)
    : UDPModuleSpec(jsInvoker) {
    // Define methods here to match the JavaScript interface
    methodMap_["createSocket"] = MethodMetadata{3, {}}; // Options, resolver, rejecter
    methodMap_["bind"] = MethodMetadata{5, {}}; // socketId, port, address, resolver, rejecter
    methodMap_["send"] = MethodMetadata{6, {}}; // socketId, data, port, address, resolver, rejecter
    methodMap_["close"] = MethodMetadata{3, {}}; // socketId, resolver, rejecter
    methodMap_["setBroadcast"] = MethodMetadata{4, {}}; // socketId, flag, resolver, rejecter
    methodMap_["setDataEventHandler"] = MethodMetadata{3, {}}; // socketId, resolver, rejecter
    methodMap_["addMembership"] = MethodMetadata{5, {}}; // socketId, multicastAddress, interfaceAddress, resolver, rejecter
    methodMap_["dropMembership"] = MethodMetadata{5, {}}; // socketId, multicastAddress, interfaceAddress, resolver, rejecter
    methodMap_["getAddress"] = MethodMetadata{3, {}}; // socketId, resolver, rejecter
    methodMap_["setTTL"] = MethodMetadata{4, {}}; // socketId, ttl, resolver, rejecter
    methodMap_["setMulticastTTL"] = MethodMetadata{4, {}}; // socketId, ttl, resolver, rejecter
    methodMap_["setMulticastLoopback"] = MethodMetadata{4, {}}; // socketId, flag, resolver, rejecter
    methodMap_["getNetworkInterfaces"] = MethodMetadata{2, {}}; // resolver, rejecter
    methodMap_["checkNetworkPermissions"] = MethodMetadata{2, {}}; // resolver, rejecter
    methodMap_["testEventEmission"] = MethodMetadata{2, {}}; // resolver, rejecter
    methodMap_["diagnosticTest"] = MethodMetadata{2, {}}; // resolver, rejecter
    
    // RCTEventEmitter methods
    methodMap_["addListener"] = MethodMetadata{1, {}};
    methodMap_["removeListeners"] = MethodMetadata{1, {}};
  }

  // Implementation stubs for all the methods - these will be forwarded to the actual implementation
  jsi::Value createSocket(jsi::Runtime& runtime, jsi::Object options, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value bind(jsi::Runtime& runtime, double socketId, double port, std::string address, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value send(jsi::Runtime& runtime, double socketId, std::string message, double port, std::string address, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value close(jsi::Runtime& runtime, double socketId, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value setBroadcast(jsi::Runtime& runtime, double socketId, bool flag, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value setDataEventHandler(jsi::Runtime& runtime, double socketId, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value addMembership(jsi::Runtime& runtime, double socketId, std::string multicastAddress, std::string interfaceAddress, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value dropMembership(jsi::Runtime& runtime, double socketId, std::string multicastAddress, std::string interfaceAddress, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value getAddress(jsi::Runtime& runtime, double socketId, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value setTTL(jsi::Runtime& runtime, double socketId, double ttl, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value setMulticastTTL(jsi::Runtime& runtime, double socketId, double ttl, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value setMulticastLoopback(jsi::Runtime& runtime, double socketId, bool flag, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value getNetworkInterfaces(jsi::Runtime& runtime, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value checkNetworkPermissions(jsi::Runtime& runtime, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value testEventEmission(jsi::Runtime& runtime, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
  
  jsi::Value diagnosticTest(jsi::Runtime& runtime, std::function<void(jsi::Value)> resolve, std::function<void(jsi::Value)> reject) override {
    return jsi::Value::undefined();
  }
};

} // namespace react
} // namespace facebook 
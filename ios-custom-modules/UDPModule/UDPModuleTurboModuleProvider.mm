#import <ReactCommon/TurboModuleUtils.h>
#import <ReactCommon/TurboModule.h>
#import <React/RCTUtils.h>
#import <React/RCTBridge+Private.h>
#import <React/RCTModuleMethod.h>
#import "UDPModulePackage.h"

// Import the Objective-C UDPModule header
#import "UDPModuleRegister.h"

@interface RCTBridge ()
- (std::shared_ptr<facebook::react::CallInvoker>)jsCallInvoker;
@end

/**
 * This file provides the TurboModule provider function that will be included
 * in the React Native initialization process. This ensures the UDPModule
 * can be properly loaded by the React Native runtime.
 */

namespace facebook {
namespace react {

/**
 * Wrapper class for UDPModule that bridges the Objective-C implementation to the C++ TurboModule system
 */
class UDPModuleCxxWrapper : public TurboModule {
private:
  UDPModule *module_;

public:
  UDPModuleCxxWrapper(std::shared_ptr<CallInvoker> jsInvoker, UDPModule *module)
      : TurboModule("UDPModule", jsInvoker), module_(module) {
    
    // Define methods here to match the JavaScript interface with promises
    // For each method, the first parameter is the number of arguments
    // and the second parameter is an object with method metadata
    methodMap_["createSocket"] = MethodMetadata{3, {}}; // Options, resolver, rejecter
    methodMap_["create"] = MethodMetadata{3, {}}; // Options, resolver, rejecter (alias for createSocket)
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
  
  jsi::Value invokeMethod(
      jsi::Runtime &runtime,
      TurboModuleMethodValueKind valueKind,
      const std::string &methodName,
      const jsi::Value *args,
      size_t count) {
      
    // Log that method is being invoked (for debugging)
    NSLog(@"🔄 UDPModuleCxxWrapper: Invoking method %s with %zu args", methodName.c_str(), count);
    
    // Here we forward method calls to the Objective-C implementation
    if (!module_) {
      NSLog(@"❌ UDPModuleCxxWrapper: Module instance is null");
      return jsi::Value::undefined();
    }
    
    // Use the method map to handle the method call
    auto methodIt = methodMap_.find(methodName);
    if (methodIt == methodMap_.end()) {
      NSLog(@"❌ UDPModuleCxxWrapper: Method %s not found in methodMap_", methodName.c_str());
      return jsi::Value::undefined();
    }
    
    // The actual call forwarding would be implemented here.
    // For now, we're just returning undefined as this is just a bridge
    // The real work is done by the Objective-C module through React Native's
    // existing module system.
    
    return jsi::Value::undefined();
  }
};

/**
 * TurboModule provider function that will be registered with the React Native runtime.
 * This function checks if the requested module name is "UDPModule" and returns 
 * the appropriate TurboModule implementation.
 */
std::shared_ptr<TurboModule> UDPModuleTurboModuleProvider(
    const std::string &name,
    const std::shared_ptr<CallInvoker> &jsInvoker,
    id<RCTTurboModule> module) {
  
  if (name == "UDPModule") {
    // Create a TurboModule instance for UDPModule with the Objective-C module instance
    return std::make_shared<UDPModuleCxxWrapper>(jsInvoker, (UDPModule *)module);
  }
  
  return nullptr;
}

} // namespace react
} // namespace facebook

// Get the module instance from the RCTCxxBridge
UDPModule *getUDPModuleInstance(RCTBridge *bridge) {
  return [bridge moduleForClass:[UDPModule class]];
}

// Export the provider function with C++ linkage
__attribute__((visibility("default")))
facebook::react::TurboModule *UDPModuleModuleProvider(const std::string &name, std::shared_ptr<facebook::react::CallInvoker> jsInvoker, id<RCTTurboModule> turboModule) {
  auto module = facebook::react::UDPModuleTurboModuleProvider(name, jsInvoker, turboModule);
  if (module) {
    return module.get();
  }
  return nullptr;
} 
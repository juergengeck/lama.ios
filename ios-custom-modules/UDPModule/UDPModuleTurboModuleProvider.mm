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
 * UDPModuleTurboModuleProvider.mm - TurboModule provider for the UDP module
 * This file implements the provider for the UDP module in the React Native TurboModule system.
 */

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
    // For promise-based methods, we have: (required params + 1) arguments
    // where the +1 is for the resolver
    methodMap_["createSocket"] = MethodMetadata{2, {}}; // Options, resolver
    methodMap_["create"] = MethodMetadata{2, {}}; // Options, resolver (alias for createSocket)
    methodMap_["bind"] = MethodMetadata{4, {}}; // socketId, port, address, resolver
    methodMap_["send"] = MethodMetadata{5, {}}; // socketId, data, port, address, resolver
    methodMap_["close"] = MethodMetadata{2, {}}; // socketId, resolver
    methodMap_["setBroadcast"] = MethodMetadata{3, {}}; // socketId, flag, resolver
    methodMap_["setDataEventHandler"] = MethodMetadata{2, {}}; // socketId, resolver
    methodMap_["addMembership"] = MethodMetadata{4, {}}; // socketId, multicastAddress, interfaceAddress, resolver
    methodMap_["dropMembership"] = MethodMetadata{4, {}}; // socketId, multicastAddress, interfaceAddress, resolver
    methodMap_["getAddress"] = MethodMetadata{2, {}}; // socketId, resolver
    methodMap_["setTTL"] = MethodMetadata{3, {}}; // socketId, ttl, resolver
    methodMap_["setMulticastTTL"] = MethodMetadata{3, {}}; // socketId, ttl, resolver
    methodMap_["setMulticastLoopback"] = MethodMetadata{3, {}}; // socketId, flag, resolver
    methodMap_["getNetworkInterfaces"] = MethodMetadata{1, {}}; // resolver
    methodMap_["checkNetworkPermissions"] = MethodMetadata{1, {}}; // resolver
    methodMap_["testEventEmission"] = MethodMetadata{1, {}}; // resolver
    methodMap_["diagnosticTest"] = MethodMetadata{1, {}}; // resolver
    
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
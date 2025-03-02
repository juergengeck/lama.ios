#import <ReactCommon/TurboModuleUtils.h>
#import <ReactCommon/TurboModule.h>
#import <React/RCTUtils.h>
#import <React/RCTBridge+Private.h>
#import <React/RCTModuleMethod.h>

@class UDPModule;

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
public:
  UDPModuleCxxWrapper(std::shared_ptr<CallInvoker> jsInvoker) 
      : TurboModule("UDPModule", jsInvoker) {
    // Define methods here to match the JavaScript interface with promises
    // For each method, the first parameter is the number of arguments
    // and the second parameter is an object with method metadata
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
  }
};

/**
 * TurboModule provider function that will be registered with the React Native runtime.
 * This function checks if the requested module name is "UDPModule" and returns 
 * the appropriate TurboModule implementation.
 */
std::shared_ptr<TurboModule> UDPModuleTurboModuleProvider(
    const std::string &name,
    const std::shared_ptr<CallInvoker> &jsInvoker) {
  
  if (name == "UDPModule") {
    // Create a TurboModule instance for UDPModule
    return std::make_shared<UDPModuleCxxWrapper>(jsInvoker);
  }
  
  return nullptr;
}

} // namespace react
} // namespace facebook

// Export the provider function with C++ linkage
__attribute__((visibility("default")))
std::shared_ptr<facebook::react::TurboModule> UDPModuleTurboModuleProvider(const std::string &name, std::shared_ptr<facebook::react::CallInvoker> jsInvoker) {
  return facebook::react::UDPModuleTurboModuleProvider(name, jsInvoker);
} 
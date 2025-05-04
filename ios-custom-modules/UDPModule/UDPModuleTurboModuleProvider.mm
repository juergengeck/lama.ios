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

// C++ standard headers must come first
#include <string>
#include <memory>
#include <tuple>
#include <vector>
#include <unordered_map>
#include <functional>
#include <utility>
#include <algorithm>
#include <array>
#include <type_traits>

// React Native includes
#import <ReactCommon/TurboModuleUtils.h>
#import <ReactCommon/TurboModule.h>
#import <React/RCTUtils.h>
#import <React/RCTBridge+Private.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTLog.h>
#import <React/RCTBridgeModule.h>

// Module-specific includes
#import "UDPModule.h"

using namespace facebook;
using namespace facebook::react;

/**
 * This file provides the TurboModule provider function for UDPModule.
 * It follows the React Native 0.79 TurboModule architecture.
 */

namespace facebook {
namespace react {

/**
 * UDPModuleTurboModule - TurboModule adapter for UDPModule
 * This class adapts the Objective-C implementation to the TurboModule system
 */
class UDPModuleTurboModule : public TurboModule {
private:
  UDPModule *module_;

public:
  UDPModuleTurboModule(const std::string &name, 
                        std::shared_ptr<CallInvoker> jsInvoker,
                        UDPModule *module)
      : TurboModule(name, jsInvoker), module_(module) {
    
    // Register methods in the method map
    methodMap_["createSocket"] = MethodMetadata{2, {}};
    methodMap_["bind"] = MethodMetadata{4, {}};
    methodMap_["send"] = MethodMetadata{5, {}};
    methodMap_["close"] = MethodMetadata{2, {}};
    methodMap_["addListener"] = MethodMetadata{1, {}};
    methodMap_["removeListeners"] = MethodMetadata{1, {}};
  }
  
  // Method dispatcher - Called by the TurboModule system to invoke methods
  jsi::Value invokeMethod(
      jsi::Runtime &runtime,
      TurboModuleMethodValueKind valueKind,
      const std::string &methodName,
      const jsi::Value *args,
      size_t count) {
    
    // Log method invocation for debugging
    RCTLogInfo(@"UDPModule TurboModule: Invoking %s with %zu args", methodName.c_str(), count);
    
    // Handle RCTEventEmitter methods
    if (methodName == "addListener" && count > 0 && args[0].isString()) {
      std::string eventType = args[0].getString(runtime).utf8(runtime);
      [module_ addListener:[NSString stringWithUTF8String:eventType.c_str()]];
      return jsi::Value::undefined();
    } 
    else if (methodName == "removeListeners" && count > 0 && args[0].isNumber()) {
      int listenerCount = (int)args[0].getNumber();
      [module_ removeListeners:listenerCount];
      return jsi::Value::undefined();
    }
    
    // Return undefined for any other methods
    return jsi::Value::undefined();
  }
};

} // namespace react
} // namespace facebook

/**
 * Provider function - Creates the TurboModule instance
 * This function is called by the React Native runtime
 */
facebook::react::TurboModule* UDPModuleModuleProvider(
    const std::string& name,
    std::shared_ptr<facebook::react::CallInvoker> jsInvoker) {
  
  // Only respond to our specific module name
  if (name != "UDPModule") {
    return nullptr;
  }
  
  // Create an instance of our Objective-C module
  UDPModule* module = [UDPModule new];
  
  // Wrap it in the TurboModule adapter
  return new facebook::react::UDPModuleTurboModule(name, jsInvoker, module);
}

/**
 * C-compatible provider function for backward compatibility
 */
extern "C" NSObject* UDPModuleModuleProviderBridge(const char* name, id jsInvoker) {
  // Convert C types to C++ types
  std::string nameCpp(name);
  auto callInvoker = (__bridge facebook::react::CallInvoker*)jsInvoker;
  
  // Call the C++ version with proper type conversions
  if (callInvoker != nullptr) {
    facebook::react::TurboModule* module = UDPModuleModuleProvider(
      nameCpp, 
      std::shared_ptr<facebook::react::CallInvoker>(callInvoker)
    );
    return (__bridge_transfer NSObject*)module;
  }
  
  return nullptr;
}

/**
 * Provider function for Objective-C TurboModule system
 */
extern "C" NSObject* UDPModuleModuleProviderRegistry(NSString* name, id<RCTTurboModuleRegistry> registry) {
  if (![@"UDPModule" isEqualToString:name]) {
    return nullptr;
  }
  
  // Create the native module
  return [UDPModule new];
} 
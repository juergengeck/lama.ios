// C++ system headers must come first before any other includes
#import "UDPCXXCompat.h"

// Include our compatibility header before any React Native headers
#import "UDPRCTCompat.h"
#import "JSICompat.h"

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Standard C++ headers
#include <functional>
#include <memory>
#include <cassert>
#include <string>

// Include the concrete implementation directly
#include "UDPModuleTurbo.h"

// Import React Native dependencies
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTLog.h>
#import <jsi/jsi.h>
#include <ReactCommon/TurboModule.h>

// Include the UDPModule classes we need
#import "UDPModule.h"
#import "UDPSocketManager.h"

using namespace facebook::react;

namespace facebook {
namespace react {

// Implement the provider function here - this is the one that will be called to create the TurboModule
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker) {
    // Get the shared UDPModule instance
    UDPModule *objcModuleInstance = [UDPModule shared];
    
    if (!objcModuleInstance) {
        RCTLogError(@"UDPModule_ModuleProvider: Failed to get shared UDPModule (Objective-C) instance.");
        return nullptr;
    }
    
    // Create a UDPModuleTurbo instance and return it as a TurboModule
    return std::make_shared<UDPModuleTurbo>(objcModuleInstance, jsInvoker);
}

} // namespace react
} // namespace facebook

#pragma clang diagnostic pop 
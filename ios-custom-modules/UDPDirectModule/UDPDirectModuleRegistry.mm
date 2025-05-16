#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT 1
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION 1
#endif

// Include our compatibility headers first
#import "../UDPModule/JSICompat.h"

// Standard headers
#import <Foundation/Foundation.h>
#import <React/RCTLog.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Include our direct module headers
#import "UDPDirectModuleRegistry.h"
#import "UDPDirectModule.h"

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Forward declare the provider function (implemented in UDPDirectModule.mm)
namespace facebook {
namespace react {
std::shared_ptr<TurboModule> createUDPDirectModuleModule(
    jsi::Runtime& runtime,
    const std::shared_ptr<CallInvoker>& jsInvoker);
}
}

@implementation UDPDirectModuleRegistry

// Class method to register our modules with React Native
+ (void)registerModules {
    RCTLogInfo(@"UDPDirectModuleRegistry: Registering UDPDirectModule with TurboModule system");
    
    // This would typically be done through a TurboModuleProvider class
    // In newer React Native versions, we would need to register with RCTTurboModuleManager
    // However, since this is a custom setup, there might be a different approach
    
    // In an Expo/React Native project, depending on configuration, this might need to be:
    // 1. Added to a TurboModuleProvider list
    // 2. Manually initialized in the app delegate
    // 3. Auto-registered through the React Native module system
    
    // Ensure the Objective-C side is initialized
    UDPDirectModuleObjC *module = [UDPDirectModuleObjC new];
    if (!module) {
        RCTLogError(@"UDPDirectModuleRegistry: Failed to initialize UDPDirectModuleObjC instance");
    } else {
        RCTLogInfo(@"UDPDirectModuleRegistry: UDPDirectModuleObjC instance initialized successfully");
    }
}

@end

#pragma clang diagnostic pop 
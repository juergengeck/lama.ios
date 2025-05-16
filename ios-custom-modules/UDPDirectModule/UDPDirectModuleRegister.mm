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
#import <jsi/jsi.h>
#import <React/RCTBridge.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Include our direct module headers
#import "UDPDirectModuleRegistry.h"
#import "UDPDirectModule.h"

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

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
 * UDPDirectModuleRegister.mm - JSI Registration for UDPDirectModule
 * This file is responsible for registering the UDPDirectModule with the
 * React Native JavaScript Interface (JSI).
 */

// Forward declare the provider function (implemented in UDPDirectModule.mm)
namespace facebook {
namespace react {
std::shared_ptr<TurboModule> UDPDirectModule_ModuleProvider(
    jsi::Runtime& runtime,
    const std::shared_ptr<CallInvoker>& jsInvoker);
}
}

@implementation UDPDirectModuleRegistry

// Class method to register our modules with React Native
+ (NSObject *)register
{
    RCTLogInfo(@"UDPDirectModuleRegistry: Registering UDPDirectModule");
    
    // Create the Objective-C module instance
    UDPDirectModuleObjC *objcModule = [UDPDirectModuleObjC new];
    if (!objcModule) {
        RCTLogError(@"UDPDirectModuleRegistry: Failed to create UDPDirectModuleObjC instance");
        return nil;
    }
    
    RCTLogInfo(@"UDPDirectModuleRegistry: Created UDPDirectModuleObjC instance");
    return objcModule;
}

@end

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
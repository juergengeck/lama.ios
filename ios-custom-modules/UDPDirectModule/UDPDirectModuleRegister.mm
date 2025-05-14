#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#endif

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

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTLog.h>

// Removing JSI and UDPDirectModule imports as this module will be simplified
// #import <jsi/jsi.h>
// #import "UDPDirectModule.h"
// #if __has_include(<React/RCTBridge+Private.h>)
// #import <React/RCTBridge+Private.h>
// #elif __has_include(<React/RCTBridge.h>)
// #import <React/RCTBridge.h>
// #endif

@interface UDPDirectModuleRegister : NSObject <RCTBridgeModule>
@end

@implementation UDPDirectModuleRegister

RCT_EXPORT_MODULE(UDPDirectModuleRegister);

// @synthesize bridge = _bridge; // No longer needed if not accessing bridge

// Stubbing out registerModule as its JSI setup role is now handled by UDPDirectModule itself
RCT_EXPORT_METHOD(registerModule:(nonnull NSNumber *)bridgePtr) {
  RCTLogInfo(@"UDPDirectModuleRegister: registerModule called (now a stub). JSI setup handled by UDPDirectModule directly via RCTTurboModuleWithJSIBindings.");
  
  // It might still be responsible for instantiating the ObjC part if nothing else does and it's needed by JS traditional bridge calls.
  // However, if UDPDirectModule is purely a TurboModule with JSI, even this might be redundant.
  // For now, let's keep the instantiation to see if it was depended upon.
  // UDPDirectModuleObjC *directModule = [[UDPDirectModuleObjC alloc] init]; // Let's comment this out to simplify
  // if (directModule == nil) {
  //   RCTLogError(@"UDPDirectModuleRegister: Failed to create UDPDirectModule (Objective-C part).");
  //   return;
  // }
  // RCTLogInfo(@"UDPDirectModuleRegister: Successfully instantiated UDPDirectModule (Objective-C part - STUBBED).");
}

@end 

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
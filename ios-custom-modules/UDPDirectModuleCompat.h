#pragma once

// Platform compatibility definitions

// Import JSI compatibility first
#import "compat/JSICompat.h"

#ifdef __OBJC__
#import <Foundation/Foundation.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTBridgeModule.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

NS_ASSUME_NONNULL_BEGIN

// Forward declare UDPDirectModule class - the actual interface is defined in UDPDirectModule.h
@class UDPDirectModule;

NS_ASSUME_NONNULL_END

// When not using C++, define a simple typedef for UDPDirectModule
#ifndef __cplusplus
typedef UDPDirectModule UDPDirectModule;
#endif

#else // __OBJC__
// C/C++ only section

#ifdef __cplusplus
// In C++ mode, use properly typed forward declarations with extern "C++"
// This preserves type safety while avoiding redefinition issues
extern "C++" {
  // Forward declare the Objective-C class as an opaque type
  class UDPDirectModule;
  // Define a properly-typed nullable pointer using modern C++ convention
  using UDPDirectModulePtr = UDPDirectModule* _Nullable;
}
#endif // __cplusplus

#endif // __OBJC__ 
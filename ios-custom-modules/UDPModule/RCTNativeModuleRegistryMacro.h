/**
 * RCTNativeModuleRegistryMacro.h
 * 
 * This file provides compatibility definitions for React Native's module registry macros
 * that may be missing or have changed between different React Native versions.
 */

#pragma once

// Ensure we only define these macros once
#ifndef RCT_NATIVE_MODULE_REGISTRY_MACROS_DEFINED
#define RCT_NATIVE_MODULE_REGISTRY_MACROS_DEFINED

// Check if the official header is available first
#if __has_include(<React-NativeModulesApple/ReactCommon/RCTNativeModuleRegistryMacro.h>)
#import <React-NativeModulesApple/ReactCommon/RCTNativeModuleRegistryMacro.h>
#elif __has_include(<ReactCommon/RCTNativeModuleRegistryMacro.h>)
#import <ReactCommon/RCTNativeModuleRegistryMacro.h>
#else
// Define the macro ourselves if not found

// Only proceed if RCTModuleProvider protocol isn't already defined elsewhere
#ifndef RCT_REGISTER_NATIVE_MODULE_PROVIDER
#define RCT_REGISTER_NATIVE_MODULE_PROVIDER(moduleName, provider) \
  +(void)load { \
    static dispatch_once_t onceToken; \
    dispatch_once(&onceToken, ^{ \
      [[RCTNativeModuleRegistry sharedRegistry] registerNativeModuleProvider:provider forName:moduleName]; \
    }); \
  }
#endif

// RCTTurboModuleRegistry is the runtime registry
#if !defined(RCTRegisterModule)
#define RCTRegisterModule(name) \
  + (NSString *)moduleName { return @#name; } \
  + (void)load { \
    RCTRegisterModule(self); \
  }
#endif

#endif // Header availability check 

#endif // RCT_NATIVE_MODULE_REGISTRY_MACROS_DEFINED 
// Include our central C++ compatibility header first
#import "UDPCXXCompat.h"

// Include our compatibility headers before any React Native headers
#import "UDPRCTCompat.h"
#import "JSICompat.h"

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Standard C++ headers must come first
#include <functional>
#include <memory>
#include <cassert>
#include <string>
#include <vector>

#import "UDPModuleRegistry.h"
#import "UDPModule.h"
#import "UDPModuleTurbo.h"

// Remove RCTBridgeModule.h import and use only what we need
// #import <React/RCTBridgeModule.h>
#import <React/RCTConvert.h>
#import <React/RCTLog.h>
#import <React/RCTUtils.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Declare the provider function that's implemented in UDPModuleTurbo.mm
namespace facebook {
namespace react {
// Updated declaration to match the implementation
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker);
}
}

@implementation UDPModuleRegistry

// Implement the missing class method for registering modules
+ (void)registerModules {
    RCTLogInfo(@"UDPModuleRegistry: Registering UDP module with React Native");
    
    // In a TurboModule setup, this might call into the React Native module registry
    // This is typically handled by the TurboModuleManager, but we can add any custom 
    // initialization code here if needed
}

// Remove RCT_EXPORT_MODULE and RCT_EXPORT_METHOD which depend on RCTBridgeModule.h
// We're using TurboModule architecture, so we don't need these

// Simple Objective-C method to register the module - not exposed to JS directly
- (void)registerUDPModule {
  // Get the shared UDP module instance
  UDPModule *udpModule = [UDPModule shared];
  if (udpModule == nil) {
    RCTLogError(@"UDPModuleRegistry: Failed to get UDPModule instance");
    return;
  }
  
  RCTLogInfo(@"UDPModuleRegistry: Successfully registered UDP module");
}

// Implement the remaining methods with simple stubs
+ (UDPModuleRegistry *)sharedRegistry {
  static UDPModuleRegistry *instance = nil;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    instance = [[UDPModuleRegistry alloc] init];
  });
  return instance;
}

- (id)moduleForName:(NSString *)name {
  // Simple implementation that just returns the UDPModule for 'UDPModule' name
  if ([name isEqualToString:@"UDPModule"]) {
    return [UDPModule shared];
  }
  return nil;
}

- (void)registerModule:(id)module {
  // Simple stub implementation
  RCTLogInfo(@"UDPModuleRegistry: registerModule called but not implemented");
}

// Updated getTurboModule to use generic id param type
// - (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(id)params // OLD Signature
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(NSString *)name
                                                       jsInvoker:(std::shared_ptr<facebook::react::CallInvoker>)theJsInvoker // NEW Signature
{
  // Extract what we need from the params
  // NSString *moduleName = [params valueForKey:@"moduleName"]; // No longer needed
  // std::shared_ptr<facebook::react::CallInvoker> jsInvoker = [params valueForKey:@"jsInvoker"]; // No longer needed, use theJsInvoker

  if ([name isEqualToString:@"UDPModule"]) { // This name *must* match JS and codegen spec for the TurboModule
    RCTLogInfo(@"UDPModuleRegistry: Providing UDPModuleTurbo instance for module name '%@'.", name);
    
    // Use the provider function with just the JS invoker
    return facebook::react::UDPModule_ModuleProvider(theJsInvoker);
  } else {
    RCTLogInfo(@"UDPModuleRegistry: getTurboModule called for module '%@', but only 'UDPModule' is supported by this registry.", name);
    return nullptr;
  }
}

@end 
#pragma clang diagnostic pop  // Close the pragma directive opened at the top 

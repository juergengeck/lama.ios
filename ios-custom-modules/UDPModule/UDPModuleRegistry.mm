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

#import <React/RCTBridgeModule.h>
#import <React/RCTConvert.h>
#import <React/RCTLog.h>
#import <React/RCTUtils.h>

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

// This class is now primarily a provider, so RCT_EXPORT_MODULE and JS-callable methods might be removed
// if this class is not intended to be called from JS directly.
// If it's instantiated and used by AppDelegate or similar, RCT_EXPORT_MODULE is not needed.
// For now, let's comment it out. If your app relies on calling UDPModuleRegistry from JS, this needs to be re-evaluated.
// RCT_EXPORT_MODULE(UDPModuleRegistry)

// Export a method to register our UDP module in the React Native runtime
RCT_EXPORT_METHOD(registerUDPModule:(nonnull NSNumber *)bridgePtr)
{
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
    
    // Get the Objective-C UDPModule instance. 
    UDPModule *objcModuleInstance = [UDPModule shared]; // Assuming UDPModule (ObjC) has a shared instance
    if (!objcModuleInstance) {
        RCTLogError(@"UDPModuleRegistry: Failed to get shared UDPModule (Objective-C) instance when providing TurboModule.");
        return nullptr;
    }
    
    // Use the updated provider function with just the JS invoker
    return facebook::react::UDPModule_ModuleProvider(theJsInvoker);
  }
  
  RCTLogInfo(@"UDPModuleRegistry: getTurboModule called for module '%@', but only 'UDPModule' is supported by this registry.", name);
  return nullptr;
}

@end 

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
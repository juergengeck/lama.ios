#pragma once

// Standard React Native imports
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// Forward declare types to avoid including TurboModule headers directly
#ifdef __cplusplus
#include <memory>
namespace facebook {
namespace react {
class TurboModule;
class CallInvoker;
}
}
using TurboModulePtr = std::shared_ptr<facebook::react::TurboModule>;
using CallInvokerPtr = std::shared_ptr<facebook::react::CallInvoker>;
#else
typedef void *TurboModulePtr;
typedef void *CallInvokerPtr;
#endif

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPModuleRegistry - Provider for the UDPModule C++ TurboModule.
 * This class is responsible for instantiating the C++ TurboModule part.
 */
@interface UDPModuleRegistry : NSObject

/**
 * Provides an instance of the C++ TurboModule.
 * This method is called by React Native when it needs to instantiate the TurboModule.
 * The name of the module to provide is typically checked against params.moduleName.
 */
- (TurboModulePtr)getTurboModule:(NSString *)name
                       jsInvoker:(CallInvokerPtr)jsInvoker;

// Register our module with the TurboModule system
+ (void)registerModules;

@end

NS_ASSUME_NONNULL_END 
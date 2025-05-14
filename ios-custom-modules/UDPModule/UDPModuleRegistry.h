#pragma once

// Standard React Native imports
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// Forward declare types to avoid including TurboModule headers directly
namespace facebook {
namespace react {
class TurboModule;
class CallInvoker;
}
}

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
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(NSString *)name
                                                       jsInvoker:(std::shared_ptr<facebook::react::CallInvoker>)jsInvoker;

// Register our module with the TurboModule system
+ (void)registerModules;

@end

NS_ASSUME_NONNULL_END 
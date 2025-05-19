#pragma once

/**
 * UDPModuleTurbo.h
 * 
 * This header provides TurboModule registration support for UDPDirectModule
 * with proper memory management annotations.
 */

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTLog.h>
#import <ReactCommon/RCTTurboModule.h>
#import <ReactCommon/CallInvoker.h>
#import <jsi/jsi.h>

@class UDPDirectModule;

// Forward declare the C++ spec class if not already done.
// This is crucial for UDPDirectModule.mm to know about UDPDirectModuleSpecJSI
namespace facebook {
namespace react {
class JSI_EXPORT UDPDirectModuleSpecJSI : public ObjCTurboModule {
 public:
  UDPDirectModuleSpecJSI(const ObjCTurboModule::InitParams &params);

 public:
  std::shared_ptr<facebook::react::CallInvoker> callInvoker_;
  __unsafe_unretained id<RCTBridgeModule> _Nullable moduleInstance_;
};
} // namespace react
} // namespace facebook

NS_ASSUME_NONNULL_BEGIN

/**
 * Provider class for registering the UDPDirectModule with the React Native TurboModule system
 * This implementation ensures proper memory management and JSI binding
 */
@interface UDPDirectModuleTurboProvider : NSObject <RCTBridgeModule, RCTTurboModule>

// Define the provider implementation
+ (instancetype)sharedProvider;

/**
 * Required by RCTTurboModule protocol
 * Creates and returns a TurboModule instance
 */
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params;

@end

NS_ASSUME_NONNULL_END 
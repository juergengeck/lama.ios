#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTLog.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>
#import <React/RCTUtils.h>

// Include standard C++ headers directly
#include <functional>
#include <memory>
#include <string>

#import "UDPModule.h"
#import "UDPModuleBridge.h"
#import "RCTNativeModuleRegistryMacro.h"
#import "UDPModuleCompat.h"

@implementation UDPModuleBridge

// Implementing RCTModuleProvider protocol
+ (Class)moduleClass {
  return [UDPModuleBridge class];
}

+ (NSString *)moduleName {
  return @"UDPModuleBridge";
}

// This is the standard implementation without arguments
// Note: We're commenting out RCT_EXPORT_MODULE() since we're using the RCTModuleProvider protocol
// and explicit module registration instead
// RCT_EXPORT_MODULE()

// Simple bridge to the regular UDPModule
RCT_EXPORT_METHOD(createSocket:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject) {
  UDPModule *udpModule = [UDPModule shared];
  if (!udpModule) {
    reject(@"not_available", @"UDPModule is not available", nil);
    return;
  }
  
  NSNumber *socketId = [udpModule createSocket];
  resolve(socketId);
}

RCT_EXPORT_METHOD(bind:(nonnull NSNumber *)socketId
                  port:(nonnull NSNumber *)port
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  UDPModule *udpModule = [UDPModule shared];
  if (!udpModule) {
    reject(@"not_available", @"UDPModule is not available", nil);
    return;
  }
  
  BOOL success = [udpModule bindSocket:socketId toPort:port];
  if (success) {
    resolve(nil);
  } else {
    reject(@"bind_error", @"Failed to bind UDP socket", nil);
  }
}

RCT_EXPORT_METHOD(close:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  UDPModule *udpModule = [UDPModule shared];
  if (!udpModule) {
    reject(@"not_available", @"UDPModule is not available", nil);
    return;
  }
  
  BOOL success = [udpModule closeSocket:socketId];
  if (success) {
    resolve(nil);
  } else {
    reject(@"close_error", @"Failed to close UDP socket", nil);
  }
}

// Required for TurboModule
+ (BOOL)requiresMainQueueSetup {
  return NO;
}

// This links the Objective-C class to the C++ TurboModule binding.
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<facebook::react::ObjCTurboModule>(params);
}

@end 
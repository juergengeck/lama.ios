#pragma once

#import <React/RCTBridgeModule.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>
#import "RCTModuleProviderProtocol.h"

NS_ASSUME_NONNULL_BEGIN

@interface UDPModuleBridge : NSObject <RCTBridgeModule, RCTTurboModule, RCTModuleProvider>

// Add class methods required by the RCTModuleProvider protocol
+ (Class)moduleClass;
+ (NSString *)moduleName;

@end

NS_ASSUME_NONNULL_END 
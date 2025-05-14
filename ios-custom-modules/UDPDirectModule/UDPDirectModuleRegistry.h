#pragma once

// Standard React Native imports
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

// TurboModule support
#import <ReactCommon/RCTTurboModule.h>

NS_ASSUME_NONNULL_BEGIN

@interface UDPDirectModuleRegistry : NSObject

// Register our module with the TurboModule system
+ (void)registerModules;

@end

NS_ASSUME_NONNULL_END 
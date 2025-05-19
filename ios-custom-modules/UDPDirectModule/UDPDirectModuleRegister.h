#pragma once

/**
 * UDPDirectModuleRegister.h
 * 
 * Header file for the UDPDirectModule registration with React Native TurboModule system
 */

#import <Foundation/Foundation.h>

@class RCTBridge;

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPDirectModuleRegister
 * 
 * This class ensures the UDPDirectModule's TurboModule provider is initialized.
 */
@interface UDPDirectModuleRegister : NSObject

/**
 * Ensures the TurboModule provider and its underlying module instance are created.
 * React Native's TurboModule system should handle the actual registration and JSI bridging.
 *
 * @param bridge The React Native bridge instance.
 */
+ (void)registerWithBridge:(RCTBridge *)bridge;

@end

NS_ASSUME_NONNULL_END 
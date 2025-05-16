/**
 * UDPDirectModuleRegistry.h
 *
 * Provides registration interface for UDPDirectModule with React Native's TurboModule system.
 * This interface handles the creation and registration of the native modules.
 */

#pragma once

#import <Foundation/Foundation.h>

@interface UDPDirectModuleRegistry : NSObject

/**
 * Register the UDPDirectModule with React Native
 *
 * This method creates an instance of the UDPDirectModule and returns it
 * for registration with the React Native TurboModule system.
 *
 * @return An instance of the module to be registered
 */
+ (NSObject *)register;

@end 
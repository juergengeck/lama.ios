/**
 * ========================================================================
 * IMPORTANT: iOS CUSTOM MODULES STAGING AREA
 * ========================================================================
 * 
 * This file is part of the ios-custom-modules directory which serves as a 
 * STAGING AREA for Expo prebuild process. 
 * 
 * During the Expo prebuild process, files from this directory will be copied 
 * into the generated iOS project. This allows us to maintain custom native 
 * modules separately from the auto-generated iOS code.
 * 
 * DO NOT modify files directly in the generated iOS project as those changes
 * will be overwritten on subsequent prebuilds. Instead, make changes here
 * and then run the prebuild process again.
 * 
 * ========================================================================
 * 
 * UDPModule.h - UDP module header
 * This file defines the UDPModule class interface that implements UDP socket functionality.
 */

#ifndef UDPModule_h
#define UDPModule_h

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <Network/Network.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPModule - Provides UDP socket functionality to React Native
 * 
 * This module implements UDP socket operations using Apple's Network.framework
 * and exposes them to JavaScript through React Native's module system.
 * It inherits from RCTEventEmitter to support event-based data reception.
 */
@interface UDPModule : RCTEventEmitter <RCTBridgeModule>

/**
 * Create a new UDP socket
 * @param options Dictionary of socket options
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)createSocket:(NSDictionary *)options
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject;

/**
 * Bind a socket to a port and address
 * @param socketId The socket ID to bind
 * @param port The port to bind to
 * @param address The address to bind to
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)bind:(nonnull NSNumber *)socketId
        port:(nonnull NSNumber *)port
     address:(nonnull NSString *)address
     resolve:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject;

/**
 * Send data through a socket
 * @param socketId The socket ID to send through
 * @param data The data to send
 * @param port The destination port
 * @param address The destination address
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)send:(nonnull NSNumber *)socketId
        data:(nonnull NSString *)data
        port:(nonnull NSNumber *)port
     address:(nonnull NSString *)address
     resolve:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject;

/**
 * Close a socket
 * @param socketId The socket ID to close
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)close:(nonnull NSNumber *)socketId
      resolve:(RCTPromiseResolveBlock)resolve
       reject:(RCTPromiseRejectBlock)reject;

/**
 * Test event emission system
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)testEventEmission:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject;

/**
 * Run diagnostic tests on the UDP system
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)diagnosticTest:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject;

@end

NS_ASSUME_NONNULL_END

#endif /* UDPModule_h */ 
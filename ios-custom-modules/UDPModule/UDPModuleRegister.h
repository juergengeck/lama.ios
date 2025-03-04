/**
 * This file declares the UDPModule class for the React Native runtime.
 * It works with the TurboModule system in React Native 0.76.
 */

#import <React/RCTEventEmitter.h>
#import <React/RCTBridgeModule.h>

NS_ASSUME_NONNULL_BEGIN

@interface UDPModule : RCTEventEmitter <RCTBridgeModule>

// Socket creation
- (void)createSocket:(BOOL)debug
           resolver:(RCTPromiseResolveBlock)resolve
           rejecter:(RCTPromiseRejectBlock)reject;

// Socket binding
- (void)bind:(NSInteger)port
     address:(NSString *)address
    resolver:(RCTPromiseResolveBlock)resolve
    rejecter:(RCTPromiseRejectBlock)reject;

// Send data
- (void)send:(NSString *)base64String
       port:(NSInteger)port
    address:(NSString *)address
   resolver:(RCTPromiseResolveBlock)resolve
   rejecter:(RCTPromiseRejectBlock)reject;

// Close socket
- (void)close:(RCTPromiseResolveBlock)resolve
     rejecter:(RCTPromiseRejectBlock)reject;

// Set broadcast mode
- (void)setBroadcast:(BOOL)flag
            resolver:(RCTPromiseResolveBlock)resolve
            rejecter:(RCTPromiseRejectBlock)reject;

// Set data event handler
- (void)setDataEventHandler:(BOOL)enable;

// Add membership to multicast group
- (void)addMembership:(NSString *)multicastAddress
             resolver:(RCTPromiseResolveBlock)resolve
             rejecter:(RCTPromiseRejectBlock)reject;

// Drop membership from multicast group
- (void)dropMembership:(NSString *)multicastAddress
              resolver:(RCTPromiseResolveBlock)resolve
              rejecter:(RCTPromiseRejectBlock)reject;

// Get address info
- (void)getAddress:(RCTPromiseResolveBlock)resolve
          rejecter:(RCTPromiseRejectBlock)reject;

// Set TTL
- (void)setTTL:(NSInteger)ttl
      resolver:(RCTPromiseResolveBlock)resolve
      rejecter:(RCTPromiseRejectBlock)reject;

// Set multicast TTL
- (void)setMulticastTTL:(NSInteger)ttl
               resolver:(RCTPromiseResolveBlock)resolve
               rejecter:(RCTPromiseRejectBlock)reject;

// Set multicast loopback
- (void)setMulticastLoopback:(BOOL)flag
                    resolver:(RCTPromiseResolveBlock)resolve
                    rejecter:(RCTPromiseRejectBlock)reject;

@end

NS_ASSUME_NONNULL_END 
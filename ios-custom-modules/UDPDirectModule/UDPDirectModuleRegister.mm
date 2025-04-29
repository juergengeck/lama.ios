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
 * This file registers the UDPDirectModule with the React Native runtime.
 * It uses the TurboModule system in React Native 0.76.
 */

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTLog.h>
#import <React/RCTBridge.h>
// Remove this line and use forward declaration instead
// #import <React/RCTCallableJSModules.h>

// Forward declare the RCTCallableJSModules class
@class RCTCallableJSModules;

// For New Architecture - conditionally include TurboModule headers
#if RCT_NEW_ARCH_ENABLED
#import <ReactCommon/RCTTurboModule.h>
#endif

// Forward declare the installation function
extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt);

@interface RCT_EXTERN_MODULE(UDPDirectModule, RCTEventEmitter)
RCT_EXTERN_METHOD(createBuffer:(nonnull NSNumber *)size
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(releaseBuffer:(nonnull NSNumber *)bufferId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(sendDirect:(nonnull NSNumber *)socketId
                  bufferId:(nonnull NSNumber *)bufferId
                  length:(nonnull NSNumber *)length
                  host:(nonnull NSString *)host
                  port:(nonnull NSNumber *)port
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(registerDirectMessages:(nonnull NSNumber *)socketId
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(unregisterDirectMessages:(nonnull NSNumber *)socketId
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(addListener:(NSString *)eventName)
RCT_EXTERN_METHOD(removeListeners:(double)count)
@end

// Register the module provider for the New Architecture
extern "C" {
  __attribute__((visibility("default")))
  void UDPDirectModuleRegisterProviders() {
    NSLog(@"🎯 Registering UDPDirectModule provider with native system...");
  }
  
  // This will be called on app startup
  __attribute__((constructor))
  static void UDPDirectModuleInitializeOnStartup(void) {
    NSLog(@"🚀 Initializing UDPDirectModule on startup");
    
    // Additional startup initialization can go here
    // This is also a good place to log the module's availability
    dispatch_async(dispatch_get_main_queue(), ^{
      NSLog(@"📱 UDPDirectModule is ready for use");
    });
  }
} 
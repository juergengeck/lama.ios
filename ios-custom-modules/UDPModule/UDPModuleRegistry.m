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
 * UDPModuleRegistry.m - Auto-register UDP module with React Native
 * This file automatically registers the UDP module with the React Native runtime
 * without requiring manual AppDelegate changes.
 */

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTBridge.h>

// Forward declare the UDPModule class
@interface UDPModule : NSObject <RCTBridgeModule>
@end

// Forward declare the TurboModule provider function - follows React Native 0.79 conventions
#ifdef __cplusplus
extern "C" {
#endif
  // The correct provider function signature for React Native 0.79
  void* UDPModuleModuleProvider(const char* name, void* jsInvoker);
#ifdef __cplusplus
}
#endif

// Registry to auto-register the UDPModule with React Native
@interface UDPModuleRegistry : NSObject
+ (void)registerModules;
@end

@implementation UDPModuleRegistry

// This will be called automatically during app initialization
+ (void)load {
  NSLog(@"UDPModuleRegistry: Auto-registering module");
  
  // Register for the bridge notification to handle legacy mode
  [[NSNotificationCenter defaultCenter] addObserver:self 
                                           selector:@selector(bridgeDidCreateNotification:) 
                                               name:RCTBridgeWillReloadNotification 
                                             object:nil];
  
  // React Native will automatically find TurboModule providers
  // during initialization - no manual registration required
  NSLog(@"UDPModuleRegistry: TurboModule will register automatically via provider function");
}

// Register with TurboModule system
+ (void)registerTurboModule {
  NSLog(@"UDPModuleRegistry: TurboModule registration managed by React Native runtime");
}

// Called when the React Native bridge is created (legacy mode)
+ (void)bridgeDidCreateNotification:(NSNotification *)notification {
  RCTBridge *bridge = notification.userInfo[@"bridge"];
  if (!bridge) {
    NSLog(@"UDPModuleRegistry: Bridge not found in notification");
    return;
  }
  
  NSLog(@"UDPModuleRegistry: Bridge created, module will auto-register via RCT_EXPORT_MODULE()");
}

+ (void)registerModules {
  // For most cases, RCT_EXPORT_MODULE() in UDPModule.mm is sufficient
  NSLog(@"UDPModuleRegistry: Native modules will auto-register");
}

@end 
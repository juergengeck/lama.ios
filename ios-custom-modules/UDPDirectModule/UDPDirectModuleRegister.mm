#import "UDPDirectModuleRegister.h"
#import "UDPModuleTurbo.h"
#import "UDPDirectModule.h"

#import <React/RCTBridge.h>
#import <React/RCTLog.h>

/**
 * UDPDirectModuleRegister
 * 
 * This file handles the registration of UDPDirectModule with React Native's TurboModule system.
 * It ensures the TurboModule provider is initialized.
 * 
 * NOTE: As of the latest implementation, this explicit registration is redundant when the
 * UDPDirectModuleTurboProvider class is properly exported with RCT_EXPORT_MODULE(UDPDirectModule)
 * in UDPModuleTurbo.mm. React Native's module system will automatically register the provider.
 * 
 * This class is kept for backward compatibility and as a fallback mechanism.
 */

@implementation UDPDirectModuleRegister

+ (void)registerWithBridge:(RCTBridge *)bridge {
  RCTLogInfo(@"UDPDirectModuleRegister: Ensuring UDPDirectModule provider is initialized for bridge %p", bridge);
  
  // For TurboModules, the React Native engine will access the module 
  // provider through RCTTurboModuleManager. We just need to ensure our provider 
  // and the underlying module instance are created.
  // 
  // Note: With RCT_EXPORT_MODULE properly added to UDPDirectModuleTurboProvider,
  // this manual initialization becomes redundant but is kept for safety.
  
  UDPDirectModuleTurboProvider *provider = [UDPDirectModuleTurboProvider sharedProvider];
  if (!provider) {
    RCTLogError(@"UDPDirectModuleRegister: Failed to create UDPDirectModuleTurboProvider instance.");
    // Depending on the RN version, this might not be a fatal error if the system
    // can still discover and create it. For now, we just log.
  }
  
  UDPDirectModule *moduleInstance = [UDPDirectModule sharedInstance];
  if (!moduleInstance) {
    RCTLogError(@"UDPDirectModuleRegister: Failed to create UDPDirectModule singleton instance.");
    // This is more critical as the provider relies on it.
    return; // Or throw an exception if appropriate for the app lifecycle
  }
  
  RCTLogInfo(@"UDPDirectModuleRegister: UDPDirectModuleTurboProvider and UDPDirectModule instances are available.");
  
  // The explicit JSI initialization via RCTJavaScriptDidLoadNotification and initializeJSI method
  // is no longer needed as we are removing the direct JSI binding path (installUDPDirectModule).
  // The TurboModule system handles JSI interactions via the C++ spec (UDPModuleSpec.mm).
}

@end 
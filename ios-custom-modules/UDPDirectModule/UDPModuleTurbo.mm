#import "UDPModuleTurbo.h"
#import "UDPDirectModule.h"
// #import "UDPDirectModuleJSIBindings.h" // No longer needed
#import "SharedBufferHostObject.h"
#import "UDPDirectModuleCxxImpl.h"
#import "UDPErrorCodes.h"

#import <React/RCTUtils.h>
#import <React/RCTLog.h>
#import <jsi/jsi.h>
#import <ReactCommon/TurboModuleUtils.h>
#import <ReactCommon/TurboModule.h>
#import <ReactCommon/TurboModuleUtils.h>

// IMPORTANT: The generated Codegen header is causing issues - comment it out for now
// #import "UDPDirectModuleSpecJSI.h" // Assuming this path will be resolved by header search paths

using namespace facebook::jsi;
using namespace facebook::react;

// SimpleTurboModule class definition removed as it's no longer used.

@implementation UDPDirectModuleTurboProvider {
  UDPDirectModule *_moduleInstance;
}

static UDPDirectModuleTurboProvider *sharedInstance = nil;

+ (instancetype)sharedProvider {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    sharedInstance = [[self alloc] init];
  });
  return sharedInstance;
}

- (instancetype)init {
  if (self = [super init]) {
    // Ensure the UDPDirectModule singleton is created and initialized.
    // Calling [[UDPDirectModule alloc] init] would be problematic if it's a true singleton
    // managed by dispatch_once in its own allocWithZone. 
    // The [UDPDirectModule sharedInstance] should ideally trigger its creation if not already done.
    // However, the current pattern in UDPDirectModule.mm is that `sharedInstance` only returns the var.
    // Let's explicitly trigger allocation if needed.
    if ([UDPDirectModule sharedInstance] == nil) {
        // This will call UDPDirectModule's allocWithZone and then its init method.
        _moduleInstance = [[UDPDirectModule alloc] init]; 
        RCTLogInfo(@"UDPDirectModuleTurboProvider: Explicitly created UDPDirectModule instance during provider init.");
    } else {
        _moduleInstance = [UDPDirectModule sharedInstance];
        RCTLogInfo(@"UDPDirectModuleTurboProvider: Obtained existing UDPDirectModule instance during provider init.");
    }
    
    if (!_moduleInstance) {
        // This would be a more critical failure if alloc/init returned nil, which is rare for standard ObjC objects.
        RCTLogError(@"UDPDirectModuleTurboProvider: CRITICAL - _moduleInstance is nil even after attempting creation in init.");
    }
  }
  return self;
}

// Export with the canonical module name so JS can look it up via NativeModules. 
RCT_EXPORT_MODULE(UDPDirectModule);

// Required by RCTBridgeModule
+ (BOOL)requiresMainQueueSetup {
  return NO;
}

// Used for TurboModule - constants must be returned synchronously
- (NSDictionary *)getConstants {
  return @{
    @"VERSION": @"1.0.0",
    @"TURBO_ENABLED": @YES,
    @"ErrorCodes": @{
            @"SOCKET_NOT_FOUND": UDP_ERR_SOCKET_NOT_FOUND,
            @"ALREADY_BOUND": UDP_ERR_ALREADY_BOUND,
            @"SOCKET_CLOSED": UDP_ERR_SOCKET_CLOSED,
            @"INVALID_ARGUMENTS": UDP_ERR_INVALID_ARGUMENTS,
            @"INVALID_BASE64": UDP_ERR_INVALID_BASE64,
            @"BIND_FAILED": UDP_ERR_BIND_FAILED,
            @"SEND_FAILED": UDP_ERR_SEND_FAILED,
            @"RECEIVE_FAILED": UDP_ERR_RECEIVE_FAILED,
            @"BEGIN_RECEIVE_FAILED": UDP_ERR_BEGIN_RECEIVE_FAILED,
            @"INTERNAL_EXCEPTION": UDP_ERR_INTERNAL_EXCEPTION
    }
  };
}

- (void)invalidate {
  RCTLogInfo(@"UDPDirectModuleTurboProvider: Invalidating");
}

// This is the implementation of the RCTTurboModule protocol
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
  RCTLogInfo(@"UDPDirectModuleTurboProvider: getTurboModule called. Module name from params: %s", params.moduleName.c_str());

  // Ensure our underlying Objective-C module instance is available.
  if (_moduleInstance == nil) {
    RCTLogWarn(@"UDPDirectModuleTurboProvider: _moduleInstance was nil in getTurboModule. Attempting to re-create.");
    // Use the shared instance accessor which should handle creation if necessary.
    _moduleInstance = [UDPDirectModule sharedInstance];
    if (_moduleInstance == nil) { // If it's still nil after trying to get shared instance
        _moduleInstance = [[UDPDirectModule alloc] init]; // Attempt direct creation as a last resort
        RCTLogInfo(@"UDPDirectModuleTurboProvider: Explicitly created UDPDirectModule instance during getTurboModule after shared instance was nil.");
    } else {
        RCTLogInfo(@"UDPDirectModuleTurboProvider: Obtained UDPDirectModule instance via sharedInstance in getTurboModule.");
    }

    if (_moduleInstance == nil) {
        RCTLogError(@"UDPDirectModuleTurboProvider: CRITICAL - Failed to get or create UDPDirectModule instance in getTurboModule. Returning nullptr.");
        return nullptr;
    }
  }

  @try {
    // C++ try-catch block nested within Objective-C @try
    try {
      RCTLogInfo(@"UDPDirectModuleTurboProvider: Creating the actual CXX TurboModule implementation.");
      
      // Return a simplified TurboModule implementation as a workaround
      // until proper codegen integration is set up
      // return std::make_shared<SimpleTurboModule>(params.jsInvoker);
      
      // TODO: Restore original implementation once codegen is properly set up
      return std::make_shared<facebook::react::UDPDirectModuleCxxImpl>(params.jsInvoker, params.bridge);
    } catch (const std::exception& e) { // C++ catch for std::exception
      RCTLogError(@"UDPDirectModuleTurboProvider: C++ exception creating TurboModule: %s", e.what());
      return nullptr;
    } catch (...) { // Catch any other C++ exceptions
      RCTLogError(@"UDPDirectModuleTurboProvider: Unknown C++ exception creating TurboModule.");
      return nullptr;
    }
  } @catch (NSException *exception) { // Objective-C @catch for NSException
    RCTLogError(@"UDPDirectModuleTurboProvider: Objective-C exception creating TurboModule: %@ - %@", 
                exception.name, exception.reason);
    return nullptr;
  } 
}

@end 
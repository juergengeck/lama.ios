#import "UDPModuleTurbo.h"
#import "UDPDirectModuleCxxImpl.h"

#import <React/RCTLog.h>
#import <jsi/jsi.h>
#import <ReactCommon/TurboModule.h>
#import <ReactCommon/TurboModuleUtils.h>
#import <React/RCTUtils.h>
#import <React/RCTBridge.h>
#include <memory>
#include <functional>

using namespace facebook::jsi;
using namespace facebook::react;

@implementation UDPDirectModuleTurboProvider

RCT_EXPORT_MODULE(UDPDirectModule);

// Required by RCTBridgeModule protocol
+ (BOOL)requiresMainQueueSetup {
    return NO;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        // Note: C++ implementation will be created in getTurboModule with proper jsInvoker
        // Listen for NSNotificationCenter events from UDPDirectModuleCxxImpl
        [[NSNotificationCenter defaultCenter] addObserver:self
                                                 selector:@selector(handleUDPEvent:)
                                                     name:@"RNUDPModuleEvent"
                                                   object:nil];
        NSLog(@"[UDPDirectModuleTurboProvider] Initialized and listening for UDP events");
    }
    return self;
}

- (void)dealloc {
    [[NSNotificationCenter defaultCenter] removeObserver:self];
}

- (void)handleUDPEvent:(NSNotification *)notification {
    NSDictionary *userInfo = notification.userInfo;
    if (userInfo && userInfo[@"eventName"]) {
        NSString *eventName = userInfo[@"eventName"];
        NSLog(@"[UDPDirectModuleTurboProvider] Emitting %@ event to React Native: %@", eventName, userInfo);
        
        // Use the EventEmitter callback for proper event emission
        [self emitEvent:eventName withData:userInfo];
    }
}

#pragma mark - Event Emission Helper

/**
 * Helper method to emit events using the EventEmitterCallback
 */
- (void)emitEvent:(NSString *)eventName withData:(NSDictionary *)data {
    NSLog(@"[UDPDirectModule] Emitting event: %@ with data: %@", eventName, data);
    
    // For TurboModules, we need to emit events via the DeviceEventEmitter
    // Get the bridge instance from the module registry
    dispatch_async(dispatch_get_main_queue(), ^{
        // Use RCTDeviceEventEmitter to send events to JavaScript
        [[NSNotificationCenter defaultCenter] postNotificationName:@"RCTDeviceEventEmitterEmitEvent"
                                                            object:nil
                                                          userInfo:@{
                                                              @"name": eventName,
                                                              @"body": data
                                                          }];
        
        NSLog(@"[UDPDirectModule] Event %@ posted to RCTDeviceEventEmitter", eventName);
    });
}

/**
 * Legacy bridge event emission support (for bridge compatibility)
 */
- (void)sendEventWithName:(NSString *)eventName body:(id)body {
    if (body) {
        [self emitEvent:eventName withData:body];
    }
}

/**
 * Required EventEmitter support method
 */
- (NSArray<NSString *> *)supportedEvents {
    return @[@"message", @"error", @"close"];
}

#pragma mark - TurboModule Protocol Implementation

// NOTE: The actual TurboModule methods are implemented in the C++ layer (UDPDirectModuleCxxImpl)
// The generated JSI bridge (NativeUdpModuleSpecJSI) automatically forwards calls from JavaScript
// directly to the C++ implementation. These stub methods should not be called.

// All UDP method implementations are in the C++ layer (UDPDirectModuleCxxImpl.mm)
// The TurboModule system automatically bridges JavaScript calls to C++ via the generated JSI layer

// Event listener methods are also implemented in the C++ layer

#pragma mark - TurboModule Registration

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
    RCTLogInfo(@"UDPDirectModuleTurboProvider: getTurboModule called for module: %s", params.moduleName.c_str());

    if (strcmp(params.moduleName.c_str(), "UDPDirectModule") != 0) {
        RCTLogError(@"UDPDirectModuleTurboProvider: Requested module name '%s' does not match expected 'UDPDirectModule'.", params.moduleName.c_str());
        return nullptr;
    }

    @try {
        RCTLogInfo(@"UDPDirectModuleTurboProvider: Creating C++ TurboModule directly (no Objective-C delegate).");
        // Return the C++ TurboModule directly - this will handle all JSI bridging
        // JavaScript → JSI → C++ implementation directly
        auto cxxModule = std::shared_ptr<facebook::react::UDPDirectModuleCxxImpl>(
            new facebook::react::UDPDirectModuleCxxImpl(params.jsInvoker)
        );
        _cppDelegate = cxxModule;
        
        RCTLogInfo(@"UDPDirectModuleTurboProvider: C++ TurboModule created successfully.");
        return cxxModule;
    } @catch (NSException *exception) {
        RCTLogError(@"UDPDirectModuleTurboProvider: Exception creating C++ TurboModule: %@ - %@", 
                    exception.name, exception.reason);
        return nullptr;
    } @catch (...) {
        RCTLogError(@"UDPDirectModuleTurboProvider: Unknown C++ exception creating C++ TurboModule.");
        return nullptr;
    }
}

#pragma mark - Test Method (temporary)

- (void)emitTestEvent {
    dispatch_async(dispatch_get_main_queue(), ^{
        RCTLogInfo(@"[UDPDirectModule] Emitting test message event");
        NSDictionary *testMessage = @{
            @"socketId": @"test-socket",
            @"data": @"dGVzdCBkYXRh", // "test data" in base64
            @"address": @"127.0.0.1",
            @"port": @8080,
            @"family": @"IPv4"
        };
        [self emitEvent:@"message" withData:testMessage];
    });
}

@end
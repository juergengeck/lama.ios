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
{
  NSInteger _listenerCount;
}

// Inherit from RCTEventEmitter to leverage built-in event infrastructure
// NOTE: RCTEventEmitter already conforms to RCTBridgeModule

RCT_EXPORT_MODULE(UDPDirectModule);

// RCTEventEmitter subclasses usually require main-queue setup for safe observer registration
+ (BOOL)requiresMainQueueSetup {
    return NO;
}

#pragma mark - Lifecycle / Observing

- (instancetype)init {
    self = [super init];
    if (self) {
        NSLog(@"[UDPDirectModuleTurboProvider] Initialised and listening for UDP events");
        // Listen for NSNotificationCenter events from UDPDirectModuleCxxImpl
        [[NSNotificationCenter defaultCenter] addObserver:self
                                                 selector:@selector(handleUDPEvent:)
                                                     name:@"RNUDPModuleEvent"
                                                   object:nil];
    }
    return self;
}

- (void)dealloc {
    NSLog(@"[UDPDirectModuleTurboProvider] Deallocating and removing observer");
    [[NSNotificationCenter defaultCenter] removeObserver:self];
}

#pragma mark - RCTEventEmitter

- (NSArray<NSString *> *)supportedEvents {
    return @[@"message", @"error", @"close"];
}

- (void)startObserving {
    _listenerCount++;
    NSLog(@"[UDPDirectModuleTurboProvider] startObserving, listeners: %ld", (long)_listenerCount);
}

- (void)stopObserving {
    _listenerCount--;
    if (_listenerCount < 0) {
      _listenerCount = 0;
    }
    NSLog(@"[UDPDirectModuleTurboProvider] stopObserving, listeners: %ld", (long)_listenerCount);
}

#pragma mark - Event Handling

- (void)handleUDPEvent:(NSNotification *)notification {
    if (_listenerCount == 0) {
        NSLog(@"[UDPDirectModuleTurboProvider] No listeners, dropping event: %@", notification.userInfo[@"eventName"]);
        return;
    }

    NSDictionary *userInfo = notification.userInfo;
    NSString *eventName = userInfo[@"eventName"];
    id eventData = userInfo[@"eventData"];

    if (eventName) {
        [self sendEventWithName:eventName body:eventData];
    }
}

#pragma mark - RCTTurboModule

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
    NSLog(@"[UDPDirectModuleCxxImpl] Lightweight TurboModule initialization - deferring resource allocation");
    auto cxxModule = std::make_shared<facebook::react::UDPDirectModuleCxxImpl>(params.jsInvoker);
    self.cppDelegate = cxxModule;
    return cxxModule;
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
        [self sendEventWithName:@"message" body:testMessage];
    });
}

@end
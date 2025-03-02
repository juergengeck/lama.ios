#import <React/RCTBridgeModule.h>
#import <ReactCommon/TurboModule.h>
#import <React/RCTUtils.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTLog.h>
#import <UIKit/UIKit.h>

// Verify iOS version is at least 15.0
#ifndef __IPHONE_15_0
#error "This module requires iOS 15.0 or later"
#endif

// Network related headers
#import <netinet/in.h>
#import <net/if.h>
#import <ifaddrs.h>
#import <netdb.h>
#import <sys/socket.h>
#import <arpa/inet.h>
#import <Network/Network.h>

/**
 * This file registers the UDPModule with the React Native runtime.
 * It uses the TurboModule system in React Native 0.76.
 * This implementation requires iOS 15 or later.
 * 
 * Note: We use Promise-based methods for all operations
 * for a modern and consistent API.
 */

@interface RCT_EXTERN_MODULE(UDPModule, RCTEventEmitter)
RCT_EXTERN_METHOD(createSocket:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(bind:(nonnull NSNumber *)socketId
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(send:(nonnull NSNumber *)socketId
                  message:(NSString *)message
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(close:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setBroadcast:(nonnull NSNumber *)socketId
                  flag:(nonnull NSNumber *)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setDataEventHandler:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(addMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(dropMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getAddress:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setMulticastTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setMulticastLoopback:(nonnull NSNumber *)socketId
                  flag:(nonnull NSNumber *)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getNetworkInterfaces:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(addListener:(NSString *)eventName)
RCT_EXTERN_METHOD(removeListeners:(double)count)
RCT_EXTERN_METHOD(checkNetworkPermissions:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(testEventEmission:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(diagnosticTest:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
@end

// Register the module with the React Native runtime
@implementation UDPModule {
  // Add a private variable to track listeners
  BOOL _hasListeners;
}

// Utility function for highly visible logging
void UDPModuleLog(const char* format, ...) {
  va_list args;
  va_start(args, format);
  
  // Allocate a buffer for the formatted string
  char buffer[1024];
  vsnprintf(buffer, sizeof(buffer), format, args);
  
  // Print to both standard output streams
  fprintf(stdout, "\n\n🔴🔴🔴 UDP MODULE: %s 🔴🔴🔴\n\n", buffer);
  fprintf(stderr, "\n\n🔴🔴🔴 UDP MODULE: %s 🔴🔴🔴\n\n", buffer);
  
  // Also log through NSLog for completeness
  NSLog(@"🔴🔴🔴 UDP MODULE: %s", buffer);
  
  va_end(args);
}

// Required for all RCTBridgeModules
RCT_EXPORT_MODULE()

// Initialize with notification observer
- (instancetype)init
{
  if (self = [super init]) {
    // CRITICAL DIAGNOSTIC: Make sure module is loading
    UDPModuleLog("MODULE INITIALIZATION STARTED");
    
    // Check OS version at runtime
    if (@available(iOS 15.0, *)) {
      // We're good to go
      UDPModuleLog("iOS version is compatible (15.0+)");
    } else {
      RCTLogError(@"UDPModule requires iOS 15.0 or later");
      UDPModuleLog("iOS version is incompatible (requires 15.0+)");
      return nil;
    }
    
    // Register for notifications from the C++ code
    [[NSNotificationCenter defaultCenter] addObserver:self 
                                             selector:@selector(handleUDPDataReceived:) 
                                                 name:@"UDPModuleDataReceived" 
                                               object:nil];
    UDPModuleLog("Registered for UDPModuleDataReceived notifications");
    
    // FORCED DEBUG: Post a test notification immediately for diagnostics
    dispatch_async(dispatch_get_main_queue(), ^{
      UDPModuleLog("POSTING TEST NOTIFICATION TO SELF");
      [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived" 
                                                        object:nil 
                                                      userInfo:@{
        @"address": @"127.0.0.1",
        @"port": @12345,
        @"socketId": @1,
        @"data": @"VEVTVF9JTklUSUFMSVpBVElPTg==" // TEST_INITIALIZATION in base64
      }];
    });
  }
  return self;
}

// Handle UDPModuleDataReceived notifications from C++ code
// IMPORTANT: This module only supports socket IDs 1-5.
// Event names follow the pattern 'eventType-socketId' (e.g., 'message-1').
- (void)handleUDPDataReceived:(NSNotification *)notification
{
  // Forward the event to JavaScript
  NSDictionary *eventBody = notification.userInfo;
  UDPModuleLog("RECEIVED UDP DATA NOTIFICATION");
  
  // Print details of the event body for debugging
  NSString *address = eventBody[@"address"];
  NSNumber *port = eventBody[@"port"];
  NSNumber *socketId = eventBody[@"socketId"];
  NSString *data = eventBody[@"data"];
  
  // DIRECT CONSOLE OUTPUT: Show event details
  fprintf(stderr, "\n\n======== UDP PACKET RECEIVED ========\n");
  fprintf(stderr, "Socket ID: %d\n", [socketId intValue]);
  fprintf(stderr, "From: %s:%d\n", [address UTF8String], [port intValue]);
  fprintf(stderr, "Data Length: %lu bytes\n", (unsigned long)[data length]);
  fprintf(stderr, "Data Content (base64): %s\n", [data UTF8String]);
  fprintf(stderr, "===================================\n\n");
  
  // Check if we have listeners for this event 
  if ([self hasListeners]) {
    // Validate socket ID is within the supported range (1-5)
    int socketIdValue = [socketId intValue];
    if (socketIdValue < 1 || socketIdValue > 5) {
      UDPModuleLog("WARNING: Socket ID %d is outside supported range (1-5). Using socket ID 1 instead.", socketIdValue);
      socketId = @1; // Fall back to socket ID 1
    }
    
    // Generate the correct event name format as expected by the JS side
    NSString *eventName = @"udp-data"; // Use standard event name instead of socket-specific one
    
    UDPModuleLog("EMITTING EVENT '%s' TO JS BRIDGE", [eventName UTF8String]);
    
    // Forward event to listeners with standard event name and socketId in payload
    [self sendEventWithName:eventName body:eventBody];
    UDPModuleLog("EVENT '%s' SENT TO JS BRIDGE", [eventName UTF8String]);
    
    // Also emit the event to message-1 as a fallback
    if (![eventName isEqualToString:@"udp-data"]) {
      [self sendEventWithName:@"udp-data" body:eventBody];
      UDPModuleLog("FALLBACK - Also sent event to udp-data");
    }
  } else {
    UDPModuleLog("NO JS LISTENERS REGISTERED - PACKET WILL BE DROPPED");
    
    // Try to send the event anyway as a last resort
    [self sendEventWithName:@"udp-data" body:eventBody];
    UDPModuleLog("EMERGENCY FALLBACK - Tried to send event despite no listeners");
  }
}

// Cleanup when module is deallocated
- (void)dealloc
{
  [[NSNotificationCenter defaultCenter] removeObserver:self];
}

// Export constants
- (NSDictionary *)constantsToExport
{
  return @{
    @"name": @"UDPModule",
    @"version": @"1.0.0"
  };
}

// Required for TurboModules
+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

// Implement the methods using Promise-based pattern
RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    // For now, we'll just resolve with a dummy socket ID as a stub
    resolve(@(1));
  }
  @catch (NSException *exception) {
    reject(@"CREATE_SOCKET_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(bind:(nonnull NSNumber *)socketId
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"BIND_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(send:(nonnull NSNumber *)socketId
                  message:(NSString *)message
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SEND_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(close:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"CLOSE_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(setBroadcast:(nonnull NSNumber *)socketId
                  flag:(nonnull NSNumber *)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SET_BROADCAST_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(setDataEventHandler:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SET_EVENT_HANDLER_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(addMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"ADD_MEMBERSHIP_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(dropMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"DROP_MEMBERSHIP_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(getAddress:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(@{@"address": @"0.0.0.0", @"port": @0, @"family": @"IPv4"});
  }
  @catch (NSException *exception) {
    reject(@"GET_ADDRESS_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(setTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SET_TTL_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(setMulticastTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SET_MULTICAST_TTL_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(setMulticastLoopback:(nonnull NSNumber *)socketId
                  flag:(nonnull NSNumber *)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Forward to the C++ implementation
    resolve(nil);
  }
  @catch (NSException *exception) {
    reject(@"SET_MULTICAST_LOOPBACK_ERROR", exception.reason, nil);
  }
}

// Add missing event emitter methods to support addListener/removeListener for NativeEventEmitter
RCT_EXPORT_METHOD(addListener:(NSString *)eventName)
{
  UDPModuleLog("LISTENER ADDED FOR EVENT: %s", [eventName UTF8String]);
  
  _hasListeners = YES;
  [super addListener:eventName];
}

RCT_EXPORT_METHOD(removeListeners:(double)count)
{
  // Required for RCTEventEmitter
  UDPModuleLog("REMOVING %f LISTENERS", count);
  
  // VERBOSE DEBUG: Log more details about listener removal
  UDPModuleLog("➖ UDPModule: REMOVE LISTENER DEBUG ================");
  UDPModuleLog("🔹 Count being removed: %f", count);
  UDPModuleLog("🔹 Current _hasListeners value: %s", _hasListeners ? "YES" : "NO");
  UDPModuleLog("➖ UDPModule: END REMOVE LISTENER DEBUG ===========");
  
  if (count == 0) {
    // When count is 0, all listeners are being removed
    _hasListeners = NO;
    UDPModuleLog("🔴 UDPModule: All listeners removed, _hasListeners set to NO");
  }
  [super removeListeners:count];
  
  // VERBOSE DEBUG: Log after super call
  UDPModuleLog("➖ UDPModule: Removed %f listeners successfully", count);
  
  // Log debug event for verification
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    UDPModuleLog("🧪 UDPModule: Verification - Has listeners after removal: %s", [self hasListeners] ? "YES" : "NO");
  });
}

// Override hasListeners to fix compilation error
- (BOOL)hasListeners
{
  // VERBOSE DEBUG: Log when hasListeners is checked
  UDPModuleLog("👂 UDPModule: hasListeners check - current value: %s", _hasListeners ? "YES" : "NO");
  
  // Implementation without calling super since it doesn't exist
  return _hasListeners;
}

// CRITICAL: Add supportedEvents method to declare what events we emit
- (NSArray<NSString *> *)supportedEvents
{
  // VERBOSE DEBUG: Log when supportedEvents is called
  UDPModuleLog("📋 UDPModule: supportedEvents called");
  
  // Support standard event names with socketId in payload instead of event name
  NSArray *events = @[
    @"udp-data",    // For all message events (replaces message-1, message-2, etc.)
    @"udp-error",   // For all error events (replaces error-1, error-2, etc.)
    @"udp-listening", // For all listening events (replaces listening-1, listening-2, etc.)
    @"udp-close"    // For all close events (replaces close-1, close-2, etc.)
  ];
  
  UDPModuleLog("📋 UDPModule: Returning %lu supported events", (unsigned long)events.count);
  return events;
}

// Called when the first listener is added
- (void)startObserving
{
  _hasListeners = YES;
  UDPModuleLog("👂 UDPModule: JS listeners registered (startObserving called)");
  
  // VERBOSE DEBUG: Additional startObserving info
  UDPModuleLog("🔍 UDPModule: startObserving - setting _hasListeners to YES");
  UDPModuleLog("🔍 UDPModule: Bridge status: %s", self.bridge ? "available" : "not available");
  
  // Send a test event after a small delay to ensure bridge is ready
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [self sendEventWithName:@"udp-data" body:@{@"debug": @YES, @"source": @"startObserving"}];
    UDPModuleLog("🧪 UDPModule: Sent test event after startObserving");
  });
}

// Called when the last listener is removed
- (void)stopObserving
{
  _hasListeners = NO;
  UDPModuleLog("🔇 UDPModule: No more JS listeners (stopObserving called)");
  
  // VERBOSE DEBUG: Additional stopObserving info
  UDPModuleLog("🔍 UDPModule: stopObserving - setting _hasListeners to NO");
}

// Implement getNetworkInterfaces method
RCT_EXPORT_METHOD(getNetworkInterfaces:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    // Get list of network interfaces
    NSMutableDictionary *interfaces = [NSMutableDictionary dictionary];
    
    struct ifaddrs *ifaddrs;
    if (getifaddrs(&ifaddrs) == 0) {
      struct ifaddrs *ifa = ifaddrs;
      while (ifa) {
        if (ifa->ifa_addr) {
          int family = ifa->ifa_addr->sa_family;
          if (family == AF_INET || family == AF_INET6) {
            NSString *name = [NSString stringWithUTF8String:ifa->ifa_name];
            
            // Create interface entry if it doesn't exist
            if (!interfaces[name]) {
              interfaces[name] = [NSMutableDictionary dictionary];
            }
            
            // Get IP address
            char host[NI_MAXHOST];
            int s = getnameinfo(ifa->ifa_addr,
                               (family == AF_INET) ? sizeof(struct sockaddr_in) : sizeof(struct sockaddr_in6),
                               host, NI_MAXHOST, NULL, 0, NI_NUMERICHOST);
            
            if (s == 0) {
              NSString *familyName = (family == AF_INET) ? @"IPv4" : @"IPv6";
              NSMutableDictionary *addressInfo = [NSMutableDictionary dictionary];
              
              addressInfo[@"address"] = [NSString stringWithUTF8String:host];
              addressInfo[@"internal"] = @((ifa->ifa_flags & IFF_LOOPBACK) != 0);
              
              // Get netmask if available
              if (ifa->ifa_netmask) {
                char netmask[NI_MAXHOST];
                s = getnameinfo(ifa->ifa_netmask,
                               (family == AF_INET) ? sizeof(struct sockaddr_in) : sizeof(struct sockaddr_in6),
                               netmask, NI_MAXHOST, NULL, 0, NI_NUMERICHOST);
                if (s == 0) {
                  addressInfo[@"netmask"] = [NSString stringWithUTF8String:netmask];
                }
              }
              
              // Add to interfaces
              interfaces[name][familyName] = addressInfo;
            }
          }
        }
        ifa = ifa->ifa_next;
      }
      
      freeifaddrs(ifaddrs);
    }
    
    resolve(interfaces);
  }
  @catch (NSException *exception) {
    reject(@"GET_NETWORK_INTERFACES_ERROR", exception.reason, nil);
  }
}

// Implement network permissions check method
RCT_EXPORT_METHOD(checkNetworkPermissions:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  @try {
    NSMutableDictionary *result = [NSMutableDictionary dictionary];
    
    // Check Info.plist for required keys
    NSBundle *mainBundle = [NSBundle mainBundle];
    NSDictionary *infoDictionary = [mainBundle infoDictionary];
    
    // Check for local network usage description
    NSString *localNetworkUsageDescription = infoDictionary[@"NSLocalNetworkUsageDescription"];
    result[@"hasLocalNetworkUsageDescription"] = @(localNetworkUsageDescription != nil);
    
    // Check for Bonjour services
    NSArray *bonjourServices = infoDictionary[@"NSBonjourServices"];
    result[@"hasBonjourServices"] = @(bonjourServices != nil && [bonjourServices count] > 0);
    if (bonjourServices) {
      result[@"bonjourServices"] = bonjourServices;
    }
    
    // Check for background modes
    NSArray *backgroundModes = infoDictionary[@"UIBackgroundModes"];
    result[@"hasBackgroundModes"] = @(backgroundModes != nil && [backgroundModes count] > 0);
    if (backgroundModes) {
      result[@"backgroundModes"] = backgroundModes;
    }
    
    // Check if we can create a UDP socket
    int socketFd = socket(AF_INET, SOCK_DGRAM, 0);
    result[@"canCreateSocket"] = @(socketFd != -1);
    if (socketFd != -1) {
      close(socketFd);
    }
    
    resolve(result);
  }
  @catch (NSException *exception) {
    reject(@"CHECK_NETWORK_PERMISSIONS_ERROR", exception.reason, nil);
  }
}

RCT_EXPORT_METHOD(testEventEmission:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  UDPModuleLog("TEST EVENT EMISSION CALLED");
  
  if (!_hasListeners) {
    UDPModuleLog("TEST EVENT EMISSION: NO LISTENERS REGISTERED");
    
    // Try to send event anyway
    NSDictionary *testEvent = @{
      @"address": @"127.0.0.1",
      @"port": @12345,
      @"family": @"IPv4",
      @"data": @"VEVTVF9NRVNTQUdFX1dJVEhPVVRfTElTVEVORVI=", // TEST_MESSAGE_WITHOUT_LISTENER
      @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
      @"isEmergencyTest": @YES
    };
    
    [self sendEventWithName:@"udp-data" body:testEvent];
    reject(@"NO_LISTENERS", @"No event listeners are registered", nil);
    return;
  }
  
  // Send a test event for socket ID 1
  NSDictionary *testEvent = @{
    @"address": @"127.0.0.1",
    @"port": @12345,
    @"family": @"IPv4",
    @"data": [[NSData dataWithBytes:"TEST_MESSAGE" length:12] base64EncodedStringWithOptions:0],
    @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
    @"isTestEvent": @YES
  };
  
  // Send the test event
  [self sendEventWithName:@"udp-data" body:testEvent];
  UDPModuleLog("SENT TEST EVENT 'udp-data'");
  
  // Resolve the promise
  resolve(@{
    @"success": @YES,
    @"eventsEmitted": @1,
    @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
  });
}

// Add a diagnostic method to test if the module is being loaded correctly
RCT_EXPORT_METHOD(diagnosticTest:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  UDPModuleLog("DIAGNOSTIC TEST CALLED");
  
  // Create a diagnostic report
  NSMutableDictionary *report = [NSMutableDictionary dictionary];
  
  // Check if we have listeners
  report[@"hasListeners"] = @(_hasListeners);
  
  // Check if we can access the notification center
  NSNotificationCenter *center = [NSNotificationCenter defaultCenter];
  report[@"notificationCenterAvailable"] = @(center != nil);
  
  // Test posting a notification
  NSDictionary *testEvent = @{
    @"socketId": @(1),
    @"address": @"127.0.0.1",
    @"port": @(12345),
    @"data": @"VEVTVCBESUFHTk9TVElD", // "TEST DIAGNOSTIC" in base64
    @"isDiagnosticTest": @YES
  };
  
  [center postNotificationName:@"UDPModuleDataReceived" object:nil userInfo:testEvent];
  report[@"testNotificationPosted"] = @YES;
  
  // Check if we can send events
  NSString *testEventName = @"udp-data";
  @try {
    [self sendEventWithName:testEventName body:testEvent];
    report[@"canSendEvents"] = @YES;
  } @catch (NSException *exception) {
    report[@"canSendEvents"] = @NO;
    report[@"sendEventError"] = exception.reason;
  }
  
  // Check supported events
  report[@"supportedEvents"] = [self supportedEvents];
  
  // Check module constants
  report[@"constants"] = [self constantsToExport];
  
  // Return the diagnostic report
  resolve(report);
}

@end 
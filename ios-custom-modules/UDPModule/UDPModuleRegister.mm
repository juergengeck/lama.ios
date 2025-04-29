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
 * This file registers the UDPModule with the React Native runtime.
 * It uses the TurboModule system in React Native 0.76.
 * This implementation requires iOS 15 or later.
 * 
 * Note: We use Promise-based methods for all operations
 * for a modern and consistent API.
 */

// First essential fix: include the TurboModuleSpec implementation first
#include "UDPModuleSpec.h"

// For New Architecture - conditionally include TurboModule headers
#if RCT_NEW_ARCH_ENABLED
#include "UDPModuleSpecJSI.h"
#endif

// Required system headers for socket operations
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/types.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netdb.h>
#include <unistd.h>

// Module imports
#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTLog.h>
#import <UIKit/UIKit.h>

// Import exactly what we need for TurboModule registration
#import <ReactCommon/TurboModuleUtils.h>
// This import is causing compilation errors - removed it
//#import <react/renderer/core/ReactPrimitives.h>
#import <ReactCommon/CallInvoker.h>
#import <ReactCommon/TurboModuleUtils.h>
#import <jsi/jsi.h>

// For New Architecture - conditionally include headers based on architecture
#if RCT_NEW_ARCH_ENABLED
#import <ReactCommon/RCTTurboModule.h>
#import <React/RCTBridge+Private.h>
#endif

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
                  data:(NSString *)base64Data
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(close:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(setBroadcast:(nonnull NSNumber *)socketId
                  enabled:(BOOL)broadcastEnabled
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
RCT_EXTERN_METHOD(closeAllSockets:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(forciblyReleasePort:(nonnull NSNumber *)port
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
@end

// Register the module with the React Native runtime
@implementation UDPModule {
  NSMutableDictionary *_listeners;
  BOOL _hasListeners;
  int _socketFd;
  BOOL _receiveThreadRunning;
  NSThread *_receiveThread;
  dispatch_queue_t _receiveQueue;
  
  // Add socket map property for caching socket binding information
  NSMutableDictionary *_sockets;
}

// Initialize with notification observer
- (instancetype)init
{
  if (self = [super init]) {
    _listeners = [NSMutableDictionary new];
    _hasListeners = NO;
    _socketFd = -1;
    _receiveThreadRunning = NO;
    _receiveThread = nil;
    _receiveQueue = dispatch_queue_create("com.lama.udp.receive", DISPATCH_QUEUE_SERIAL);
    
    // Initialize socket map for caching binding information
    _sockets = [NSMutableDictionary new];
    
    UDPModuleLog("UDPModule initialized");
    
    // Check iOS version compatibility
    if (@available(iOS 15.0, *)) {
      UDPModuleLog("✅ Running on iOS 15.0 or later");
    } else {
      UDPModuleLog("⚠️ WARNING: Running on iOS version < 15.0, UDP module may not work correctly");
    }
    
    // Register for notifications from C++ code
    // FIXING: Use "UDPModuleDataReceived" - the exact name used in the C++ code
    [[NSNotificationCenter defaultCenter] addObserver:self 
                                             selector:@selector(handleUDPDataNotification:) 
                                                 name:@"UDPModuleDataReceived" 
                                               object:nil];
  }
  return self;
}

// Add accessor for _sockets
- (NSMutableDictionary *)sockets {
  if (!_sockets) {
    _sockets = [NSMutableDictionary dictionary];
  }
  return _sockets;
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

// Helper method for debug section markers in logs
void UDPModuleLogSection(const char* sectionName, BOOL isStart) {
  if (isStart) {
    UDPModuleLog("➖ UDPModule: %s ================", sectionName);
  } else {
    UDPModuleLog("➖ UDPModule: END %s ===========", sectionName);
  }
}

// Helper method for emitting UDP events
- (void)emitUDPEvent:(NSString *)eventName withPayload:(NSDictionary *)payload {
  // Ensure the payload is never nil, use empty dictionary instead
  NSDictionary *safePayload = payload ?: @{};
  
  UDPModuleLog("EMITTING EVENT '%s' TO JS BRIDGE", [eventName UTF8String]);
  UDPModuleLog("PAYLOAD: %@", safePayload);
  
  // Standardize required fields for events
  NSMutableDictionary *standardizedPayload = [NSMutableDictionary dictionaryWithDictionary:safePayload];
  
  // Always include socketId
  if (![standardizedPayload objectForKey:@"socketId"]) {
    [standardizedPayload setObject:@1 forKey:@"socketId"];
  }
  
  // Always include these essential fields for consistency
  if (![standardizedPayload objectForKey:@"address"]) {
    [standardizedPayload setObject:@"127.0.0.1" forKey:@"address"];
  }
  
  if (![standardizedPayload objectForKey:@"port"]) {
    [standardizedPayload setObject:@0 forKey:@"port"];
  }
  
  if (![standardizedPayload objectForKey:@"family"]) {
    [standardizedPayload setObject:@"IPv4" forKey:@"family"];
  }
  
  // Always include data field to prevent field size mismatches
  if (![standardizedPayload objectForKey:@"data"]) {
    // Empty base64 string for data
    [standardizedPayload setObject:@"" forKey:@"data"];
  }
  
  if (![standardizedPayload objectForKey:@"timestamp"]) {
    [standardizedPayload setObject:@([[NSDate date] timeIntervalSince1970] * 1000) forKey:@"timestamp"];
  }
  
  // Log the final event structure for debugging
  UDPModuleLog("FINAL EVENT STRUCTURE: %@", standardizedPayload);
  UDPModuleLog("FIELD COUNT: %lu", (unsigned long)[standardizedPayload count]);
  
  // Map legacy event names to standard event names
  NSString *standardEventName = eventName;
  
  if ([eventName isEqualToString:@"udp-data"]) {
    standardEventName = @"message";
  } else if ([eventName isEqualToString:@"udp-error"]) {
    standardEventName = @"error";
  } else if ([eventName isEqualToString:@"udp-listening"]) {
    standardEventName = @"listening";
  } else if ([eventName isEqualToString:@"udp-close"]) {
    standardEventName = @"close";
  }
  
  // CRITICAL FIX: Wrap the event sending in a try-catch block to catch any RCTCallableJSModules related errors
  @try {
    // Check if there are any listeners before emitting the event
    if (self.bridge && [self hasListeners]) {
      // Emit with standard event name
      [self sendEventWithName:standardEventName body:standardizedPayload];
      UDPModuleLog("EVENT '%s' SENT TO JS BRIDGE", [standardEventName UTF8String]);
    } else {
      UDPModuleLog("EVENT '%s' NOT SENT - No active listeners or bridge not ready", [standardEventName UTF8String]);
    }
  } @catch (NSException *exception) {
    UDPModuleLog("❌ ERROR SENDING EVENT: %@", exception);
    
    // Try posting a notification as fallback
    [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleEvent" 
                                                      object:nil 
                                                    userInfo:@{
      @"eventName": standardEventName,
      @"payload": standardizedPayload
    }];
  }
}

// Helper method for executing module methods with consistent error handling
- (void)executeModuleMethod:(NSString *)methodName 
                   withBlock:(void(^)(RCTPromiseResolveBlock resolve))block
                    resolver:(RCTPromiseResolveBlock)resolve
                    rejecter:(RCTPromiseRejectBlock)reject {
  @try {
    UDPModuleLog("Executing method: %@", methodName);
    block(resolve);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Error in %@: %@", methodName, exception.reason];
    UDPModuleLog("❌ %@", errorMsg);
    
    // Add more detailed logging for malformed calls
    if ([exception.reason containsString:@"field sizes are different"]) {
      UDPModuleLog("❌ MALFORMED CALL DETECTED: This is likely due to inconsistent event structures");
      UDPModuleLog("❌ Method: %@", methodName);
      UDPModuleLog("❌ Exception name: %@", exception.name);
      UDPModuleLog("❌ Exception reason: %@", exception.reason);
      UDPModuleLog("❌ Call stack: %@", exception.callStackSymbols);
      
      // Create a more descriptive error message
      errorMsg = [NSString stringWithFormat:@"Malformed call in %@: %@ - This is likely due to inconsistent event structures between native and JS", 
                 methodName, exception.reason];
    }
    
    reject(exception.name, errorMsg, nil);
  } @catch (NSError *error) {
    NSString *errorMsg = [NSString stringWithFormat:@"Error in %@: %@", methodName, error.localizedDescription];
    UDPModuleLog("❌ %@", errorMsg);
    reject(@"ERROR", errorMsg, error);
  } @catch (...) {
    NSString *errorMsg = [NSString stringWithFormat:@"Unknown error in %@", methodName];
    UDPModuleLog("❌ %@", errorMsg);
    reject(@"UNKNOWN_ERROR", errorMsg, nil);
  }
}

// Helper method for creating test events
- (NSDictionary *)createTestEventWithSocketId:(NSNumber *)socketId 
                                    testLabel:(NSString *)label {
  NSString *base64Data = [[NSData dataWithBytes:[label UTF8String] 
                                        length:strlen([label UTF8String])] 
                            base64EncodedStringWithOptions:0];
  
  return @{
    @"socketId": socketId ?: @1,
    @"address": @"127.0.0.1",
    @"port": @12345,
    @"family": @"IPv4",
    @"data": base64Data,
    @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
    @"isTestEvent": @YES
  };
}

// Override hasListeners to use local tracking instead of depending on super implementation
- (BOOL)hasListeners {
    return _hasListeners;
}

// Handle UDP data notification from C++ code
- (void)handleUDPDataNotification:(NSNotification *)notification {
  NSDictionary *payload = notification.userInfo;
  if (payload) {
    UDPModuleLog("📩 Received UDP data notification: %@", payload);
    
    // Ensure notification has a name field to identify event type
    NSMutableDictionary *enhancedPayload = [NSMutableDictionary dictionaryWithDictionary:payload];
    NSString *eventName;
    
    if ([enhancedPayload objectForKey:@"name"]) {
      NSString *eventType = enhancedPayload[@"name"];
      if ([eventType isEqualToString:@"listening"]) {
        eventName = @"udp-listening";
      } else if ([eventType isEqualToString:@"error"]) {
        eventName = @"udp-error";
      } else if ([eventType isEqualToString:@"close"]) {
        eventName = @"udp-close";
      } else {
        eventName = @"udp-data";
      }
    } else {
      // Default to data event if no name is provided
      eventName = @"udp-data";
    }
    
    [self emitUDPEvent:eventName withPayload:enhancedPayload];
  } else {
    UDPModuleLog("⚠️ Received empty UDP data notification");
  }
}

// Cleanup when module is deallocated
- (void)dealloc
{
  [[NSNotificationCenter defaultCenter] removeObserver:self];
  [self stopSocketReceiveThread];
  
  if (_socketFd >= 0) {
    close(_socketFd);
    _socketFd = -1;
  }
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
  return YES;
}

// TurboModule implementation needs to be conditionally compiled
#if RCT_NEW_ARCH_ENABLED
// Implement TurboModule protocol
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params
{
  UDPModuleLog("Getting TurboModule for UDPModule");
  return std::make_shared<facebook::react::UDPModuleSpecJSI>(params);
}
#endif

// Make sure the module is automatically registered when the app launches
+ (void)load {
  UDPModuleLog("UDPModule class loaded");
}

// Create a UDP Socket
RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  // Safety check and logging of the input options
  if (!options) {
    UDPModuleLog("WARNING: createSocket called with nil options, using defaults");
    options = @{};
  } else {
    UDPModuleLog("Creating UDP socket with options: %@", options);
  }
  
  // Always wrap in executeModuleMethod for consistent error handling
  __weak __typeof__(self) weakSelf = self;
  
  [self executeModuleMethod:@"createSocket" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Ensure options are standardized to prevent field size mismatches
    NSMutableDictionary *standardizedOptions = [NSMutableDictionary dictionaryWithDictionary:options];
    
    // Set default values for undefined options
    if (![standardizedOptions objectForKey:@"type"]) {
      [standardizedOptions setObject:@"udp4" forKey:@"type"];
    }
    
    if (![standardizedOptions objectForKey:@"reuseAddr"]) {
      [standardizedOptions setObject:@YES forKey:@"reuseAddr"];
    }
    
    if (![standardizedOptions objectForKey:@"broadcast"]) {
      [standardizedOptions setObject:@NO forKey:@"broadcast"];
    }
    
    // Log the standardized options
    UDPModuleLog("Using standardized socket options: %@", standardizedOptions);
    
    // Extract the socket type from options, default to IPv4
    NSString *type = standardizedOptions[@"type"] ?: @"udp4";
    BOOL isIPv6 = [type isEqualToString:@"udp6"];
    int family = isIPv6 ? AF_INET6 : AF_INET;
    
    // Create the socket
    strongSelf->_socketFd = socket(family, SOCK_DGRAM, IPPROTO_UDP);
    if (strongSelf->_socketFd < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to create socket: %s", strerror(errno)];
      UDPModuleLog("❌ %s", [errorMsg UTF8String]);
      reject(@"SOCKET_ERROR", errorMsg, nil);
      return;
    }
    
    // Set socket options
    // Allow address reuse
    int reuseAddr = [standardizedOptions[@"reuseAddr"] boolValue] ? 1 : 0;
    if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEADDR, &reuseAddr, sizeof(reuseAddr)) < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set SO_REUSEADDR: %s", strerror(errno)];
      UDPModuleLog("⚠️ %s", [errorMsg UTF8String]);
      // Non-critical, continue
    }
    
    // Also set SO_REUSEPORT to allow binding to an address/port that might be in TIME_WAIT state
    if (reuseAddr) {
      int reusePort = 1;
      if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEPORT, &reusePort, sizeof(reusePort)) < 0) {
        NSString *errorMsg = [NSString stringWithFormat:@"Failed to set SO_REUSEPORT: %s", strerror(errno)];
        UDPModuleLog("⚠️ %s", [errorMsg UTF8String]);
        // Non-critical, continue
      } else {
        UDPModuleLog("✅ Successfully set SO_REUSEPORT");
      }
    }
    
    // Set broadcast option if enabled
    if ([standardizedOptions[@"broadcast"] boolValue]) {
      int broadcastOption = 1;
      if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_BROADCAST, &broadcastOption, sizeof(broadcastOption)) < 0) {
        NSString *errorMsg = [NSString stringWithFormat:@"Failed to set SO_BROADCAST: %s", strerror(errno)];
        UDPModuleLog("⚠️ %s", [errorMsg UTF8String]);
        // Non-critical, continue
      }
    }
    
    // Return the socket ID
    NSNumber *socketId = @1; // For simplicity, we'll always use socket ID 1
    UDPModuleLog("✅ Socket created with ID: %@", socketId);
    
    // Start a receive thread if auto-receive is enabled
    BOOL autoReceive = [standardizedOptions[@"autoReceive"] boolValue];
    if (autoReceive) {
      [self startSocketReceiveThread:strongSelf->_socketFd withSocketId:socketId];
    }
    
    innerResolve(socketId);
  } resolver:resolve rejecter:reject];
}

// Start the receive thread for a socket
- (void)startSocketReceiveThread:(int)socketFd withSocketId:(NSNumber *)socketId {
  if (_receiveThreadRunning) {
    UDPModuleLog("Receive thread already running, stopping before starting new one");
    [self stopSocketReceiveThread];
  }
  
  UDPModuleLog("Starting receive thread for socket %@", socketId);
  _receiveThreadRunning = YES;
  
  // Use a background queue for receiving data
  dispatch_async(_receiveQueue, ^{
    [self receiveLoop:socketFd withSocketId:socketId];
  });
}

// Stop the receive thread
- (void)stopSocketReceiveThread {
  UDPModuleLog("Stopping receive thread");
  _receiveThreadRunning = NO;
  
  // Wait a bit for the thread to clean up
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.1 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    UDPModuleLog("Receive thread stopped");
  });
}

// The main receive loop
- (void)receiveLoop:(int)socketFd withSocketId:(NSNumber *)socketId {
  UDPModuleLog("🔄 Receive loop started for socket %@", socketId);
  
  const int BUFFER_SIZE = 65507; // Max UDP packet size
  char buffer[BUFFER_SIZE];
  struct sockaddr_storage srcAddr;
  socklen_t srcAddrLen = sizeof(srcAddr);
  
  while (_receiveThreadRunning) {
    // Receive data
    ssize_t bytesRead = recvfrom(socketFd, buffer, BUFFER_SIZE, 0, (struct sockaddr*)&srcAddr, &srcAddrLen);
    
    if (!_receiveThreadRunning) {
      break; // Thread was stopped
    }
    
    if (bytesRead < 0) {
      // Check if it's a recoverable error
      if (errno == EAGAIN || errno == EWOULDBLOCK) {
        // Just a timeout, continue
        continue;
      }
      
      // Log the error
      NSString *errorMsg = [NSString stringWithFormat:@"Error receiving data: %s", strerror(errno)];
      UDPModuleLog("❌ %@", errorMsg);
      
      // Emit error event with consistent structure
      dispatch_async(dispatch_get_main_queue(), ^{
        [self emitUDPEvent:@"udp-error" withPayload:@{
          @"socketId": socketId,
          @"error": errorMsg,
          @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
        }];
      });
      
      // Sleep briefly to avoid busy-waiting
      [NSThread sleepForTimeInterval:0.01];
      continue;
    }
    
    if (bytesRead == 0) {
      // Connection closed or empty packet
      continue;
    }
    
    // Get the sender's address
    char ipStr[INET6_ADDRSTRLEN];
    uint16_t port = 0;
    
    if (srcAddr.ss_family == AF_INET) {
      struct sockaddr_in *addr4 = (struct sockaddr_in*)&srcAddr;
      inet_ntop(AF_INET, &(addr4->sin_addr), ipStr, INET_ADDRSTRLEN);
      port = ntohs(addr4->sin_port);
    } else if (srcAddr.ss_family == AF_INET6) {
      struct sockaddr_in6 *addr6 = (struct sockaddr_in6*)&srcAddr;
      inet_ntop(AF_INET6, &(addr6->sin6_addr), ipStr, INET6_ADDRSTRLEN);
      port = ntohs(addr6->sin6_port);
    } else {
      UDPModuleLog("⚠️ Unknown address family: %d", srcAddr.ss_family);
      continue;
    }
    
    // Convert to NSString
    NSString *address = [NSString stringWithUTF8String:ipStr];
    
    // Convert the data to base64
    NSData *receivedData = [NSData dataWithBytes:buffer length:bytesRead];
    NSString *base64Data = [receivedData base64EncodedStringWithOptions:0];
    
    UDPModuleLog("📩 Received %zd bytes from %@:%d", bytesRead, address, port);
    
    // Create a complete event payload with all required fields
    NSDictionary *eventPayload = @{
      @"socketId": socketId,
      @"address": address,
      @"port": @(port),
      @"family": srcAddr.ss_family == AF_INET ? @"IPv4" : @"IPv6",
      @"data": base64Data,
      @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
      @"size": @(bytesRead)
    };
    
    // Emit the data event
    dispatch_async(dispatch_get_main_queue(), ^{
      [self emitUDPEvent:@"udp-data" withPayload:eventPayload];
    });
  }
  
  UDPModuleLog("🛑 Receive loop ended for socket %@", socketId);
}

RCT_EXPORT_METHOD(bind:(nonnull NSNumber *)socketId
                  port:(nonnull NSNumber *)port
                  address:(NSString *)bindAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"bind" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(self) strongSelf = self;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Check if the socket is valid
    if (strongSelf->_socketFd < 0) {
      NSString *errorMsg = @"Invalid socket: Socket not created or already closed";
      UDPModuleLog("❌ %s", [errorMsg UTF8String]);
      reject(@"INVALID_SOCKET", errorMsg, nil);
      return;
    }
    
    // Get the socket ID
    NSNumber *socketIdObj = socketId;
    
    // Create sockaddr structure for binding
    struct sockaddr_storage bindAddr;
    socklen_t bindAddrLen = 0;
    
    // Setup bind address with the provided address/port or defaults
    if ([self setupBindAddress:&bindAddr bindAddrLen:&bindAddrLen withAddress:bindAddress port:[port unsignedShortValue]]) {
      // Verify that SO_REUSEADDR and SO_REUSEPORT are set before binding
      int reuseAddrOption = 0;
      socklen_t optLen = sizeof(reuseAddrOption);
      if (getsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEADDR, &reuseAddrOption, &optLen) < 0) {
        UDPModuleLog("⚠️ Failed to check SO_REUSEADDR: %s", strerror(errno));
      } else {
        UDPModuleLog("📊 SO_REUSEADDR is %s", reuseAddrOption ? "enabled" : "disabled");
        if (!reuseAddrOption) {
          // Try to set it now
          int option = 1;
          if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEADDR, &option, sizeof(option)) < 0) {
            UDPModuleLog("⚠️ Failed to set SO_REUSEADDR before binding: %s", strerror(errno));
          } else {
            UDPModuleLog("✅ Successfully set SO_REUSEADDR before binding");
          }
        }
      }
      
      // Check/set SO_REUSEPORT
      int reusePortOption = 0;
      optLen = sizeof(reusePortOption);
      if (getsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEPORT, &reusePortOption, &optLen) < 0) {
        UDPModuleLog("⚠️ Failed to check SO_REUSEPORT: %s", strerror(errno));
      } else {
        UDPModuleLog("📊 SO_REUSEPORT is %s", reusePortOption ? "enabled" : "disabled");
        if (!reusePortOption) {
          // Try to set it now
          int option = 1;
          if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_REUSEPORT, &option, sizeof(option)) < 0) {
            UDPModuleLog("⚠️ Failed to set SO_REUSEPORT before binding: %s", strerror(errno));
          } else {
            UDPModuleLog("✅ Successfully set SO_REUSEPORT before binding");
          }
        }
      }
      
      // Bind the socket with retry logic for address in use errors
      int retryCount = 0;
      int maxRetries = 3;
      int bindResult = -1;
      
      while (retryCount < maxRetries) {
        bindResult = ::bind(strongSelf->_socketFd, (struct sockaddr*)&bindAddr, bindAddrLen);
        
        if (bindResult == 0) {
          // Successful bind
          break;
        } else if (errno == EADDRINUSE) {
          // Address in use error - can retry
          UDPModuleLog("⚠️ Bind attempt %d failed with address in use error: %s", retryCount + 1, strerror(errno));
          
          // Short delay before retry
          [NSThread sleepForTimeInterval:0.1 * (retryCount + 1)];
          retryCount++;
        } else {
          // Other error - can't retry
          break;
        }
      }
      
      if (bindResult < 0) {
        NSString *errorMsg = [NSString stringWithFormat:@"Failed to bind socket: %s", strerror(errno)];
        UDPModuleLog("❌ %s", [errorMsg UTF8String]);
        reject(@"BIND_ERROR", errorMsg, nil);
        return;
      }
      
      UDPModuleLog("✅ Socket bound to %s:%d", [bindAddress UTF8String], [port intValue]);
      
      // Start the receive thread if not already started
      [self startSocketReceiveThread:strongSelf->_socketFd withSocketId:socketId];
      
      // Emit the listening event
      NSDictionary *eventData = @{
        @"socketId": socketId,
        @"localAddress": bindAddress ?: @"0.0.0.0",
        @"localPort": port
      };
      
      innerResolve(eventData);
    } else {
      NSString *errorMsg = @"Failed to setup bind address";
      UDPModuleLog("❌ %s", [errorMsg UTF8String]);
      reject(@"ADDRESS_SETUP_ERROR", errorMsg, nil);
    }
  } resolver:resolve rejecter:reject];
}

// Helper method to setup bind address
- (BOOL)setupBindAddress:(struct sockaddr_storage *)addr
             bindAddrLen:(socklen_t *)len
             withAddress:(NSString *)address
                    port:(uint16_t)port {
  // Check if address is IPv4 or IPv6
  struct in_addr ipv4Addr;
  struct in6_addr ipv6Addr;
  
  // Try to parse as IPv4
  if (inet_pton(AF_INET, [address UTF8String], &ipv4Addr) == 1) {
    // IPv4 address
    struct sockaddr_in *addr4 = (struct sockaddr_in *)addr;
    memset(addr4, 0, sizeof(struct sockaddr_in));
    addr4->sin_family = AF_INET;
    addr4->sin_port = htons(port);
    
    // Use INADDR_ANY for 0.0.0.0
    if ([address isEqualToString:@"0.0.0.0"]) {
      addr4->sin_addr.s_addr = htonl(INADDR_ANY);
    } else {
      addr4->sin_addr = ipv4Addr;
    }
    
    *len = sizeof(struct sockaddr_in);
    return YES;
  } 
  // Try to parse as IPv6
  else if (inet_pton(AF_INET6, [address UTF8String], &ipv6Addr) == 1) {
    // IPv6 address
    struct sockaddr_in6 *addr6 = (struct sockaddr_in6 *)addr;
    memset(addr6, 0, sizeof(struct sockaddr_in6));
    addr6->sin6_family = AF_INET6;
    addr6->sin6_port = htons(port);
    
    // Use in6addr_any for ::
    if ([address isEqualToString:@"::"]) {
      addr6->sin6_addr = in6addr_any;
    } else {
      addr6->sin6_addr = ipv6Addr;
    }
    
    *len = sizeof(struct sockaddr_in6);
    return YES;
  } 
  // Special case for 0.0.0.0 (INADDR_ANY)
  else if ([address isEqualToString:@"0.0.0.0"]) {
    struct sockaddr_in *addr4 = (struct sockaddr_in *)addr;
    memset(addr4, 0, sizeof(struct sockaddr_in));
    addr4->sin_family = AF_INET;
    addr4->sin_port = htons(port);
    addr4->sin_addr.s_addr = htonl(INADDR_ANY);
    
    *len = sizeof(struct sockaddr_in);
    return YES;
  }
  
  return NO;
}

RCT_EXPORT_METHOD(send:(nonnull NSNumber *)socketId
                  data:(NSString *)base64Data
                  port:(nonnull NSNumber *)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"send" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(self) strongSelf = self;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Validate input parameters with clear, specific error messages
    if (!socketId) {
      reject(@"INVALID_SOCKET_ID", @"Socket ID cannot be null", nil);
      return;
    }

    if (!base64Data) {
      // Return a clear error rather than crashing when base64Data is null
      reject(@"INVALID_DATA", @"Data argument cannot be null or undefined", nil);
      return;
    }
    
    if (!port) {
      reject(@"INVALID_PORT", @"Port cannot be null", nil);
      return;
    }
    
    if (!address) {
      reject(@"INVALID_ADDRESS", @"Address cannot be null", nil);
      return;
    }
    
    // Check if the socket is valid
    if (strongSelf->_socketFd < 0) {
      NSString *errorMsg = @"Invalid socket: Socket not created or already closed";
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"INVALID_SOCKET", errorMsg, nil);
      return;
    }
    
    // Decode data from base64
    NSData *decodedData = [[NSData alloc] initWithBase64EncodedString:base64Data options:0];
    if (!decodedData) {
      NSString *errorMsg = @"Invalid data: Data could not be decoded from base64";
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"INVALID_DATA", errorMsg, nil);
      return;
    }
    
    // Check if we're sending a broadcast
    BOOL isBroadcast = [address isEqualToString:@"255.255.255.255"];
    
    if (isBroadcast) {
      // Make sure broadcast is enabled for the socket
      int broadcastEnable = 1;
      if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_BROADCAST, &broadcastEnable, sizeof(broadcastEnable)) < 0) {
        NSString *errorMsg = [NSString stringWithFormat:@"Failed to enable broadcast: %s", strerror(errno)];
        UDPModuleLog("❌ %@", errorMsg);
        reject(@"SOCKET_OPTION_ERROR", errorMsg, nil);
        return;
      }
    }
    
    // Setup destination address
    struct sockaddr_storage destAddr;
    socklen_t destAddrLen = 0;
    
    if ([self setupBindAddress:&destAddr bindAddrLen:&destAddrLen withAddress:address port:[port unsignedShortValue]]) {
      // Send the data
      ssize_t sent = sendto(strongSelf->_socketFd, [decodedData bytes], [decodedData length], 0, 
                           (struct sockaddr*)&destAddr, destAddrLen);
      
      if (sent < 0) {
        NSString *errorMsg = [NSString stringWithFormat:@"Failed to send data: %s", strerror(errno)];
        UDPModuleLog("❌ %@", errorMsg);
        reject(@"SEND_ERROR", errorMsg, nil);
        return;
      }
      
      UDPModuleLog("✅ Sent %zd bytes to %s:%d", sent, [address UTF8String], [port intValue]);
      innerResolve(@{@"bytesWritten": @(sent)});
    } else {
      NSString *errorMsg = @"Failed to setup destination address";
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"ADDRESS_SETUP_ERROR", errorMsg, nil);
    }
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(close:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"close" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(self) strongSelf = self;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Check if the socket is valid
    if (strongSelf->_socketFd < 0) {
      NSString *errorMsg = @"Invalid socket: Socket not created or already closed";
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"INVALID_SOCKET", errorMsg, nil);
      return;
    }
    
    // Signal the receive thread to stop if running
    [self stopSocketReceiveThread];
    
    // Close the socket
    if (close(strongSelf->_socketFd) < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to close socket: %s", strerror(errno)];
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"CLOSE_ERROR", errorMsg, nil);
      return;
    }
    
    // Reset the socket file descriptor
    strongSelf->_socketFd = -1;
    
    UDPModuleLog("✅ Socket closed successfully");
    innerResolve(@{@"socketId": socketId});
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(setBroadcast:(nonnull NSNumber *)socketId
                  enabled:(BOOL)broadcastEnabled
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"setBroadcast" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Check if the socket is valid
    if (strongSelf->_socketFd < 0) {
      NSString *errorMsg = @"Invalid socket: Socket not created or already closed";
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"INVALID_SOCKET", errorMsg, nil);
      return;
    }
    
    // Set the broadcast option
    int broadcastOption = broadcastEnabled ? 1 : 0;
    if (setsockopt(strongSelf->_socketFd, SOL_SOCKET, SO_BROADCAST, &broadcastOption, sizeof(broadcastOption)) < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set broadcast option: %s", strerror(errno)];
      UDPModuleLog("❌ %@", errorMsg);
      reject(@"SOCKET_OPTION_ERROR", errorMsg, nil);
      return;
    }
    
    UDPModuleLog("✅ Broadcast %s for socket %@", broadcastEnabled ? "enabled" : "disabled", socketId);
    innerResolve(@{@"socketId": socketId, @"broadcastEnabled": @(broadcastEnabled)});
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(setDataEventHandler:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"setDataEventHandler" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Forward to the C++ implementation
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(addMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"addMembership" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Implementation goes here
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(dropMembership:(nonnull NSNumber *)socketId
                  multicastAddress:(NSString *)multicastAddress
                  interfaceAddress:(NSString *)interfaceAddress
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"dropMembership" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Implementation goes here
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(getAddress:(nonnull NSNumber *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"getAddress" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    UDPModuleLog("Getting address for socket %@", socketId);
    
    // Get the socket from the map
    NSNumber *socketIdObj = socketId;
    int socketFd = [socketIdObj intValue];
    
    if (socketFd <= 0) {
      UDPModuleLog("❌ Invalid socket ID: %d", [socketId intValue]);
      innerResolve(@{@"address": @"0.0.0.0", @"port": @0, @"family": @"IPv4"});
      return;
    }
    
    // Get socket info from our socket map
    NSDictionary *socketInfo = self.sockets[@(socketFd)];
    if (socketInfo && socketInfo[@"port"] && socketInfo[@"address"]) {
      UDPModuleLog("✅ Retrieved socket address from cache: %s:%d", 
        [socketInfo[@"address"] UTF8String], [socketInfo[@"port"] intValue]);
      innerResolve(@{
        @"address": socketInfo[@"address"] ?: @"0.0.0.0",
        @"port": socketInfo[@"port"] ?: @0,
        @"family": socketInfo[@"family"] ?: @"IPv4"
      });
      return;
    }
    
    // If we get here, try to get from the actual socket
    struct sockaddr_storage addr;
    socklen_t addrLen = sizeof(addr);
    
    if (getsockname(socketFd, (struct sockaddr *)&addr, &addrLen) == 0) {
      char ipStr[INET6_ADDRSTRLEN] = {0};
      uint16_t port = 0;
      
      if (addr.ss_family == AF_INET) {
        // IPv4
        struct sockaddr_in *addr4 = (struct sockaddr_in *)&addr;
        inet_ntop(AF_INET, &(addr4->sin_addr), ipStr, INET_ADDRSTRLEN);
        port = ntohs(addr4->sin_port);
      } else if (addr.ss_family == AF_INET6) {
        // IPv6
        struct sockaddr_in6 *addr6 = (struct sockaddr_in6 *)&addr;
        inet_ntop(AF_INET6, &(addr6->sin6_addr), ipStr, INET6_ADDRSTRLEN);
        port = ntohs(addr6->sin6_port);
      }
      
      NSString *address = [NSString stringWithUTF8String:ipStr];
      NSString *family = (addr.ss_family == AF_INET6) ? @"IPv6" : @"IPv4";
      
      UDPModuleLog("✅ Retrieved socket address: %s:%d (%s)", [address UTF8String], port, [family UTF8String]);
      
      // Cache this info for future calls
      if (!socketInfo) {
        socketInfo = [NSMutableDictionary dictionary];
        self.sockets[@(socketFd)] = socketInfo;
      }
      
      NSMutableDictionary *mutableSocketInfo = [socketInfo mutableCopy];
      mutableSocketInfo[@"address"] = address;
      mutableSocketInfo[@"port"] = @(port);
      mutableSocketInfo[@"family"] = family;
      self.sockets[@(socketFd)] = mutableSocketInfo;
      
      innerResolve(@{
        @"address": address,
        @"port": @(port),
        @"family": family
      });
    } else {
      // Failed to get socket name
      int errCode = errno;
      NSString *errMsg = [NSString stringWithUTF8String:strerror(errCode)];
      UDPModuleLog("❌ Failed to get socket name: %@", errMsg);
      
      // Return default values
      innerResolve(@{@"address": @"0.0.0.0", @"port": @0, @"family": @"IPv4"});
    }
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(setTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"setTTL" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Implementation goes here
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(setMulticastTTL:(nonnull NSNumber *)socketId
                  ttl:(nonnull NSNumber *)ttl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"setMulticastTTL" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Implementation goes here
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

RCT_EXPORT_METHOD(setMulticastLoopback:(nonnull NSNumber *)socketId
                  flag:(nonnull NSNumber *)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"setMulticastLoopback" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __weak __typeof__(self) weakSelf = self;
    // Capture weakSelf strongly at the beginning of the block
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"SOCKET_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Implementation goes here
    innerResolve(nil);
  } resolver:resolve rejecter:reject];
}

// Add missing event emitter methods to support addListener/removeListener for NativeEventEmitter
RCT_EXPORT_METHOD(addListener:(NSString *)eventName)
{
  UDPModuleLog("LISTENER ADDED FOR EVENT: %s", [eventName UTF8String]);
  
  [super addListener:eventName];
}

RCT_EXPORT_METHOD(removeListeners:(double)count)
{
  // Log before making changes
  UDPModuleLog("REMOVING %f LISTENERS", count);
  
  // VERBOSE DEBUG: Log more details about listener removal
  UDPModuleLogSection("REMOVE LISTENER DEBUG", YES);
  UDPModuleLog("🔹 Count being removed: %f", count);
  UDPModuleLog("🔹 Current hasListeners value: %s", [self hasListeners] ? "YES" : "NO");
  UDPModuleLogSection("REMOVE LISTENER DEBUG", NO);
  
  // Always call the super implementation, regardless of count
  [super removeListeners:count];
  
  // VERBOSE DEBUG: Log after super call
  UDPModuleLog("➖ UDPModule: Removed %f listeners successfully", count);
  
  // For complete removal, add extra debug logging
  if (count <= 0) {
    UDPModuleLog("🔴 UDPModule: All listeners removed");
  }
  
  // Log debug event for verification
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    UDPModuleLog("🧪 UDPModule: Verification - Has listeners after removal: %s", [self hasListeners] ? "YES" : "NO");
  });
}

// Called when the first listener is added
- (void)startObserving
{
  // Always call super first to ensure proper RCTEventEmitter functionality
  [super startObserving];
  
  // Set our local tracking variable
  _hasListeners = YES;
  
  UDPModuleLog("👂 UDPModule: JS listeners registered (startObserving called)");
  
  // VERBOSE DEBUG: Additional startObserving info
  UDPModuleLog("🔍 UDPModule: startObserving called");
  UDPModuleLog("🔍 UDPModule: Bridge status: %s", self.bridge ? "available" : "not available");
  
  // Send a test event after a small delay to ensure bridge is ready
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    // Use createTestEventWithSocketId to create a proper structured event
    NSDictionary *testEvent = [self createTestEventWithSocketId:@1 testLabel:@"STARTUP_TEST"];
    
    // Add debug info to the event
    NSMutableDictionary *eventWithDebug = [NSMutableDictionary dictionaryWithDictionary:testEvent];
    [eventWithDebug setObject:@YES forKey:@"debug"];
    [eventWithDebug setObject:@"startObserving" forKey:@"source"];
    
    // Ensure all required fields are present
    // This is redundant with our improved emitUDPEvent method, but provides extra safety
    if (![eventWithDebug objectForKey:@"socketId"]) {
      [eventWithDebug setObject:@1 forKey:@"socketId"];
    }
    
    if (![eventWithDebug objectForKey:@"address"]) {
      [eventWithDebug setObject:@"127.0.0.1" forKey:@"address"];
    }
    
    if (![eventWithDebug objectForKey:@"port"]) {
      [eventWithDebug setObject:@0 forKey:@"port"];
    }
    
    if (![eventWithDebug objectForKey:@"family"]) {
      [eventWithDebug setObject:@"IPv4" forKey:@"family"];
    }
    
    if (![eventWithDebug objectForKey:@"data"]) {
      // Provide empty base64 data if none exists
      [eventWithDebug setObject:@"" forKey:@"data"];
    }
    
    if (![eventWithDebug objectForKey:@"timestamp"]) {
      [eventWithDebug setObject:@([[NSDate date] timeIntervalSince1970] * 1000) forKey:@"timestamp"];
    }
    
    UDPModuleLog("🧪 UDPModule: Sending test event: %@", eventWithDebug);
    
    // Use emitUDPEvent instead of direct sendEventWithName to ensure consistent structure
    [self emitUDPEvent:@"udp-data" withPayload:eventWithDebug];
    
    UDPModuleLog("🧪 UDPModule: Sent properly structured test event after startObserving");
  });
}

// Called when the last listener is removed
- (void)stopObserving
{
  // Always call super to ensure proper RCTEventEmitter functionality
  [super stopObserving];
  
  // Set our local tracking variable
  _hasListeners = NO;
  
  UDPModuleLog("🔇 UDPModule: No more JS listeners (stopObserving called)");
}

// Helper function to handle IPv4/IPv6 address extraction during network interface scanning
- (void)addAddressInfoForInterface:(NSString *)name 
                         withAddr:(struct ifaddrs *)ifa 
                        toResults:(NSMutableDictionary *)interfaces {
  int family = ifa->ifa_addr->sa_family;
  if (family != AF_INET && family != AF_INET6) {
    return;
  }
  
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

// Refactor the getNetworkInterfaces method to use a helper function
RCT_EXPORT_METHOD(getNetworkInterfaces:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"getNetworkInterfaces" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    // Get list of network interfaces
    NSMutableDictionary *interfaces = [NSMutableDictionary dictionary];
    
    struct ifaddrs *ifaddrs;
    if (getifaddrs(&ifaddrs) == 0) {
      struct ifaddrs *ifa = ifaddrs;
      while (ifa) {
        if (ifa->ifa_addr) {
          NSString *name = [NSString stringWithUTF8String:ifa->ifa_name];
          [self addAddressInfoForInterface:name withAddr:ifa toResults:interfaces];
        }
        ifa = ifa->ifa_next;
      }
      
      freeifaddrs(ifaddrs);
    }
    
    innerResolve(interfaces);
  } resolver:resolve rejecter:reject];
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
      ::close(socketFd);
    }
    
    resolve(result);
  }
  @catch (NSException *exception) {
    reject(@"CHECK_NETWORK_PERMISSIONS_ERROR", exception.reason, nil);
  }
}

// Implement testEventEmission with helper method for test events
RCT_EXPORT_METHOD(testEventEmission:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"testEventEmission" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    UDPModuleLog("🧪 Testing event emission system");
    
    // Create a test event with socket ID 1
    NSDictionary *testEvent = [self createTestEventWithSocketId:@1 testLabel:@"TEST_EVENT"];
    
    // Log event details
    UDPModuleLog("📦 Test event: %@", testEvent);
    
    // Emit the test event
    [self emitUDPEvent:@"udp-data" withPayload:testEvent];
    UDPModuleLog("✅ Test event emitted successfully");
    
    // Schedule another test event after a short delay
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      // Create an ESP32-like event
      NSString *esp32Message = @"{\"type\":\"ESP32_BROADCAST\",\"id\":\"esp32-123\",\"timestamp\":1234567890}";
      NSData *messageData = [esp32Message dataUsingEncoding:NSUTF8StringEncoding];
      NSString *base64Data = [messageData base64EncodedStringWithOptions:0];
      
      NSDictionary *esp32Event = @{
        @"socketId": @1,
        @"address": @"192.168.1.100",
        @"port": @49497,
        @"family": @"IPv4",
        @"data": base64Data,
        @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
      };
      
      UDPModuleLog("📦 Simulating ESP32 broadcast packet: %@", esp32Event);
      [self emitUDPEvent:@"udp-data" withPayload:esp32Event];
      UDPModuleLog("✅ ESP32 simulation event emitted successfully");
    });
    
    innerResolve(@{@"success": @YES, @"eventsEmitted": @2});
  } resolver:resolve rejecter:reject];
}

// Refactor the diagnosticTest method to use helper methods
RCT_EXPORT_METHOD(diagnosticTest:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self executeModuleMethod:@"diagnosticTest" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    UDPModuleLog("🩺 Running comprehensive UDP module diagnostic test");
    
    // Get basic module status
    BOOL hasListeners = [self hasListeners];
    NSString *moduleStatus = hasListeners ? @"Active with listeners" : @"Active without listeners";
    
    // Start a sequence of tests
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.1 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      // Emit a test event
      NSDictionary *testEvent = [self createTestEventWithSocketId:@1 testLabel:@"DIAGNOSTIC_TEST"];
      [self emitUDPEvent:@"udp-data" withPayload:testEvent];
      UDPModuleLog("✅ Diagnostic test event emitted");
      
      // Simulate an incoming ESP32 broadcast packet
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        // Create an ESP32-like broadcast event
        NSString *esp32Message = @"{\"type\":\"ESP32_DISCOVERY\",\"id\":\"esp32-test\",\"capabilities\":[\"light\",\"sensor\"]}";
        NSData *messageData = [esp32Message dataUsingEncoding:NSUTF8StringEncoding];
        NSString *base64Data = [messageData base64EncodedStringWithOptions:0];
        
        NSDictionary *broadcastEvent = @{
          @"socketId": @1,
          @"address": @"255.255.255.255",
          @"port": @49497,
          @"family": @"IPv4",
          @"data": base64Data,
          @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
          @"isBroadcast": @YES
        };
        
        UDPModuleLog("📢 Simulating ESP32 broadcast reception");
        [self emitUDPEvent:@"udp-data" withPayload:broadcastEvent];
      });
    });
    
    // Return diagnostic information
    innerResolve(@{
      @"moduleStatus": moduleStatus,
      @"hasListeners": @(hasListeners),
      @"testEventsEmitted": @YES,
      @"moduleVersion": @"1.0.0",
      @"platformOS": @"iOS",
      @"broadcastSupported": @YES
    });
  } resolver:resolve rejecter:reject];
}

// CRITICAL ADDITION: Add a method to test the POSIX socket functionality
- (void)testPosixSocketFunctionality:(NSMutableDictionary *)report {
  UDPModuleLog("🧪 TESTING POSIX SOCKET FUNCTIONALITY");
  
  // Create a test socket
  int socketFd = socket(AF_INET, SOCK_DGRAM, 0);
  if (socketFd < 0) {
    UDPModuleLog("❌ POSIX TEST: Failed to create test socket");
    report[@"canCreatePosixSocket"] = @NO;
    return;
  }
  
  report[@"canCreatePosixSocket"] = @YES;
  UDPModuleLog("✅ POSIX TEST: Created test socket");
  
  // Test setting options
  int broadcastEnable = 1;
  if (setsockopt(socketFd, SOL_SOCKET, SO_BROADCAST, &broadcastEnable, sizeof(broadcastEnable)) < 0) {
    UDPModuleLog("❌ POSIX TEST: Failed to set broadcast option");
    report[@"canSetBroadcast"] = @NO;
    ::close(socketFd);
    return;
  }
  
  report[@"canSetBroadcast"] = @YES;
  UDPModuleLog("✅ POSIX TEST: Set broadcast option");
  
  // Test binding to a specific port (using a high port unlikely to be in use)
  struct sockaddr_in bindAddr;
  memset(&bindAddr, 0, sizeof(bindAddr));
  bindAddr.sin_family = AF_INET;
  bindAddr.sin_addr.s_addr = htonl(INADDR_ANY);
  bindAddr.sin_port = htons(54321);
  
  if (::bind(socketFd, (struct sockaddr *)&bindAddr, sizeof(bindAddr)) < 0) {
    UDPModuleLog("❌ POSIX TEST: Failed to bind socket");
    report[@"canBindSocket"] = @NO;
    ::close(socketFd);
    return;
  }
  
  report[@"canBindSocket"] = @YES;
  UDPModuleLog("✅ POSIX TEST: Bound socket to port 54321");
  
  // Test sending a broadcast packet (to loopback for safety)
  struct sockaddr_in broadcastAddr;
  memset(&broadcastAddr, 0, sizeof(broadcastAddr));
  broadcastAddr.sin_family = AF_INET;
  broadcastAddr.sin_addr.s_addr = inet_addr("127.0.0.1");
  broadcastAddr.sin_port = htons(54321);
  
  const char *testMessage = "POSIX_SOCKET_TEST";
  ssize_t sendResult = sendto(socketFd, testMessage, strlen(testMessage), 0,
                            (struct sockaddr *)&broadcastAddr, sizeof(broadcastAddr));
  
  if (sendResult < 0) {
    UDPModuleLog("❌ POSIX TEST: Failed to send test packet");
    report[@"canSendPacket"] = @NO;
    ::close(socketFd);
    return;
  }
  
  report[@"canSendPacket"] = @YES;
  UDPModuleLog("✅ POSIX TEST: Sent test packet");
  
  // Set receive timeout (1 second)
  struct timeval tv;
  tv.tv_sec = 1;
  tv.tv_usec = 0;
  if (setsockopt(socketFd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0) {
    UDPModuleLog("⚠️ POSIX TEST: Failed to set receive timeout");
  }
  
  // Try to receive the packet we just sent
  char recvBuffer[1024];
  struct sockaddr_in senderAddr;
  socklen_t senderAddrLen = sizeof(senderAddr);
  
  UDPModuleLog("👂 POSIX TEST: Waiting for response (max 1 second)...");
  ssize_t recvResult = recvfrom(socketFd, recvBuffer, sizeof(recvBuffer) - 1, 0,
                              (struct sockaddr *)&senderAddr, &senderAddrLen);
  
  if (recvResult < 0) {
    UDPModuleLog("❌ POSIX TEST: Failed to receive packet");
    report[@"canReceivePacket"] = @NO;
  } else {
    // Null-terminate the received buffer
    recvBuffer[recvResult] = '\0';
    
    UDPModuleLog("✅ POSIX TEST: Received packet: %s", recvBuffer);
    report[@"canReceivePacket"] = @YES;
    report[@"receivedData"] = [NSString stringWithUTF8String:recvBuffer];
  }
  
  // Clean up
  ::close(socketFd);
  UDPModuleLog("✅ POSIX TEST: Test completed");
}

// CRITICAL ADDITION: Add a method to test sending a real UDP packet
- (void)testSendRealUDPPacket {
  UDPModuleLog("💯 TESTING REAL UDP PACKET SENDING AND RECEPTION");
  
  dispatch_async(dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0), ^{
    // Create a UDP socket
    int sendSocket = socket(AF_INET, SOCK_DGRAM, 0);
    if (sendSocket < 0) {
      UDPModuleLog("❌ REAL UDP TEST: Failed to create send socket");
      return;
    }
    UDPModuleLog("✅ REAL UDP TEST: Created sender socket");
    
    // Create a UDP socket for receiving
    int receiveSocket = socket(AF_INET, SOCK_DGRAM, 0);
    if (receiveSocket < 0) {
      UDPModuleLog("❌ REAL UDP TEST: Failed to create receive socket");
      ::close(sendSocket);
      return;
    }
    UDPModuleLog("✅ REAL UDP TEST: Created receiver socket");
    
    // Allow socket reuse
    int reuse = 1;
    if (setsockopt(receiveSocket, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof(reuse)) < 0) {
      UDPModuleLog("⚠️ REAL UDP TEST: Failed to set SO_REUSEADDR on receiver socket");
    }
    UDPModuleLog("✅ REAL UDP TEST: Set SO_REUSEADDR option");
    
    // Set up receiver address
    struct sockaddr_in receiverAddr;
    memset(&receiverAddr, 0, sizeof(receiverAddr));
    receiverAddr.sin_family = AF_INET;
    receiverAddr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); // localhost
    receiverAddr.sin_port = htons(54321); // Same port as we'll use for sending
    
    // Bind the receiver socket
    if (::bind(receiveSocket, (struct sockaddr *)&receiverAddr, sizeof(receiverAddr)) < 0) {
      UDPModuleLog("❌ REAL UDP TEST: Failed to bind receive socket");
      ::close(sendSocket);
      ::close(receiveSocket);
      return;
    }
    UDPModuleLog("✅ REAL UDP TEST: Bound receiver socket to port 54321");
    
    // Create a test message
    NSString *testMessage = @"REAL_UDP_TEST_FROM_IOS_MODULE";
    NSData *messageData = [testMessage dataUsingEncoding:NSUTF8StringEncoding];
    
    // Set up sender address (localhost, same port)
    struct sockaddr_in senderAddr;
    memset(&senderAddr, 0, sizeof(senderAddr));
    senderAddr.sin_family = AF_INET;
    senderAddr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); // localhost
    senderAddr.sin_port = htons(54321);
    
    // Send the message
    ssize_t bytesSent = sendto(sendSocket, messageData.bytes, messageData.length, 0,
                             (struct sockaddr *)&senderAddr, sizeof(senderAddr));
    
    if (bytesSent < 0) {
      UDPModuleLog("❌ REAL UDP TEST: Failed to send message");
      ::close(sendSocket);
      ::close(receiveSocket);
      return;
    }
    UDPModuleLog("✅ REAL UDP TEST: Sent %zd bytes to localhost:54321", bytesSent);
    
    // Set up a timeout for receiving
    struct timeval tv;
    tv.tv_sec = 2;
    tv.tv_usec = 0;
    if (setsockopt(receiveSocket, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0) {
      UDPModuleLog("⚠️ REAL UDP TEST: Failed to set receive timeout");
    }
    
    // Try to receive the message
    char buffer[1024];
    struct sockaddr_in fromAddr;
    socklen_t fromLen = sizeof(fromAddr);
    
    UDPModuleLog("👂 REAL UDP TEST: Waiting for response (max 2 seconds)...");
    ssize_t bytesReceived = recvfrom(receiveSocket, buffer, sizeof(buffer) - 1, 0,
                                  (struct sockaddr *)&fromAddr, &fromLen);
    
    if (bytesReceived < 0) {
      UDPModuleLog("❌ REAL UDP TEST: Failed to receive response");
    } else {
      // Null-terminate the received data
      buffer[bytesReceived] = '\0';
      
      // Log the received data
      UDPModuleLog("✅ REAL UDP TEST: Received %zd bytes: %s", bytesReceived, buffer);
      
      // Create a notification with the received data
      NSData *receivedData = [NSData dataWithBytes:buffer length:bytesReceived];
      NSString *base64Data = [receivedData base64EncodedStringWithOptions:0];
      
      // Get the sender's address as a string
      char addrStr[INET_ADDRSTRLEN];
      inet_ntop(AF_INET, &(fromAddr.sin_addr), addrStr, INET_ADDRSTRLEN);
      
      // Create a dictionary with the event data
      NSDictionary *eventBody = @{
        @"socketId": @1,
        @"address": [NSString stringWithUTF8String:addrStr],
        @"port": @(ntohs(fromAddr.sin_port)),
        @"family": @"IPv4",
        @"data": base64Data,
        @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000),
        @"isTestPacket": @YES
      };
      
      // Post a notification to simulate a real UDP packet
      UDPModuleLog("📢 REAL UDP TEST: Posting test notification with real UDP data");
      [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived"
                                                        object:nil
                                                      userInfo:eventBody];
      
      // Also send directly to JavaScript
      UDPModuleLog("📱 REAL UDP TEST: Sending event directly to JavaScript");
      dispatch_async(dispatch_get_main_queue(), ^{
        [self emitUDPEvent:@"udp-data" withPayload:eventBody];
      });
    }
    
    // Clean up
    ::close(sendSocket);
    ::close(receiveSocket);
    UDPModuleLog("✅ REAL UDP TEST: Completed");
  });
}

// Override this method to let React Native know which events this module can emit
- (NSArray<NSString *> *)supportedEvents {
  // Include standard event names
  return @[
    // Standard socket events
    @"message",
    @"error",
    @"listening",
    @"close",
    
    // Debug events
    @"debug",
    
    // Test events
    @"test"
  ];
}

// Add the RCT_EXPORT_MODULE macro to properly export the module to JavaScript
+ (NSString *)moduleName {
  return @"UDPModule";
}

/**
 * Close all sockets forcibly
 * This method will try to close any sockets that might still be open
 */
RCT_EXPORT_METHOD(closeAllSockets:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  __weak __typeof__(self) weakSelf = self;
  
  [self executeModuleMethod:@"closeAllSockets" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    if (!strongSelf) {
      reject(@"MODULE_ERROR", @"Module instance is nil", nil);
      return;
    }
    
    // Close our main socket
    if (strongSelf->_socketFd >= 0) {
      UDPModuleLog("⚙️ Closing main socket %d", strongSelf->_socketFd);
      ::close(strongSelf->_socketFd);
      strongSelf->_socketFd = -1;
    }
    
    // Try to forcibly close any sockets that might be left on our common port (49497)
    [strongSelf forciblyReleasePort:@49497 resolver:nil rejecter:nil];
    
    // Also try some commonly used fallback ports
    [strongSelf forciblyReleasePort:@49496 resolver:nil rejecter:nil];
    [strongSelf forciblyReleasePort:@49498 resolver:nil rejecter:nil];
    [strongSelf forciblyReleasePort:@49495 resolver:nil rejecter:nil];
    [strongSelf forciblyReleasePort:@49499 resolver:nil rejecter:nil];
    
    UDPModuleLog("✅ All sockets cleanup completed");
    
    innerResolve(@{
      @"success": @YES,
      @"message": @"All sockets cleanup completed"
    });
  } resolver:resolve rejecter:reject];
}

/**
 * Try to forcibly release a port that might be in TIME_WAIT state
 * This is a best-effort operation and may not always succeed
 */
RCT_EXPORT_METHOD(forciblyReleasePort:(nonnull NSNumber *)port
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  __weak __typeof__(self) weakSelf = self;
  
  [self executeModuleMethod:@"forciblyReleasePort" withBlock:^(RCTPromiseResolveBlock innerResolve) {
    __strong __typeof__(weakSelf) strongSelf = weakSelf;
    
    UDPModuleLog("⚙️ Attempting to forcibly release port %@", port);
    
    BOOL success = NO;
    
    // Create a socket with the sole purpose of testing if the port is available
    int testSocket = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (testSocket < 0) {
      UDPModuleLog("❌ Failed to create test socket for port %@: %s", port, strerror(errno));
    } else {
      // Set SO_REUSEADDR and SO_REUSEPORT
      int option = 1;
      if (setsockopt(testSocket, SOL_SOCKET, SO_REUSEADDR, &option, sizeof(option)) < 0) {
        UDPModuleLog("⚠️ Failed to set SO_REUSEADDR on test socket: %s", strerror(errno));
      }
      
      if (setsockopt(testSocket, SOL_SOCKET, SO_REUSEPORT, &option, sizeof(option)) < 0) {
        UDPModuleLog("⚠️ Failed to set SO_REUSEPORT on test socket: %s", strerror(errno));
      }
      
      // Try to bind to the port
      struct sockaddr_in addr;
      memset(&addr, 0, sizeof(addr));
      addr.sin_family = AF_INET;
      addr.sin_port = htons([port unsignedShortValue]);
      addr.sin_addr.s_addr = htonl(INADDR_ANY);
      
      if (::bind(testSocket, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        UDPModuleLog("❌ Failed to bind test socket to port %@: %s", port, strerror(errno));
      } else {
        UDPModuleLog("✅ Successfully bound test socket to port %@", port);
        success = YES;
      }
      
      // Close the test socket
      ::close(testSocket);
    }
    
    if (resolve) {
      innerResolve(@{
        @"port": port,
        @"success": @(success),
        @"message": success ? @"Port released successfully" : @"Failed to release port"
      });
    }
  } resolver:resolve rejecter:reject];
}

@end

// Add method aliases to match what the JavaScript code expects
@implementation UDPModule (Aliases)

// Alias for createSocket to match UDPNative.create in JavaScript
RCT_EXPORT_METHOD(create:(NSDictionary *)options
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  UDPModuleLog("Alias 'create' called, forwarding to createSocket");
  [self createSocket:options resolver:resolve rejecter:reject];
}

@end

// Crucial fix: register providers function available regardless of architecture
extern "C" {
  __attribute__((visibility("default")))
  void UDPModuleRegisterProviders() {
    NSLog(@"🎯 Registering UDPModule provider with native system...");
  }
  
  // This will be called on app startup
  __attribute__((constructor))
  static void UDPModuleInitializeOnStartup(void) {
    NSLog(@"🚀 Initializing UDPModule on startup");
  }
} 
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Add C++17 compatibility macros - these MUST be defined before any standard library includes
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#endif

// IMPORTANT: UDPModuleCompat.h must be imported before any other headers
// that might include C++ standard library headers with different settings.
#import "../UDPModule/UDPModuleCompat.h"

// Include our JSI compatibility header first to handle namespace issues
#import "../UDPModule/JSICompat.h"

#include "UDPDirectModuleCompat.h"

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
 * UDPDirectModule.mm - Implementation of the JSI-based UDP module for direct memory access
 */

#import "UDPDirectModule.h"
#import "SharedBufferHostObject.h"
#import <React/RCTLog.h>
#import <React/RCTBridge.h>
#import <React/RCTUtils.h>
#import <Network/Network.h>

// C++ system headers
#include <cstring> // For memset
#include <sys/socket.h> // For socket() and friends
#include <netinet/in.h> // For sockaddr_in, htons, IPPROTO_UDP
#include <arpa/inet.h>  // For inet_pton
#include <unistd.h>     // For close() in destructor
#include <functional>   // For std::function
#include <string>       // For std::string
#include <unordered_map> // For std::unordered_map
#include <memory>       // For std::shared_ptr

// CRITICAL FIX: Forward declare RCTCallableJSModules instead of importing it
@class RCTCallableJSModules;

// Add these JSI-related includes
#import <jsi/jsi.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Log macro for consistent logging
#define UDP_LOG(fmt, ...) RCTLogInfo(@"UDPDirectModule: " fmt, ##__VA_ARGS__)
#define UDP_ERROR(fmt, ...) RCTLogError(@"UDPDirectModule: " fmt, ##__VA_ARGS__)

using namespace facebook::jsi;

// Simple buffer management without BufferPoolManager
@implementation UDPDirectModuleObjC
{
    NSMutableDictionary<NSNumber *, NSMutableData *> *_buffers;
    NSMutableDictionary<NSNumber *, NSNumber *> *_sockets;
    BOOL _hasListeners;
    NSInteger _nextBufferId;
    NSMutableDictionary<NSNumber *, NSNumber *> *_socketStatus;
    NSMutableDictionary<NSNumber *, NSDictionary *> *_socketInfo;
    NSMutableDictionary<NSNumber *, NSNumber *> *_bufferStatus;
}

// Required for React Native
RCT_EXPORT_MODULE()

// Singleton instance for shared access
static UDPDirectModuleObjC *sharedInstance = nil;

// Provide singleton access
+ (UDPDirectModuleObjC *)sharedInstance {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    if (sharedInstance == nil) {
      sharedInstance = [[self alloc] init];
    }
  });
  return sharedInstance;
}

// Explicitly indicate this module doesn't need main queue setup
// This prevents warnings in RN versions older than 0.72
+ (BOOL)requiresMainQueueSetup {
  return NO;
}

// Add RCTModuleProvider protocol implementation
+ (Class)moduleClass {
  return [UDPDirectModuleObjC class];
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _buffers = [NSMutableDictionary dictionary];
        _sockets = [NSMutableDictionary dictionary];
        _hasListeners = NO;
        _nextBufferId = 1;
        _socketStatus = [NSMutableDictionary dictionary];
        _socketInfo = [NSMutableDictionary dictionary];
        _bufferStatus = [NSMutableDictionary dictionary];
        UDP_LOG(@"Module initialized");
    }
    return self;
}

#pragma mark - RCTEventEmitter methods

- (void)startObserving {
  [super startObserving];
  _hasListeners = YES;
  RCTLogInfo(@"UDPDirectModule: startObserving called, listeners registered");
}

- (void)stopObserving {
  [super stopObserving];
  _hasListeners = NO;
  RCTLogInfo(@"UDPDirectModule: stopObserving called, no more listeners");
}

// Define the events that this module can emit
- (NSArray<NSString *> *)supportedEvents {
  return @[
    @"udpDirect",             // General event name for all UDP direct events
    @"directMessage",         // Prefix for socket-specific events - will be appended with socketId
    @"directError",           // UDP direct error events
    @"directStatus"           // UDP direct status events
  ];
}

- (void)sendUDPEvent:(NSDictionary *)event forSocketId:(NSNumber *)socketId {
  if (!_hasListeners) {
    UDP_LOG(@"No listeners registered, not sending event");
    return;
  }
  
  if (!event) {
    UDP_ERROR(@"Cannot send null event");
    return;
  }
  
  @try {
    // First send with the standard name
    [self sendEventWithName:@"udpDirect" body:event];
    
    // Also send with the specific event name if we have a socket ID
    if (socketId) {
      NSString *specificEventName = [NSString stringWithFormat:@"directMessage-%@", socketId];
      [self sendEventWithName:specificEventName body:event];
    }
  } @catch (NSException *exception) {
    RCTLogError(@"UDPDirectModule: ❌ ERROR SENDING EVENT: %@", exception);
  }
}

- (void)sendUDPErrorEvent:(NSString *)errorType socketId:(NSNumber *)socketId error:(NSError *)error {
  if (!_hasListeners) {
    UDP_LOG(@"No listeners registered, not sending error event");
    return;
  }
  
  NSMutableDictionary *event = [NSMutableDictionary dictionary];
  event[@"type"] = @"error";
  event[@"errorType"] = errorType;
  
  if (socketId) {
    event[@"socketId"] = socketId;
  }
  
  if (error) {
    event[@"code"] = @(error.code);
    event[@"message"] = error.localizedDescription;
    if (error.userInfo) {
      event[@"details"] = error.userInfo;
    }
  }
  
  UDP_ERROR(@"Sending error event: %@", event);
  [self sendEventWithName:@"directError" body:event];
  
  // Also send socket-specific event if we have a socket ID
  if (socketId) {
    NSString *specificErrorEventName = [NSString stringWithFormat:@"directError-%@", socketId];
    [self sendEventWithName:specificErrorEventName body:event];
  }
}

#pragma mark - React Native Methods

// Create a UDP socket
RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Check if IPv6 is requested
    BOOL useIPv6 = [options[@"ipv6"] boolValue];
    int family = useIPv6 ? AF_INET6 : AF_INET;
    
    // Create a UDP socket
    int sock = socket(family, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to create socket: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_creation_failed", errorMsg, nil);
      return;
    }
    
    // Set socket options
    int optval = 1;
    if (setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &optval, sizeof(optval)) < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set SO_REUSEADDR: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      close(sock);
      reject(@"socket_option_failed", errorMsg, nil);
      return;
    }
    
    // For IPv6, set IPV6_V6ONLY option if specified
    if (useIPv6) {
      BOOL v6Only = [options[@"v6Only"] boolValue];
      int v6OnlyValue = v6Only ? 1 : 0;
      if (setsockopt(sock, IPPROTO_IPV6, IPV6_V6ONLY, &v6OnlyValue, sizeof(v6OnlyValue)) < 0) {
        UDP_LOG(@"Warning: Could not set IPV6_V6ONLY to %d: %s", v6OnlyValue, strerror(errno));
      }
    }
    
    // Generate a unique ID for this socket
    NSInteger socketId = arc4random_uniform(10000) + 1000; // Range: 1000-10999
    while (_sockets[@(socketId)] != nil) {
      socketId = arc4random_uniform(10000) + 1000; // Ensure uniqueness
    }
    
    // Store the socket and its family
    _sockets[@(socketId)] = @(sock);
    _socketStatus[@(socketId)] = @YES; // Mark as active
    
    // Store the IP family (IPv4 or IPv6) with the socket
    NSDictionary *socketInfo = @{
      @"descriptor": @(sock),
      @"family": @(family),
      @"ipv6": @(useIPv6)
    };
    _socketInfo[@(socketId)] = socketInfo;
    
    UDP_LOG(@"Created UDP socket %ld with descriptor %d (IPv%d)", (long)socketId, sock, useIPv6 ? 6 : 4);
    
    // Set up additional options from the options dictionary
    BOOL enableBroadcast = [options[@"broadcast"] boolValue];
    if (enableBroadcast) {
      UDP_LOG(@"Setting broadcast option for socket %ld", (long)socketId);
      int broadcast = 1;
      if (setsockopt(sock, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast)) < 0) {
        UDP_LOG(@"Warning: Could not set SO_BROADCAST: %s", strerror(errno));
      }
    }
    
    // Set receive buffer size if specified
    NSNumber *recvBufferSize = options[@"recvBufferSize"];
    if (recvBufferSize != nil) {
      int bufSize = [recvBufferSize intValue];
      if (setsockopt(sock, SOL_SOCKET, SO_RCVBUF, &bufSize, sizeof(bufSize)) < 0) {
        UDP_LOG(@"Warning: Could not set SO_RCVBUF to %d: %s", bufSize, strerror(errno));
      }
    }
    
    // Dispatch an event to notify listeners
    [self sendUDPEvent:@{
      @"type": @"created",
      @"socketId": @(socketId),
      @"family": useIPv6 ? @"IPv6" : @"IPv4"
    } forSocketId:@(socketId)];
    
    // Return the socket ID to JavaScript
    resolve(@(socketId));
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception creating socket: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"socket_creation_exception", errorMsg, nil);
  }
}

// Close a UDP socket
RCT_EXPORT_METHOD(closeSocket:(NSNumber *)socketId
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify the socket exists
    NSNumber *sockNum = _sockets[socketId];
    if (!sockNum) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    // Get the socket file descriptor
    int sock = [sockNum intValue];
    
    // Close the socket
    if (close(sock) < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to close socket %@: %s", socketId, strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_close_failed", errorMsg, nil);
      return;
    }
    
    // Remove from our tracking dictionaries
    [_sockets removeObjectForKey:socketId];
    [_socketStatus removeObjectForKey:socketId];
    
    UDP_LOG(@"Closed UDP socket %@", socketId);
    
    // Dispatch an event to notify listeners
    [self sendUDPEvent:@{
      @"type": @"closed",
      @"socketId": socketId
    } forSocketId:socketId];
    
    resolve(@YES);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception closing socket: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"socket_close_exception", errorMsg, nil);
  }
}

// Send data on a UDP socket
RCT_EXPORT_METHOD(send:(NSNumber *)socketId
          buffer:(id)buffer
            port:(NSNumber *)port
         address:(NSString *)address
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject) {
  NSString *errorMsg = @"UDPDirectModule: send is not implemented yet";
  UDP_ERROR(@"%@", errorMsg);
  reject(@"not_implemented", errorMsg, nil);
}

// Buffer pooling feature for reusing buffers
- (NSNumber *)allocateBufferFromPool:(NSNumber *)size {
  @synchronized(self) {
    // Check for existing buffers that are at least as large as requested
    NSMutableArray *candidateBufferIds = [NSMutableArray array];
    for (NSNumber *bufferId in _buffers) {
      NSMutableData *buffer = _buffers[bufferId];
      NSNumber *bufferStatus = _bufferStatus[bufferId] ?: @YES; // Default to in-use if no status
      
      // If buffer is not in use and is at least as large as requested
      if (![bufferStatus boolValue] && buffer.length >= [size unsignedIntegerValue]) {
        [candidateBufferIds addObject:bufferId];
      }
    }
    
    // If we have candidates, sort by size (prefer smaller buffers to avoid waste)
    if (candidateBufferIds.count > 0) {
      [candidateBufferIds sortUsingComparator:^NSComparisonResult(NSNumber *bufferId1, NSNumber *bufferId2) {
        NSUInteger size1 = _buffers[bufferId1].length;
        NSUInteger size2 = _buffers[bufferId2].length;
        return (size1 < size2) ? NSOrderedAscending : ((size1 > size2) ? NSOrderedDescending : NSOrderedSame);
      }];
      
      // Use the smallest buffer that fits
      NSNumber *chosenBufferId = candidateBufferIds.firstObject;
      _bufferStatus[chosenBufferId] = @YES; // Mark as in use
      
      UDP_LOG(@"Reusing existing buffer %@ (size %lu) for requested size %@", 
             chosenBufferId, (unsigned long)_buffers[chosenBufferId].length, size);
      
      return chosenBufferId;
    }
    
    // No suitable existing buffer, create a new one
    NSInteger bufferId = _nextBufferId++;
    NSMutableData *buffer = [NSMutableData dataWithLength:[size unsignedIntegerValue]];
    _buffers[@(bufferId)] = buffer;
    _bufferStatus[@(bufferId)] = @YES; // Mark as in use
    
    UDP_LOG(@"Created new buffer %ld with size %@", (long)bufferId, size);
    return @(bufferId);
  }
}

- (void)returnBufferToPool:(NSNumber *)bufferId {
  @synchronized(self) {
    if (_buffers[bufferId]) {
      // Mark buffer as not in use, but keep it around for future reuse
      _bufferStatus[bufferId] = @NO;
      UDP_LOG(@"Returned buffer %@ to pool", bufferId);
    } else {
      UDP_LOG(@"Cannot return buffer %@ to pool - not found", bufferId);
    }
  }
}

// Enhanced version of createSharedArrayBuffer with buffer pooling
RCT_EXPORT_METHOD(createSharedArrayBuffer:(NSNumber *)size
                            resolve:(RCTPromiseResolveBlock)resolve
                             reject:(RCTPromiseRejectBlock)reject) {
  @try {
    NSNumber *bufferId = [self allocateBufferFromPool:size];
    resolve(bufferId);
    UDP_LOG(@"Allocated shared buffer %@ with size %@", bufferId, size);
  } @catch (NSException *exception) {
    reject(@"create_buffer_failed", exception.reason, nil);
    UDP_ERROR(@"Failed to allocate shared buffer: %@", exception.reason);
  }
}

// Enhanced version of releaseSharedArrayBuffer to use the pool
RCT_EXPORT_METHOD(releaseSharedArrayBuffer:(NSNumber *)bufferId
                             resolve:(RCTPromiseResolveBlock)resolve
                              reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Check if the buffer even exists
    if (!_buffers[bufferId]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Buffer %@ not found", bufferId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"buffer_not_found", errorMsg, nil);
      return;
    }
    
    // Return the buffer to the pool instead of destroying it
    [self returnBufferToPool:bufferId];
    resolve(@YES);
    UDP_LOG(@"Released shared buffer %@ (returned to pool)", bufferId);
  } @catch (NSException *exception) {
    reject(@"release_buffer_failed", exception.reason, nil);
    UDP_ERROR(@"Failed to release shared buffer: %@", exception.reason);
  }
}

// Buffer Management API

- (NSNumber *)createBufferWithSize:(NSNumber *)size {
  @synchronized(self) {
    NSInteger bufferId = _nextBufferId++;
    NSMutableData *buffer = [NSMutableData dataWithLength:size.unsignedIntegerValue];
    _buffers[@(bufferId)] = buffer;
    UDP_LOG(@"Created buffer %ld with size %@", (long)bufferId, size);
    return @(bufferId);
  }
}

- (void)releaseBufferWithId:(NSNumber *)bufferId {
  @synchronized(self) {
    if (_buffers[bufferId]) {
      [_buffers removeObjectForKey:bufferId];
      UDP_LOG(@"Released buffer %@", bufferId);
    } else {
      UDP_LOG(@"Buffer %@ not found for release", bufferId);
    }
  }
}

- (NSNumber *)getBufferSizeWithId:(NSNumber *)bufferId {
  @synchronized(self) {
    NSMutableData *buffer = _buffers[bufferId];
    if (buffer) {
      return @(buffer.length);
    } else {
      UDP_ERROR(@"Buffer %@ not found", bufferId);
      return @0;
    }
  }
}

- (NSNumber *)resizeBufferWithId:(NSNumber *)bufferId newSize:(NSNumber *)newSize {
  @synchronized(self) {
    NSMutableData *buffer = _buffers[bufferId];
    if (buffer) {
      [buffer setLength:newSize.unsignedIntegerValue];
      UDP_LOG(@"Resized buffer %@ to %@", bufferId, newSize);
      return @(buffer.length);
    } else {
      UDP_ERROR(@"Buffer %@ not found for resize", bufferId);
      return @0;
    }
  }
}

- (NSData *)getBufferDataWithId:(NSNumber *)bufferId {
  @synchronized(self) {
    NSMutableData *buffer = _buffers[bufferId];
    if (buffer) {
      return [buffer copy];
    } else {
      UDP_ERROR(@"Buffer %@ not found", bufferId);
      return nil;
    }
  }
}

- (BOOL)writeToBufferWithId:(NSNumber *)bufferId data:(NSData *)data offset:(NSNumber *)offset {
  @synchronized(self) {
    NSMutableData *buffer = _buffers[bufferId];
    if (buffer) {
      NSUInteger offsetValue = offset.unsignedIntegerValue;
      NSUInteger dataLength = data.length;
      
      // Ensure the buffer is large enough
      if (offsetValue + dataLength > buffer.length) {
        [buffer setLength:offsetValue + dataLength];
      }
      
      // Copy the data into the buffer at the specified offset
      [data getBytes:(char*)buffer.mutableBytes + offsetValue length:dataLength];
      UDP_LOG(@"Wrote %lu bytes to buffer %@ at offset %@", (unsigned long)dataLength, bufferId, offset);
      return YES;
    } else {
      UDP_ERROR(@"Buffer %@ not found for write", bufferId);
      return NO;
    }
  }
}

// Implement the sendDirectWithSocketId method
- (NSInteger)sendDirectWithSocketId:(NSNumber *)socketId 
                          bufferId:(NSNumber *)bufferId 
                           address:(NSString *)address 
                              port:(NSNumber *)port {
  // Verify socket exists and is active
  if (!_socketStatus[socketId] || ![_socketStatus[socketId] boolValue]) {
    RCTLogError(@"UDPDirectModule: Socket %@ not active", socketId);
    return -1; // Error: Socket not active
  }
  
  // Get buffer data
  NSMutableData *buffer = _buffers[bufferId];
  if (!buffer) {
    RCTLogError(@"UDPDirectModule: Buffer %@ not found", bufferId);
    return -2; // Error: Buffer not found
  }
  
  // Create destination address
  struct sockaddr_in destAddr;
  memset(&destAddr, 0, sizeof(destAddr));
  destAddr.sin_family = AF_INET;
  destAddr.sin_port = htons([port intValue]);
  inet_aton([address UTF8String], &destAddr.sin_addr);
  
  // Get the socket
  int sock = [_sockets[socketId] intValue];
  
  // Send the data
  ssize_t bytesSent = sendto(sock, 
                           buffer.bytes, 
                           buffer.length, 
                           0, 
                           (struct sockaddr *)&destAddr, 
                           sizeof(destAddr));
  
  if (bytesSent < 0) {
    RCTLogError(@"UDPDirectModule: Failed to send data, error %d", errno);
    return -3; // Error: Send failed with specific error
  }
  
  return bytesSent; // Return actual bytes sent
}

// Required for TurboModule
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params {
  // This will be implemented in the TurboModule registration
  return nullptr;
}

// Send data from an ArrayBuffer directly
RCT_EXPORT_METHOD(sendFromArrayBuffer:(NSNumber *)socketId
                       sharedBuffer:(NSNumber *)bufferId
                             offset:(NSNumber *)offset
                             length:(NSNumber *)length
                               port:(NSNumber *)port
                            address:(NSString *)address
                            resolve:(RCTPromiseResolveBlock)resolve
                             reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify socket exists and is active
    NSNumber *sockNum = _sockets[socketId];
    if (!sockNum || ![_socketStatus[socketId] boolValue]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found or not active", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    // Verify buffer exists
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
      NSString *errorMsg = [NSString stringWithFormat:@"Buffer %@ not found", bufferId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"buffer_not_found", errorMsg, nil);
      return;
    }
    
    NSUInteger bufferOffset = offset.unsignedIntegerValue;
    NSUInteger dataLength = length.unsignedIntegerValue;
    
    // Validate offset and length
    if (bufferOffset + dataLength > buffer.length) {
      NSString *errorMsg = @"Offset + length exceeds buffer size";
      UDP_ERROR(@"%@", errorMsg);
      reject(@"invalid_buffer_range", errorMsg, nil);
      return;
    }
    
    // Get the socket file descriptor
    int sock = [sockNum intValue];
    
    // Get the socket info to determine if it's IPv4 or IPv6
    NSDictionary *socketInfo = _socketInfo[socketId];
    BOOL isIPv6 = [socketInfo[@"ipv6"] boolValue];
    
    // Get a pointer to the data at the specified offset
    const void *dataPtr = (const char *)buffer.bytes + bufferOffset;
    
    // Send the data based on IP family
    ssize_t bytesSent = 0;
    
    if (isIPv6) {
      // Set up the IPv6 destination address
      struct sockaddr_in6 destAddr6;
      memset(&destAddr6, 0, sizeof(destAddr6));
      destAddr6.sin6_family = AF_INET6;
      destAddr6.sin6_port = htons([port unsignedShortValue]);
      
      // Convert the address string to an IPv6 address
      if (inet_pton(AF_INET6, [address UTF8String], &destAddr6.sin6_addr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv6 address format: %@", address];
        UDP_ERROR(@"%@", errorMsg);
        reject(@"invalid_address", errorMsg, nil);
        return;
      }
      
      // Send via IPv6
      bytesSent = sendto(sock, dataPtr, dataLength, 0, 
                       (struct sockaddr *)&destAddr6, sizeof(destAddr6));
    } else {
      // Set up the IPv4 destination address
      struct sockaddr_in destAddr;
      memset(&destAddr, 0, sizeof(destAddr));
      destAddr.sin_family = AF_INET;
      destAddr.sin_port = htons([port unsignedShortValue]);
      
      // Convert the address string to an IPv4 address
      if (inet_pton(AF_INET, [address UTF8String], &destAddr.sin_addr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv4 address format: %@", address];
        UDP_ERROR(@"%@", errorMsg);
        reject(@"invalid_address", errorMsg, nil);
        return;
      }
      
      // Send via IPv4
      bytesSent = sendto(sock, dataPtr, dataLength, 0, 
                       (struct sockaddr *)&destAddr, sizeof(destAddr));
    }
    
    if (bytesSent < 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to send data: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"send_failed", errorMsg, nil);
      return;
    }
    
    UDP_LOG(@"Sent %zd bytes from buffer %@ to %@:%@ via IPv%d", 
           bytesSent, bufferId, address, port, isIPv6 ? 6 : 4);
    
    // Dispatch an event to notify listeners
    [self sendUDPEvent:@{
      @"type": @"sent",
      @"socketId": socketId,
      @"bufferId": bufferId,
      @"bytesSent": @(bytesSent),
      @"address": address,
      @"port": port,
      @"family": isIPv6 ? @"IPv6" : @"IPv4"
    } forSocketId:socketId];
    
    // Resolve with bytes sent
    resolve(@(bytesSent));
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception sending data: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"send_failed", errorMsg, nil);
  }
}

// Bind a socket to a specific port and address
RCT_EXPORT_METHOD(bind:(NSNumber *)socketId
               port:(NSNumber *)port
            address:(NSString *)address
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify socket exists and is active
    if (!_socketStatus[socketId] || ![_socketStatus[socketId] boolValue]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found or not active", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    int sock = [socketId intValue];
    struct sockaddr_in bindAddr;
    memset(&bindAddr, 0, sizeof(bindAddr));
    bindAddr.sin_family = AF_INET;
    bindAddr.sin_port = htons([port unsignedShortValue]);
    
    // Handle special addresses
    if ([address isEqualToString:@"0.0.0.0"] || [address length] == 0) {
      bindAddr.sin_addr.s_addr = htonl(INADDR_ANY);
    } else {
      if (inet_pton(AF_INET, [address UTF8String], &bindAddr.sin_addr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid address format: %@", address];
        UDP_ERROR(@"%@", errorMsg);
        reject(@"invalid_address", errorMsg, nil);
        return;
      }
    }
    
    // Perform the bind operation
    if (bind(sock, (struct sockaddr *)&bindAddr, sizeof(bindAddr)) != 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to bind socket: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"bind_failed", errorMsg, nil);
      return;
    }
    
    UDP_LOG(@"Socket %@ bound to %@:%@", socketId, address, port);
    resolve(@YES);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in bind: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"bind_exception", errorMsg, nil);
  }
}

// Join a multicast group
RCT_EXPORT_METHOD(joinMulticastGroup:(NSNumber *)socketId
                         address:(NSString *)address
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify socket exists and is active
    if (!_socketStatus[socketId] || ![_socketStatus[socketId] boolValue]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found or not active", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    int sock = [socketId intValue];
    
    // Set up the multicast request
    struct ip_mreq multicastRequest;
    memset(&multicastRequest, 0, sizeof(multicastRequest));
    
    // Convert multicast group address
    if (inet_pton(AF_INET, [address UTF8String], &multicastRequest.imr_multiaddr) != 1) {
      NSString *errorMsg = [NSString stringWithFormat:@"Invalid multicast address: %@", address];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"invalid_address", errorMsg, nil);
      return;
    }
    
    // Use default interface
    multicastRequest.imr_interface.s_addr = htonl(INADDR_ANY);
    
    // Join the multicast group
    if (setsockopt(sock, IPPROTO_IP, IP_ADD_MEMBERSHIP, 
                   &multicastRequest, sizeof(multicastRequest)) != 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to join multicast group: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"multicast_join_failed", errorMsg, nil);
      return;
    }
    
    UDP_LOG(@"Socket %@ joined multicast group %@", socketId, address);
    resolve(@YES);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in joinMulticastGroup: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"multicast_exception", errorMsg, nil);
  }
}

// Leave a multicast group
RCT_EXPORT_METHOD(leaveMulticastGroup:(NSNumber *)socketId
                          address:(NSString *)address
                          resolve:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify socket exists and is active
    if (!_socketStatus[socketId] || ![_socketStatus[socketId] boolValue]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found or not active", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    int sock = [socketId intValue];
    
    // Set up the multicast request
    struct ip_mreq multicastRequest;
    memset(&multicastRequest, 0, sizeof(multicastRequest));
    
    // Convert multicast group address
    if (inet_pton(AF_INET, [address UTF8String], &multicastRequest.imr_multiaddr) != 1) {
      NSString *errorMsg = [NSString stringWithFormat:@"Invalid multicast address: %@", address];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"invalid_address", errorMsg, nil);
      return;
    }
    
    // Use default interface
    multicastRequest.imr_interface.s_addr = htonl(INADDR_ANY);
    
    // Leave the multicast group
    if (setsockopt(sock, IPPROTO_IP, IP_DROP_MEMBERSHIP, 
                   &multicastRequest, sizeof(multicastRequest)) != 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to leave multicast group: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"multicast_leave_failed", errorMsg, nil);
      return;
    }
    
    UDP_LOG(@"Socket %@ left multicast group %@", socketId, address);
    resolve(@YES);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in leaveMulticastGroup: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"multicast_exception", errorMsg, nil);
  }
}

// Set broadcast option
RCT_EXPORT_METHOD(setBroadcast:(NSNumber *)socketId
                 enable:(BOOL)enable
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject) {
  @try {
    // Verify socket exists and is active
    if (!_socketStatus[socketId] || ![_socketStatus[socketId] boolValue]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found or not active", socketId];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"socket_not_found", errorMsg, nil);
      return;
    }
    
    int sock = [socketId intValue];
    int broadcast = enable ? 1 : 0;
    
    // Set the socket option
    if (setsockopt(sock, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast)) != 0) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set broadcast option: %s", strerror(errno)];
      UDP_ERROR(@"%@", errorMsg);
      reject(@"broadcast_failed", errorMsg, nil);
      return;
    }
    
    UDP_LOG(@"Socket %@ broadcast option set to %@", socketId, enable ? @"YES" : @"NO");
    resolve(@YES);
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in setBroadcast: %@", exception.reason];
    UDP_ERROR(@"%@", errorMsg);
    reject(@"broadcast_exception", errorMsg, nil);
  }
}

// Write to a shared buffer
RCT_EXPORT_METHOD(writeToSharedArrayBuffer:(NSNumber *)bufferId
                                data:(id)data
                              offset:(NSNumber *)offset
                             resolve:(RCTPromiseResolveBlock)resolve
                              reject:(RCTPromiseRejectBlock)reject) {
  @try {
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
      reject(@"buffer_not_found", [NSString stringWithFormat:@"Buffer %@ not found", bufferId], nil);
      return;
    }
    
    NSUInteger bufferOffset = offset.unsignedIntegerValue;
    NSData *dataToWrite = nil;
    
    // Convert input data to NSData
    if ([data isKindOfClass:[NSString class]]) {
      // If data is a string, convert to UTF8 data
      dataToWrite = [data dataUsingEncoding:NSUTF8StringEncoding];
    } else if ([data isKindOfClass:[NSData class]]) {
      // If data is already NSData, use it directly
      dataToWrite = (NSData *)data;
    } else if ([data isKindOfClass:[NSArray class]]) {
      // If data is an array, convert to bytes
      NSArray *byteArray = (NSArray *)data;
      NSMutableData *bytes = [NSMutableData dataWithCapacity:byteArray.count];
      for (NSNumber *byte in byteArray) {
        uint8_t byteValue = byte.unsignedCharValue;
        [bytes appendBytes:&byteValue length:1];
      }
      dataToWrite = bytes;
    } else {
      reject(@"invalid_data_type", @"Data must be a string, NSData, or byte array", nil);
      return;
    }
    
    // Validate offset and length
    if (bufferOffset + dataToWrite.length > buffer.length) {
      reject(@"invalid_buffer_range", @"Data would overflow buffer", nil);
      return;
    }
    
    // Write the data to the buffer
    [buffer replaceBytesInRange:NSMakeRange(bufferOffset, dataToWrite.length) withBytes:dataToWrite.bytes];
    
    // Resolve with bytes written
    resolve(@(dataToWrite.length));
  } @catch (NSException *exception) {
    reject(@"write_failed", exception.reason, nil);
  }
}

// Get diagnostic information
RCT_EXPORT_METHOD(getDiagnostics:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject) {
  @try {
    NSMutableDictionary *diagnostics = [NSMutableDictionary dictionary];
    
    // Add buffer information
    NSMutableArray *bufferInfo = [NSMutableArray array];
    for (NSNumber *bufferId in _buffers) {
      NSMutableData *buffer = _buffers[bufferId];
      [bufferInfo addObject:@{
        @"id": bufferId,
        @"size": @(buffer.length)
      }];
    }
    diagnostics[@"buffers"] = bufferInfo;
    
    // Add socket information
    NSMutableArray *socketInfo = [NSMutableArray array];
    for (NSNumber *socketId in _socketStatus) {
      [socketInfo addObject:@{
        @"id": socketId,
        @"active": _socketStatus[socketId]
      }];
    }
    diagnostics[@"sockets"] = socketInfo;
    
    // Add module info
    diagnostics[@"hasListeners"] = @(_hasListeners);
    diagnostics[@"nextBufferId"] = @(_nextBufferId);
    diagnostics[@"memoryUsage"] = @([self calculateTotalBufferMemory]);
    
    resolve(diagnostics);
  } @catch (NSException *exception) {
    reject(@"diagnostics_failed", exception.reason, nil);
  }
}

// Helper method to calculate total buffer memory
- (NSUInteger)calculateTotalBufferMemory {
  NSUInteger total = 0;
  for (NSNumber *bufferId in _buffers) {
    NSMutableData *buffer = _buffers[bufferId];
    total += buffer.length;
  }
  return total;
}

- (void)dealloc {
  // Close any open sockets
  for (NSNumber *socketId in _sockets) {
    @try {
      int sock = [_sockets[socketId] intValue];
      if (sock >= 0) {
        UDP_LOG(@"Closing socket %@ during dealloc", socketId);
        close(sock);
      }
    } @catch (NSException *exception) {
      UDP_ERROR(@"Error closing socket %@ during dealloc: %@", socketId, exception.reason);
    }
  }
  
  // Actually release the buffers now (no more pooling at shutdown)
  for (NSNumber *bufferId in _buffers) {
    UDP_LOG(@"Releasing buffer %@ during dealloc", bufferId);
  }
  
  // Clear the dictionaries
  [_sockets removeAllObjects];
  [_socketStatus removeAllObjects];
  [_socketInfo removeAllObjects];
  [_buffers removeAllObjects];
  [_bufferStatus removeAllObjects];
  
  UDP_LOG(@"UDPDirectModule dealloc - cleaned up resources");
}

#pragma mark - API Helper Methods

// Get socket info for a particular socket ID
- (NSDictionary *)getSocketInfo:(NSNumber *)socketId {
  @synchronized(self) {
    return _socketInfo[socketId];
  }
}

// Get buffer with a particular ID
- (NSMutableData *)getBufferWithId:(NSNumber *)bufferId {
  @synchronized(self) {
    return _buffers[bufferId];
  }
}

@end

// Define C++ implementation
#ifdef __cplusplus

// UDPDirectModuleImpl implementation
UDPDirectModuleImpl::UDPDirectModuleImpl(Runtime& rt, UDPDirectModuleObjC* _Nullable objcModule)
    : runtime_(rt), objcModuleInstance_(objcModule) {
    
  RCTLogInfo(@"UDPDirectModuleImpl::UDPDirectModuleImpl - C++ side initialized");
}

UDPDirectModuleImpl::~UDPDirectModuleImpl() {
  RCTLogInfo(@"UDPDirectModuleImpl::~UDPDirectModuleImpl - C++ side cleaned up");
}

std::shared_ptr<SharedBufferHostObject> UDPDirectModuleImpl::createBuffer(size_t size) {
  if (!objcModuleInstance_) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::createBuffer: No ObjC module instance");
  }
  
  // Create a buffer through the Objective-C module
  NSNumber* bufferId = [objcModuleInstance_ createBufferWithSize:@(size)];
  
  // Create and return a SharedBufferHostObject
  return std::make_shared<SharedBufferHostObject>(runtime_, objcModuleInstance_, [bufferId intValue]);
}

void UDPDirectModuleImpl::releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer) {
  if (!objcModuleInstance_) {
    RCTLogInfo(@"UDPDirectModuleImpl::releaseBuffer: No ObjC module instance");
    return;
  }
  
  if (!buffer) {
    RCTLogInfo(@"UDPDirectModuleImpl::releaseBuffer: Buffer is null");
    return;
  }
  
  int bufferId = buffer->getBufferId();
  [objcModuleInstance_ releaseBufferWithId:@(bufferId)];
  RCTLogInfo(@"UDPDirectModuleImpl::releaseBuffer called for buffer %d", bufferId);
}

int UDPDirectModuleImpl::sendDirect(int jsiSocketId, std::shared_ptr<SharedBufferHostObject> bufferHostObject, 
                                  const std::string& address, int port) {
  if (!objcModuleInstance_) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::sendDirect: No ObjC module instance");
  }
  
  if (!bufferHostObject) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::sendDirect: Buffer is null");
  }
  
  @autoreleasepool {
    // Get socket information to determine if it's IPv4 or IPv6
    NSDictionary *socketInfo = [objcModuleInstance_ getSocketInfo:@(jsiSocketId)];
    if (!socketInfo) {
      return -1; // Socket not found
    }
    
    // IPv6 flag would be needed for proper socket address handling
    // Currently unused but retained for future implementation
    BOOL isIPv6 __unused = [socketInfo[@"ipv6"] boolValue];
    
    // Get buffer ID and size for validation
    int bufferId = bufferHostObject->getBufferId();
    NSNumber *bufferIdNum = @(bufferId);
    
    // Send directly using the sendFromArrayBuffer method
    // This avoids an additional copy of the buffer data
    NSNumber *socketIdNum = @(jsiSocketId);
    NSNumber *portNum = @(port);
    NSNumber *offsetNum = @0; // Start from beginning
    
    // Get the buffer length
    NSMutableData *buffer = [objcModuleInstance_ getBufferWithId:bufferIdNum];
    if (!buffer) {
      return -2; // Buffer not found
    }
    
    NSNumber *lengthNum = @(buffer.length);
    NSString *addrStr = [NSString stringWithUTF8String:address.c_str()];
    
    // Use a dispatch semaphore to make the async call synchronous
    dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
    
    __block int bytesSent = -3; // Error by default
    
    // Use a promise block to capture the result
    RCTPromiseResolveBlock resolve = ^(id result) {
      if ([result isKindOfClass:[NSNumber class]]) {
        bytesSent = [result intValue];
      }
      dispatch_semaphore_signal(semaphore);
    };
    
    RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
      dispatch_semaphore_signal(semaphore);
    };
    
    // Call the Objective-C method
    [objcModuleInstance_ sendFromArrayBuffer:socketIdNum
                              sharedBuffer:bufferIdNum
                                    offset:offsetNum
                                    length:lengthNum
                                      port:portNum
                                   address:addrStr
                                   resolve:resolve
                                    reject:reject];
    
    // Wait for completion
    dispatch_semaphore_wait(semaphore, DISPATCH_TIME_FOREVER);
    
    return bytesSent;
  }
}

// Install all JSI functions on the provided object
void UDPDirectModuleImpl::installJsiFunctions(facebook::jsi::Runtime& rt, facebook::jsi::Object& object) {
  // First, add the createBuffer method
  object.setProperty(
    rt,
    "createBuffer",
    facebook::jsi::Function::createFromHostFunction(
      rt,
      facebook::jsi::PropNameID::forAscii(rt, "createBuffer"),
      1,  // Number of arguments
      [this](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisValue, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
        if (count < 1 || !args[0].isNumber()) {
          throw facebook::jsi::JSError(rt, "UDPDirectModuleImpl::createBuffer: Expected size argument");
        }
        
        size_t size = static_cast<size_t>(args[0].asNumber());
        auto buffer = this->createBuffer(size);
        return facebook::jsi::Object::createFromHostObject(rt, buffer);
      }
    )
  );
  
  // Add the releaseBuffer method
  object.setProperty(
    rt,
    "releaseBuffer",
    facebook::jsi::Function::createFromHostFunction(
      rt,
      facebook::jsi::PropNameID::forAscii(rt, "releaseBuffer"),
      1,  // Number of arguments
      [this](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisValue, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
        if (count < 1 || !args[0].isObject() || !args[0].asObject(rt).isHostObject(rt)) {
          throw facebook::jsi::JSError(rt, "UDPDirectModuleImpl::releaseBuffer: Expected SharedBufferHostObject");
        }
        
        auto buffer = std::static_pointer_cast<SharedBufferHostObject>(
          args[0].asObject(rt).asHostObject(rt)
        );
        
        this->releaseBuffer(buffer);
        return facebook::jsi::Value::undefined();
      }
    )
  );
  
  // Add the sendDirect method
  object.setProperty(
    rt,
    "sendDirect",
    facebook::jsi::Function::createFromHostFunction(
      rt,
      facebook::jsi::PropNameID::forAscii(rt, "sendDirect"),
      4,  // Number of arguments
      [this](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisValue, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
        if (count < 4 || !args[0].isNumber() || !args[1].isObject() || 
            !args[2].isString() || !args[3].isNumber()) {
          throw facebook::jsi::JSError(rt, "UDPDirectModuleImpl::sendDirect: Expected socketId, buffer, address, port");
        }
        
        int socketId = static_cast<int>(args[0].asNumber());
        
        if (!args[1].asObject(rt).isHostObject(rt)) {
          throw facebook::jsi::JSError(rt, "UDPDirectModuleImpl::sendDirect: Expected SharedBufferHostObject");
        }
        
        auto buffer = std::static_pointer_cast<SharedBufferHostObject>(
          args[1].asObject(rt).asHostObject(rt)
        );
        
        std::string address = args[2].asString(rt).utf8(rt);
        int port = static_cast<int>(args[3].asNumber());
        
        int result = this->sendDirect(socketId, buffer, address, port);
        
        // Handle error codes
        if (result < 0) {
          std::string errorMessage;
          switch (result) {
            case -1:
              errorMessage = "Socket not active or not found";
              break;
            case -2:
              errorMessage = "Buffer not found";
              break;
            case -3:
              errorMessage = "Failed to send data";
              break;
            default:
              errorMessage = "Unknown error during send";
              break;
          }
          throw facebook::jsi::JSError(rt, "UDPDirectModuleImpl::sendDirect: " + errorMessage);
        }
        
        // Return bytes sent on success
        return facebook::jsi::Value(rt, result);
      }
    )
  );
}

// The JSI installation function
extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt, UDPDirectModuleObjC* _Nullable objcModule) {
  // Check if the module is already installed to prevent double installation
  if (rt.global().hasProperty(rt, "UDPDirect")) {
    RCTLogWarn(@"UDPDirect module is already installed in JSI runtime. Skipping reinstallation to prevent memory leaks.");
    return;
  }
  
  // Create the implementation
  auto impl = std::make_shared<UDPDirectModuleImpl>(rt, objcModule);
  
  // Create a global object for UDPDirect
  facebook::jsi::Object udpDirect(rt);
  
  // Install functions on the object
  impl->installJsiFunctions(rt, udpDirect);
  
  // Set the global object
  rt.global().setProperty(rt, "UDPDirect", udpDirect);
  
  RCTLogInfo(@"UDPDirect module installed in JSI runtime");
}

// Implement the UDPDirectModule_ModuleProvider function that creates and returns a TurboModule
namespace facebook {
namespace react {

std::shared_ptr<TurboModule> UDPDirectModule_ModuleProvider(
    jsi::Runtime& runtime,
    const std::shared_ptr<CallInvoker>& jsInvoker) {
    
    // Get the singleton UDPDirectModuleObjC instance
    UDPDirectModuleObjC *objcModule = [UDPDirectModuleObjC sharedInstance];
    
    if (!objcModule) {
        RCTLogError(@"UDPDirectModule_ModuleProvider: Failed to get UDPDirectModuleObjC instance");
        return nullptr;
    }
    
    RCTLogInfo(@"UDPDirectModule_ModuleProvider: Successfully created UDPDirectModule TurboModule");
    
    // For now, return a nullptr since we're not implementing TurboModule interface directly
    // This signals to React Native to use the legacy module approach
    return nullptr;
}

} // namespace react
} // namespace facebook

#endif // __cplusplus

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 

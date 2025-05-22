#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// IMPORTANT: UDPModuleCompat.h must be imported before any other headers
// that might include C++ standard library headers with different settings.
#import <React/RCTLog.h>
#import <React/RCTConvert.h>
#import "compat/UDPDirectModuleCompat.h"

// Include our JSI compatibility header first to handle namespace issues
#import "compat/JSICompat.h"

// Add required system headers for getLocalIPAddresses
#import <ifaddrs.h>
#import <sys/socket.h>
#import <arpa/inet.h>
#import <netdb.h> // For NI_MAXHOST, NI_MAXSERV, getnameinfo if needed later

// Add React Native JSI and bridge support
#import <React/RCTBridge.h>
#import <React/RCTBridge+Private.h>
#import <React/RCTUtils.h>
#import <jsi/jsilib.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Add namespace directive for JSI
using namespace facebook::jsi;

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
#import "GCDAsyncUdpSocket.h" // Import GCDAsyncUdpSocket
#import "UDPModuleTurbo.h" // For UDPDirectModuleSpecJSI
#import "UDPDirectModuleCxxImpl.h"
#import "UDPErrorCodes.h"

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
#ifndef UDP_LOG
#define UDP_LOG(fmt, ...) RCTLogInfo(@"UDPDirectModule: " fmt, ##__VA_ARGS__)
#endif
#ifndef UDP_ERROR
#define UDP_ERROR(fmt, ...) RCTLogError(@"UDPDirectModule: " fmt, ##__VA_ARGS__)
#endif

// Define Buffer Status Constants
NSNumber * const UDPBufferStatusReleased = @0;
NSNumber * const UDPBufferStatusInUseByJS = @1;
NSNumber * const UDPBufferStatusReadyForJSAccess = @2;
NSNumber * const UDPBufferStatusNativeOnly = @3;

// Socket Status Constants
NSNumber * const UDPSocketStatusCreated = @10;
NSNumber * const UDPSocketStatusBound = @11;
NSNumber * const UDPSocketStatusListening = @12; // For servers - using bound for clients mostly
NSNumber * const UDPSocketStatusConnected = @13; // For connected UDP (less common but possible)
NSNumber * const UDPSocketStatusClosed = @14;
NSNumber * const UDPSocketStatusError = @15;

@implementation UDPDirectModule

// Add this to explicitly satisfy RCTBridgeModule protocol due to RCTEventEmitter inheritance
// and silence the [-Wincomplete-implementation] warning.
// This class is not intended to be accessed directly from JS by this name;
// UDPModuleTurboProvider exports the module to JS as "UDPDirectModule".
+ (NSString *)moduleName {
  return @"UDPDirectModuleInternalImplementation"; // Must be unique, not "UDPDirectModule"
}

// Private helper method to convert NSNumber status to NSString
- (NSString *)stringForSocketStatus:(NSNumber *)statusNumber {
    if (!statusNumber) return @"unknown_status_nil";

    if ([statusNumber isEqualToNumber:UDPSocketStatusCreated]) return @"created";
    if ([statusNumber isEqualToNumber:UDPSocketStatusBound]) return @"bound";
    if ([statusNumber isEqualToNumber:UDPSocketStatusListening]) return @"listening"; // Though not explicitly set for clients
    if ([statusNumber isEqualToNumber:UDPSocketStatusConnected]) return @"connected"; // For connected UDP
    if ([statusNumber isEqualToNumber:UDPSocketStatusClosed]) return @"closed";
    if ([statusNumber isEqualToNumber:UDPSocketStatusError]) return @"error";
    
    return [NSString stringWithFormat:@"unknown_status_%@", statusNumber];
}

/**
 * Retrieves a direct, modifiable pointer to a native buffer.
 * This is used by SharedBufferHostObject for zero-copy access.
 * IMPORTANT: The lifetime of the returned NSMutableData is managed by this module.
 * The SharedBufferHostObject's finalizer mechanism (jsDidReleaseBufferId) is crucial.
 */
- (NSMutableData *)getModifiableBufferWithId:(NSNumber *)bufferId
{
    if (!bufferId) {
        UDP_ERROR(@"getModifiableBufferWithId: called with nil bufferId");
        return nil;
    }
    @synchronized(self->_buffers) {
        NSMutableData *buffer = self->_buffers[bufferId];
        if (!buffer) {
            UDP_ERROR(@"getModifiableBufferWithId: No buffer found for ID %@", bufferId);
            // Optionally, check self->_bufferStatus[bufferId] here for debugging.
            // For example, if it's UDPBufferStatusReleased or was never created.
        }
        // It's okay to return nil if buffer not found or already released.
        // The JSI layer (SharedBufferHostObject) should handle nil and throw a JS error.
        return buffer;
    }
}

// Singleton instance for shared access
static UDPDirectModule *sharedInstance = nil;

+ (id)allocWithZone:(NSZone *)zone {
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        sharedInstance = [super allocWithZone:zone];
    });
    return sharedInstance;
}

+ (UDPDirectModule *)sharedInstance {
    return sharedInstance;
}

// Method to set the bridge on the shared instance
+ (void)setBridgeForSharedInstance:(RCTBridge *)bridge {
    if (sharedInstance && !sharedInstance.bridge) {
        UDP_LOG(@"Setting bridge for UDPDirectModule sharedInstance");
        [sharedInstance setValue:bridge forKey:@"bridge"];
        // RCTEventEmitter also needs a methodQueue, ensure it's set if bridge is set.
        // However, our init method already sets up a methodQueue, so this should be fine.
    } else if (sharedInstance && sharedInstance.bridge) {
        UDP_LOG(@"Bridge for UDPDirectModule sharedInstance is already set.");
    } else {
        UDP_ERROR(@"Cannot set bridge: sharedInstance is nil.");
    }
}

- (instancetype)init {
    self = [super init];
    if (self) {
        // Buffer management
        _buffers = [NSMutableDictionary dictionary];
        _bufferStatus = [NSMutableDictionary dictionary];
        // _nextBufferId = 1; // Not strictly needed if keys are managed carefully

        // Socket management
        _asyncSockets = [NSMutableDictionary dictionary];
        _socketStatus = [NSMutableDictionary dictionary]; // Will store NSNumber status
        _socketInfo = [NSMutableDictionary dictionary];
        _nextSocketId = 1; // Start socket IDs from 1
        _nextSendTag = 0;
        _pendingSendPromises = [NSMutableDictionary dictionary];
        
        _hasListeners = NO;
        UDP_LOG(@"Module initialized with GCDAsyncUdpSocket support");
    }
    return self;
}

+ (BOOL)requiresMainQueueSetup {
    return NO; // Initialize on a background thread
}

- (dispatch_queue_t)methodQueue {
    // Use a dedicated serial queue for all module operations to ensure thread safety
    // This is especially important for managing shared state like sockets and buffers.
    static dispatch_queue_t queue;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        queue = dispatch_queue_create("com.lama.UDPDirectModuleQueue", DISPATCH_QUEUE_SERIAL);
    });
    return queue;
}

#pragma mark - RCTEventEmitter methods

- (void)startObserving {
  [super startObserving];
  _hasListeners = YES;
  UDP_LOG(@"UDPDirectModule: startObserving called, listeners registered");
}

- (void)stopObserving {
  [super stopObserving];
  _hasListeners = NO;
  UDP_LOG(@"UDPDirectModule: stopObserving called, no more listeners");
}

// Define the events that this module can emit
- (NSArray<NSString *> *)supportedEvents {
  return @[
    @"didReceiveZeroCopyUDPData", // For zero-copy received data
    @"udpDirect",             // General event name for all UDP direct events
    @"directMessage",         // Prefix for socket-specific events - will be appended with socketId
    @"directError",           // UDP direct error events
    @"directStatus",          // UDP direct status events
    @"message",               // Added for generic message handling by JS
    @"error",                 // Added for generic error handling by JS
    @"close"                  // Added for socket close events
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
  
  // Also send a generic "error" event for JS listeners
  [self sendEventWithName:@"error" body:event];

  // Also send socket-specific event if we have a socket ID
  if (socketId) {
    NSString *specificErrorEventName = [NSString stringWithFormat:@"directError-%@", socketId];
    [self sendEventWithName:specificErrorEventName body:event];
  }
}

#pragma mark - React Native Methods

// Create a UDP socket with resolver/rejecter callbacks for use with TurboModule
- (void)createSocket:(NSDictionary *)options
        withResolver:(void (^)(id result))resolve
        withRejecter:(void (^)(NSString *code, NSString *message, NSError *error))reject {
  UDP_LOG(@"[GCD] Entered Objective-C createSocket. Options: %@", options);
  NSNumber *newSocketId;
  GCDAsyncUdpSocket *udpSocket;

  @try {
    @synchronized(self) {
        newSocketId = @(self->_nextSocketId++);
        udpSocket = [[GCDAsyncUdpSocket alloc] initWithDelegate:self delegateQueue:self.methodQueue]; 
    }

    if (!udpSocket) {
        NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: @"Failed to initialize GCDAsyncUdpSocket"}];
        @synchronized(self) {
            // newSocketId is valid here as it was assigned above
            self->_socketStatus[newSocketId] = UDPSocketStatusError;
        }
        reject(UDP_ERR_INTERNAL_EXCEPTION, @"Failed to initialize GCDAsyncUdpSocket", nsError);
        return;
    }

    // Configure based on options
    BOOL useIPv6 = [options[@"ipv6"] boolValue];
    [udpSocket setIPv6Enabled:useIPv6];
    UDP_LOG(@"[GCD] Socket %@: IPv6 enabled: %@", newSocketId, useIPv6 ? @"YES" : @"NO");

    NSNumber *recvBufferSize = options[@"recvBufferSize"];
    if (recvBufferSize != nil && [recvBufferSize intValue] > 0) {
        int rcvBufSize = [recvBufferSize intValue];
        [udpSocket setMaxReceiveIPv4BufferSize:rcvBufSize];
        [udpSocket setMaxReceiveIPv6BufferSize:rcvBufSize];
        UDP_LOG(@"[GCD] Socket %@: Set receive buffer size to %d", newSocketId, rcvBufSize);
    }
    
    // Store the socket and its initial status (Created – not yet bound/receiving)
    @synchronized(self) {
        self->_asyncSockets[newSocketId] = udpSocket;
        self->_socketStatus[newSocketId] = UDPSocketStatusCreated;
        NSMutableDictionary *info = [NSMutableDictionary dictionary];
        info[@"options"] = options ?: @{};
        self->_socketInfo[newSocketId] = info;
    }

    // Allocation done – return socketId.  Caller *must* invoke `bind` and
    // _then_ `beginReceiving` will be handled automatically inside `bind`.
    resolve([newSocketId stringValue]); // Resolve with NSString directly

  } @catch (NSException *exception) {
      UDP_ERROR(@"[GCD] Exception in createSocket: %@", exception.reason);
      NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                             code:-99 
                                         userInfo:@{NSLocalizedDescriptionKey: exception.reason, @"exceptionName": exception.name}];
      if (newSocketId) { // If ID was generated, mark as error
          @synchronized(self) {
              self->_socketStatus[newSocketId] = UDPSocketStatusError;
              // Also remove from active sockets if it was added
              if (self->_asyncSockets[newSocketId]) {
                  [self->_asyncSockets[newSocketId] close]; // Close if created
                  [self->_asyncSockets removeObjectForKey:newSocketId];
                  [self->_socketInfo removeObjectForKey:newSocketId];
              }
          }
      }
      reject(UDP_ERR_INTERNAL_EXCEPTION, exception.reason, nsError);
  }
}

// Create a UDP socket - standard React Native method
RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject) {
  // Delegate to the shared implementation
  [self createSocket:options withResolver:resolve withRejecter:reject];
}

// Close a UDP socket
RCT_EXPORT_METHOD(close:(NSNumber *)socketId
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to close socket %@", socketId);
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }
    
    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for closing.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    // Call close. The delegate method udpSocketDidClose:withError: will handle cleanup.
    [udpSocket close]; 
    UDP_LOG(@"[GCD] Called close on socket %@. Delegate will handle removal.", socketId);
    resolve(socketId); // Resolve immediately. Closure is async.

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception closing socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
     NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// Send data method placeholder
RCT_EXPORT_METHOD(send:(NSString *)socketId
            base64Data:(NSString *)base64Data
                  port:(nonnull NSNumber *)port
               address:(NSString *)address
               options:(NSDictionary *)options
               resolve:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject)
{
    UDP_LOG(@"[GCD] send called for socketId: %@, to: %@:%@", socketId, address, port);

    // Validate arguments
    if (!socketId || !base64Data || !port || !address) {
        NSString *errMsg = @"Invalid arguments: socketId, base64Data, port, and address are required.";
        UDP_ERROR(@"[GCD] %@", errMsg);
        reject(UDP_ERR_INVALID_ARGUMENTS, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
        return;
    }

    NSNumber *sockIdNum = @([socketId intValue]);
    GCDAsyncUdpSocket *udpSocket;
    long currentSendTag;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[sockIdNum];
        currentSendTag = self->_nextSendTag++;
    }

    if (!udpSocket) {
        NSString *errMsg = [NSString stringWithFormat:@"Socket %@ not found for sending.", socketId];
        UDP_ERROR(@"[GCD] %@", errMsg);
        reject(UDP_ERR_SOCKET_NOT_FOUND, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
        return;
    }

    // Decode base64
    NSData *dataToSend = [[NSData alloc] initWithBase64EncodedString:base64Data options:0];
    if (!dataToSend) {
        NSString *errMsg = @"Failed to decode base64Data string";
        UDP_ERROR(@"[GCD] %@", errMsg);
        reject(UDP_ERR_INVALID_BASE64, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
        return;
    }

    // Store promise blocks to resolve/reject later in delegate callbacks
    @synchronized(self) {
        self->_pendingSendPromises[@(currentSendTag)] = @{ @"resolve": [resolve copy],
                                                          @"reject": [reject copy],
                                                          @"socketId": [sockIdNum copy] };
    }

    // Timeout option
    NSTimeInterval timeout = -1; // no timeout
    if (options && options[@"timeout"]) {
        timeout = [options[@"timeout"] doubleValue];
    }

    UDP_LOG(@"[GCD] Socket %@: Sending %lu bytes to %@:%@ with tag %ld", sockIdNum, (unsigned long)dataToSend.length, address, port, currentSendTag);

    [udpSocket sendData:dataToSend toHost:address port:[port unsignedShortValue] withTimeout:timeout tag:currentSendTag];
}

// Required by UDPModuleSpec.mm to create SharedBufferHostObject for JS
RCT_EXPORT_METHOD(createSharedArrayBuffer:(NSNumber *)size
                                  resolve:(RCTPromiseResolveBlock)resolve
                                   reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] createSharedArrayBuffer called with size: %@", size);
  if (!size || [size unsignedIntegerValue] == 0) {
    NSString *errMsg = @"Buffer size must be greater than 0.";
    UDP_ERROR(@"[GCD] %@", errMsg);
    reject(UDP_ERR_INVALID_ARGUMENTS, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
    return;
  }
  @try {
    NSNumber *newBufferId;
    @synchronized(self) {
        newBufferId = @(self->_nextBufferId++);
        NSMutableData *buffer = [NSMutableData dataWithLength:[size unsignedIntegerValue]];
        if (!buffer) {
            NSString *errMsg = [NSString stringWithFormat:@"Failed to allocate NSMutableData of size %@", size];
            UDP_ERROR(@"[GCD] %@", errMsg);
            reject(UDP_ERR_INTERNAL_EXCEPTION, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:500 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
            return;
        }
        self->_buffers[newBufferId] = buffer;
        self->_bufferStatus[newBufferId] = UDPBufferStatusInUseByJS; // Mark as in use by JS immediately
    }
    UDP_LOG(@"[GCD] Allocated new buffer %@ with size %@ for SharedArrayBuffer a.k.a SharedBufferHostObject", newBufferId, size);
    resolve(newBufferId); // JSI layer will wrap this ID in a SharedBufferHostObject

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in createSharedArrayBuffer: %@", exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

RCT_EXPORT_METHOD(releaseSharedArrayBuffer:(NSNumber *)bufferId
                                  resolve:(RCTPromiseResolveBlock)resolve
                                   reject:(RCTPromiseRejectBlock)reject) {
    UDP_LOG(@"[GCD] JS calling releaseSharedArrayBuffer for ID: %@", bufferId);
    if (!bufferId) {
        NSString *errMsg = @"Buffer ID cannot be null for releaseSharedArrayBuffer.";
        UDP_ERROR(@"[GCD] %@", errMsg);
        reject(UDP_ERR_INVALID_ARGUMENTS, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
        return;
    }

    BOOL bufferFoundAndActive = NO;
    @synchronized(self) {
        if (self->_buffers[bufferId] && [self->_bufferStatus[bufferId] isEqualToNumber:UDPBufferStatusInUseByJS]) {
            bufferFoundAndActive = YES;
            self->_bufferStatus[bufferId] = UDPBufferStatusReleased; // Mark as no longer actively used by JS logic
        }
    }

    if (bufferFoundAndActive) {
        UDP_LOG(@"[GCD] Buffer ID %@ marked as released by JS. Actual data removal via JSI finalizer or if re-allocated.", bufferId);
        resolve(bufferId);
    } else {
        NSString *errMsg = [NSString stringWithFormat:@"Buffer with ID %@ not found or already marked as released by JS.", bufferId];
        UDP_ERROR(@"[GCD] %@", errMsg);
        reject(UDP_ERR_INVALID_ARGUMENTS, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
    }
}

// Send data from an ArrayBuffer directly
RCT_EXPORT_METHOD(sendFromArrayBuffer:(NSString *)socketId // <-- Changed from NSNumber* to NSString*
                       bufferId:(NSNumber *)bufferId
                             offset:(NSNumber *)offset
                             length:(NSNumber *)length
                               port:(NSNumber *)port
                            address:(NSString *)address
                            options:(nullable NSDictionary *)options // <-- ADDED THIS PARAMETER
                            resolve:(RCTPromiseResolveBlock)resolve
                             reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to send from array buffer. Socket: %@, Buffer: %@, Offset: %@, Length: %@, To: %@:%@", 
          socketId, bufferId, offset, length, address, port);
  
  // Convert NSString* socketId to NSNumber* for internal use with _asyncSockets
  NSNumber *socketIdNum = @([socketId integerValue]);

  @try {
    GCDAsyncUdpSocket *udpSocket;
    NSMutableData *buffer;
    long currentSendTag;

    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketIdNum];
        buffer = self->_buffers[bufferId];
        currentSendTag = self->_nextSendTag++;
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for sending.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    if (!buffer) {
      NSString *errorMsg = [NSString stringWithFormat:@"Buffer %@ not found for sending.", bufferId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_INVALID_ARGUMENTS, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    NSUInteger bufferOffset = [offset unsignedIntegerValue];
    NSUInteger dataLength = [length unsignedIntegerValue];
    
    if (bufferOffset + dataLength > buffer.length) {
      NSString *errorMsg = [NSString stringWithFormat:@"Offset (%@) + length (%@) exceeds buffer %@ size (%lu).", offset, length, bufferId, (unsigned long)buffer.length];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_INVALID_ARGUMENTS, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    const void *dataPtr = (const char *)buffer.bytes + bufferOffset;
    NSData *dataToSend = [NSData dataWithBytesNoCopy:(void*)dataPtr length:dataLength freeWhenDone:NO];
    
    @synchronized(self) {
        self->_pendingSendPromises[@(currentSendTag)] = @{
            @"resolve": [resolve copy],
            @"reject": [reject copy],
            @"socketId": [socketIdNum copy]
        };
    }
    
    UDP_LOG(@"[GCD] Socket %@: Sending %lu bytes from buffer %@ (offset %lu) to %@:%@ with tag %ld", 
            socketId, (unsigned long)dataLength, bufferId, (unsigned long)bufferOffset, address, port, currentSendTag);

    [udpSocket sendData:dataToSend toHost:address port:[port unsignedShortValue] withTimeout:-1 tag:currentSendTag];
    // Promise will be resolved/rejected in the delegate callbacks.

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception sending from array buffer on socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// Bind a socket to a specific port and address
RCT_EXPORT_METHOD(bind:(NSNumber *)socketId
               port:(NSNumber *)port
            address:(NSString *)address
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to bind socket %@ to %@:%@", socketId, address, port);
  @try {
    NSNumber *socketIdNum = socketId;
    GCDAsyncUdpSocket *udpSocket;
    __block BOOL ipv6Enabled = NO;
    NSString *interfaceToBind = address; // Default to using the provided address

    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketIdNum];
        NSDictionary *socketInfoDict = self->_socketInfo[socketIdNum];
        if (socketInfoDict && socketInfoDict[@"options"][@"ipv6"] && [socketInfoDict[@"options"][@"ipv6"] boolValue]) {
            ipv6Enabled = YES;
        }
    }

    if (!udpSocket) {
      NSString *errMsg = [NSString stringWithFormat:@"UDP Socket %@ not found for bind.", socketId];
      UDP_ERROR(@"[GCD] %@", errMsg);
      if (reject) { // Ensure reject is not nil
          reject(UDP_ERR_SOCKET_NOT_FOUND, errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
      }
      return;
    }

    @try {
      NSError *bindError = nil;

      // If address is "0.0.0.0" (IPv4 any) or "::" (IPv6 any), pass nil to bind to all interfaces
      if (interfaceToBind) { // Only check if interfaceToBind is not already nil
          if (([interfaceToBind isEqualToString:@"0.0.0.0"] && !ipv6Enabled) || ([interfaceToBind isEqualToString:@"::"] && ipv6Enabled)) {
              UDP_LOG(@"[GCD] Binding socket %@ to any interface ('%@'), setting interface to nil for GCDAsyncUdpSocket", socketIdNum, interfaceToBind);
              interfaceToBind = nil;
          }
      } else {
          // This case implies address was nil initially. If we want to default to "any" interface.
          UDP_LOG(@"[GCD] Binding socket %@ with nil address, defaulting to any interface (nil for GCDAsyncUdpSocket)", socketIdNum);
          // interfaceToBind is already nil
      }
      
      BOOL success = [udpSocket bindToPort:[port unsignedShortValue] interface:interfaceToBind error:&bindError];
      if (!success || bindError) {
        NSString *errMsg = [NSString stringWithFormat:@"Failed to bind socket %@ to %@:%@. Error: %@ (Code: %ld, Domain: %@)", socketId, address, port, [bindError localizedDescription], (long)[bindError code], [bindError domain]];
        UDP_ERROR(@"[GCD] %@", errMsg);
        if (reject) { // Ensure reject is not nil
            // Create a more detailed error object for JS
            NSDictionary *userInfo = @{
                NSLocalizedDescriptionKey: errMsg,
                @"nativeErrorCode": @([bindError code]),
                @"nativeErrorDomain": [bindError domain] ?: @"UnknownDomain",
                @"nativeErrorMessage": [bindError localizedDescription] ?: @"N/A"
            };
            NSError *jsError = [NSError errorWithDomain:@"UDPDirectModule.BindError" code:[bindError code] userInfo:userInfo];
            reject(UDP_ERR_BIND_FAILED, errMsg, jsError);
        }
        return;
      }

      // Update socket info with local address and port
      @synchronized(self) {
          self->_socketStatus[socketIdNum] = UDPSocketStatusBound;
          // Update socketInfo with actual bound host/port if needed, though GCDAsyncUdpSocket handles this internally
          NSMutableDictionary *info = [self->_socketInfo[socketIdNum] mutableCopy] ?: [NSMutableDictionary dictionary];
          info[@"boundAddress"] = [udpSocket localHost] ?: (interfaceToBind ?: (ipv6Enabled ? @"::" : @"0.0.0.0"));
          info[@"boundPort"] = @([udpSocket localPort]);
          self->_socketInfo[socketIdNum] = info;
      }
      
      UDP_LOG(@"[GCD] Socket %@ bound to %@:%hu (Local: %@:%hu)",
              socketIdNum,
              interfaceToBind ?: (ipv6Enabled ? @"::" : @"0.0.0.0"),
              [port unsignedShortValue],
              [udpSocket localHost_IPv4] ?: ([udpSocket localHost_IPv6] ?: @"unknown"), [udpSocket localPort]);
      
      // Start receiving **after** a successful bind
      NSError *receiveErr = nil;
      if (![udpSocket beginReceiving:&receiveErr]) {
          UDP_ERROR(@"[GCD] Socket %@: Failed to beginReceiving after bind: %@", socketIdNum, receiveErr.localizedDescription);
          @synchronized(self) {
              self->_socketStatus[socketIdNum] = UDPSocketStatusError;
          }
          // We can still resolve the bind, but emit an error event so JS can decide next steps
          [self sendUDPErrorEvent:UDP_ERR_BEGIN_RECEIVE_FAILED socketId:socketIdNum error:receiveErr];
      } else {
          UDP_LOG(@"[GCD] Socket %@ now listening for datagrams", socketIdNum);
      }

      // Enable broadcast flag if requested earlier via options (stored in socketInfo)
      NSDictionary *origOptions = nil;
      @synchronized(self) { origOptions = self->_socketInfo[socketIdNum][@"options"]; }
      if (origOptions && [origOptions[@"broadcast"] boolValue]) {
          [udpSocket enableBroadcast:YES error:nil];
          UDP_LOG(@"[GCD] Socket %@ broadcast flag enabled after bind", socketIdNum);
      }

      resolve(@{
          @"socketId": socketIdNum,
          @"boundToAddress": [udpSocket localHost] ?: (interfaceToBind ?: (ipv6Enabled ? @"::" : @"0.0.0.0")),
          @"boundToPort": @([udpSocket localPort])
      });

    } @catch (NSException *exception) {
      NSString *errorMsg = [NSString stringWithFormat:@"Exception in bind for socket %@: %@", socketId, exception.reason];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      // Update socket status to error before rejecting
      @synchronized(self) {
          // Ensure socketId is valid before trying to update status in _socketStatus
          if (socketId && self->_socketStatus[socketId]) {
               self->_socketStatus[socketId] = UDPSocketStatusError;
          }
      }
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: exception.reason}]);
    }
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception in bind for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    // Update socket status to error before rejecting
    @synchronized(self) {
        // Ensure socketId is valid before trying to update status in _socketStatus
        if (socketId && self->_socketStatus[socketId]) {
             self->_socketStatus[socketId] = UDPSocketStatusError;
        }
    }
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: exception.reason}]);
  }
}

// Join a multicast group
RCT_EXPORT_METHOD(joinMulticastGroup:(NSNumber *)socketId
                         address:(NSString *)address
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to join multicast group %@ for socket %@", address, socketId);
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for joining multicast group.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    // Ensure the address is valid
    if (!address || [address length] == 0) {
        NSString *errorMsg = @"Multicast address cannot be null or empty.";
        UDP_ERROR(@"[GCD] %@ for socket %@", errorMsg, socketId);
        reject(UDP_ERR_INVALID_ARGUMENTS, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
        return;
    }

    NSError *error = nil;
    // TODO: Consider exposing the onInterface parameter if needed by JS API in the future.
    if (![udpSocket joinMulticastGroup:address error:&error]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to join multicast group %@ for socket %@: %@", address, socketId, error.localizedDescription];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_INTERNAL_EXCEPTION, error.localizedDescription, error);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ successfully joined multicast group %@", socketId, address);
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception joining multicast group %@ for socket %@: %@", address, socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// Leave a multicast group
RCT_EXPORT_METHOD(leaveMulticastGroup:(NSNumber *)socketId
                          address:(NSString *)address
                          resolve:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to leave multicast group %@ for socket %@", address, socketId);
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for leaving multicast group.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    if (!address || [address length] == 0) {
        NSString *errorMsg = @"Multicast address cannot be null or empty.";
        UDP_ERROR(@"[GCD] %@ for socket %@", errorMsg, socketId);
        reject(UDP_ERR_INVALID_ARGUMENTS, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:400 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
        return;
    }

    NSError *error = nil;
    // TODO: Consider exposing the onInterface parameter if needed by JS API in the future.
    if (![udpSocket leaveMulticastGroup:address error:&error]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to leave multicast group %@ for socket %@: %@", address, socketId, error.localizedDescription];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_INTERNAL_EXCEPTION, error.localizedDescription, error);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ successfully left multicast group %@", socketId, address);
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception leaving multicast group %@ for socket %@: %@", address, socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// Set broadcast option
RCT_EXPORT_METHOD(setBroadcast:(NSNumber *)socketId
                 enable:(BOOL)enable
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to set broadcast to %@ for socket %@", enable ? @"YES" : @"NO", socketId);
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for setting broadcast option.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }

    NSError *error = nil;
    if (![udpSocket enableBroadcast:enable error:&error]) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set broadcast option to %@ for socket %@: %@", enable ? @"YES" : @"NO", socketId, error.localizedDescription];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_INTERNAL_EXCEPTION, error.localizedDescription, error);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ broadcast option successfully set to %@", socketId, enable ? @"YES" : @"NO");
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception setting broadcast option for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// Set unicast TTL
RCT_EXPORT_METHOD(setTTL:(NSNumber *)socketId
                  ttl:(double)ttl // <-- Changed from NSNumber* to double
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Attempting to set TTL to %f for socket %@", ttl, socketId);
  GCDAsyncUdpSocket *socket = [_asyncSockets objectForKey:socketId];
  @try {
    if (!socket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for setting TTL.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }

    // GCDAsyncUdpSocket does not expose a setTTL convenience. We use setsockopt on the underlying BSD socket.
    int ttlValue = (int)ttl; // <-- Corrected: cast double to int
    int fd4 = [socket socket4FD];
    int fd6 = [socket socket6FD];
    BOOL ttlSetSuccess = YES;
    int errCode = 0;
    if (fd4 != -1) {
      if (setsockopt(fd4, IPPROTO_IP, IP_TTL, &ttlValue, sizeof(ttlValue)) < 0) {
        errCode = errno;
        ttlSetSuccess = NO;
      }
    }
    if (fd6 != -1) {
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_UNICAST_HOPS, &ttlValue, sizeof(ttlValue)) < 0) {
        errCode = errno;
        ttlSetSuccess = NO;
      }
    }

    if (!ttlSetSuccess) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set TTL to %f for socket %@ (errno %d)", ttl, socketId, errCode];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }

    UDP_LOG(@"[GCD] Socket %@ TTL successfully set to %@", socketId, @(ttl));
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception setting TTL for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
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
      reject(UDP_ERR_INVALID_ARGUMENTS, [NSString stringWithFormat:@"Buffer %@ not found", bufferId], nil);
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
      reject(UDP_ERR_INVALID_ARGUMENTS, @"Data must be a string, NSData, or byte array", nil);
      return;
    }
    
    // Validate offset and length
    if (bufferOffset + dataToWrite.length > buffer.length) {
      reject(UDP_ERR_INVALID_ARGUMENTS, @"Data would overflow buffer", nil);
      return;
    }
    
    // Write the data to the buffer
    [buffer replaceBytesInRange:NSMakeRange(bufferOffset, dataToWrite.length) withBytes:dataToWrite.bytes];
    
    // Resolve with bytes written
    resolve(@(dataToWrite.length));
  } @catch (NSException *exception) {
    reject(UDP_ERR_INTERNAL_EXCEPTION, exception.reason, nil);
  }
}

// Get diagnostic information
RCT_EXPORT_METHOD(getDiagnostics:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] Getting diagnostics");
  @try {
    NSMutableDictionary *diagnostics = [NSMutableDictionary dictionary];
    
    // Buffer information
    NSMutableArray *bufferDetails = [NSMutableArray array];
    @synchronized(self) { // Synchronize access to _buffers and _bufferStatus
        for (NSNumber *bufferId in self->_buffers) {
            NSMutableData *buffer = self->_buffers[bufferId];
            NSNumber *statusNum = self->_bufferStatus[bufferId];
            NSString *statusStr = statusNum ? ([statusNum isEqualToNumber:UDPBufferStatusInUseByJS] ? @"inUse" : @"available") : @"unknown";
            [bufferDetails addObject:@{
                @"id": bufferId,
                @"size": @(buffer.length),
                @"status": statusStr
            }];
        }
    }
    diagnostics[@"buffers"] = bufferDetails;
    
    // Socket information
    NSMutableArray *socketDetails = [NSMutableArray array];
    @synchronized(self) { // Synchronize access to _asyncSockets and _socketInfo, _socketStatus
        NSArray *allSocketIds = [self->_asyncSockets allKeys];
        for (NSNumber *socketId in allSocketIds) {
            GCDAsyncUdpSocket *udpSocket = nil;
            NSDictionary *sInfo = nil;
            NSNumber *sStatusNumber = nil; // Read as NSNumber first
            NSString *sStatusString = @"unknown"; // Default string status

            @synchronized(self) {
                udpSocket = self->_asyncSockets[socketId];
                sInfo = self->_socketInfo[socketId] ?: @{};
                sStatusNumber = self->_socketStatus[socketId]; // Get the NSNumber status
            }
            
            if (sStatusNumber) {
                sStatusString = [self stringForSocketStatus:sStatusNumber]; // Convert to string
            }

            NSMutableDictionary *details = [NSMutableDictionary dictionaryWithDictionary:@{
                @"id": socketId,
                @"status": sStatusString, // Use the converted string status
                @"info": sInfo
            }];

            if (udpSocket) {
                details[@"isIPv6"] = @(udpSocket.isIPv6);
                details[@"isClosed"] = @(udpSocket.isClosed);
                details[@"localHost"] = [udpSocket localHost_IPv4] ?: ([udpSocket localHost_IPv6] ?: @"unknown");
                details[@"localPort"] = @([udpSocket localPort]);
                details[@"connectedHost"] = [udpSocket connectedHost] ?: [NSNull null];
                details[@"connectedPort"] = @([udpSocket connectedPort]);
            }

            [socketDetails addObject:details];
        }
    }
    diagnostics[@"sockets"] = socketDetails;
    
    // Module info
    @synchronized(self) { // Synchronize access to these properties
        diagnostics[@"hasListeners"] = @(self->_hasListeners);
        diagnostics[@"nextBufferId"] = @(self->_nextBufferId);
        diagnostics[@"nextSocketId"] = @(self->_nextSocketId);
        diagnostics[@"nextSendTag"] = @(self->_nextSendTag);
        diagnostics[@"pendingSendPromisesCount"] = @(self->_pendingSendPromises.count);
    }
    diagnostics[@"totalBufferMemoryUsed"] = @([self calculateTotalBufferMemory]); // This method is already synchronized
    
    resolve(diagnostics);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception getting diagnostics: %@", exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" 
                                           code:-1 
                                       userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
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
  UDP_LOG(@"[GCD] UDPDirectModule dealloc starting cleanup...");
  @synchronized(self) {
    for (NSNumber *socketId in [self->_asyncSockets allKeys]) {
      GCDAsyncUdpSocket *udpSocket = self->_asyncSockets[socketId];
      if (udpSocket) {
        UDP_LOG(@"[GCD] Dealloc: Closing socket %@", socketId);
        [udpSocket close]; 
      }
    }
    [self->_asyncSockets removeAllObjects];
    [self->_socketStatus removeAllObjects];
    [self->_socketInfo removeAllObjects];
    
    [self->_buffers removeAllObjects];
    [self->_bufferStatus removeAllObjects];

    // Reject any pending send promises
    for (NSNumber *tag in [self->_pendingSendPromises allKeys]) {
        NSDictionary *promiseBlocks = self->_pendingSendPromises[tag];
        RCTPromiseRejectBlock reject = promiseBlocks[@"reject"];
        if (reject) {
            NSString *errMsg = [NSString stringWithFormat:@"UDPModule deallocated while send (tag %@) was pending.", tag];
            NSError *deallocError = [NSError errorWithDomain:@"UDPDirectModule" code:-100 userInfo:@{NSLocalizedDescriptionKey: errMsg}];
            reject(UDP_ERR_SOCKET_CLOSED, errMsg, deallocError);
            UDP_LOG(@"[GCD] Dealloc: Rejected pending send for tag %@", tag);
        }
    }
    [self->_pendingSendPromises removeAllObjects];
  }
  UDP_LOG(@"[GCD] UDPDirectModule dealloc - cleaned up resources.");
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

// Notification from JSI that a zero-copy ArrayBuffer view has been finalized.
- (void)jsDidReleaseBufferId:(NSNumber *)bufferId {
  if (!bufferId) return;
  UDP_LOG(@"jsDidReleaseBufferId called for bufferId: %@ by JSI/HostObject finalizer", bufferId);
  @synchronized(self) {
    if (_buffers[bufferId]) {
      // Only remove if it was in use by JS or ready for JS (in case of race condition with closeSocket)
      NSNumber *currentStatus = _bufferStatus[bufferId];
      if ([currentStatus isEqualToNumber:UDPBufferStatusInUseByJS] || [currentStatus isEqualToNumber:UDPBufferStatusReadyForJSAccess]) {
        [_buffers removeObjectForKey:bufferId];
        _bufferStatus[bufferId] = UDPBufferStatusReleased;
        UDP_LOG(@"Buffer %@ released and removed.", bufferId);
      } else {
         UDP_LOG(@"Buffer %@ was not InUseByJS or ReadyForJSAccess (current status: %@), not removing. Might be released by native path or already released.", bufferId, currentStatus);
      }
    } else {
      UDP_LOG(@"Buffer %@ already removed or never existed.", bufferId);
    }
  }
}

// This method is called by JS to initiate getting a HostObject for a buffer ID
// that was previously emitted by didReceiveZeroCopyUDPData.
- (void)getReceivedDataBuffer:(NSNumber *)bufferId
                        resolve:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"Attempting to get received data buffer for ID: %@", bufferId);
  if (!bufferId) {
    reject(UDP_ERR_INVALID_ARGUMENTS, @"Buffer ID cannot be null.", nil);
    return;
  }

  @synchronized(_buffers) {
    @synchronized(_bufferStatus) {
      // Buffer must exist and be in the ReadyForJSAccess state
      if (_buffers[bufferId] && [_bufferStatus[bufferId] isEqualToNumber:UDPBufferStatusReadyForJSAccess]) {
        UDP_LOG(@"Buffer ID %@ found and is ReadyForJSAccess. Resolving with ID for JSI layer.", bufferId);
        resolve(bufferId); // Resolve with the bufferId, C++ layer will create HostObject & call jsDidAcquire
      } else {
        NSString *currentStatusStr = _bufferStatus[bufferId] ? [_bufferStatus[bufferId] stringValue] : @"null_or_missing";
        NSString *errMsg = [NSString stringWithFormat:@"Buffer ID %@ not found, not ready for access, or already acquired. Current status: %@", bufferId, currentStatusStr];
        UDP_ERROR(@"%@", errMsg);
        reject(UDP_ERR_INVALID_ARGUMENTS, errMsg, nil);
      }
    }
  }
}

// Dummy ObjC implementation for getSharedBufferObject. The actual logic is in the C++ HostFunction.
- (void)getSharedBufferObject:(NSNumber *)bufferId
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
    // This Objective-C method is primarily here to satisfy the TurboModule system's need for a selector.
    // The actual creation of the SharedBufferHostObject and promise resolution/rejection
    // will happen in the corresponding C++ host function (__hostFunction_UDPDirectModuleSpec_getSharedBufferObject)
    // within UDPModuleSpec.mm. That C++ function will directly construct the HostObject.
    // Therefore, this ObjC implementation can be minimal or even log an error if called unexpectedly.
    UDP_ERROR(@"getSharedBufferObject (Objective-C) was called unexpectedly. This should be handled by C++ JSI layer. Buffer ID: %@", bufferId);
    reject(UDP_ERR_INTERNAL_EXCEPTION, 
           @"getSharedBufferObject ObjC method called directly, C++ JSI layer should handle this.", 
           [NSError errorWithDomain:@"UDPDirectModule" code:-1000 userInfo:nil]);
}

#pragma mark - GCDAsyncUdpSocketDelegate Methods

- (void)udpSocket:(GCDAsyncUdpSocket *)sock didReceiveData:(NSData *)data
      fromAddress:(NSData *)address
withFilterContext:(nullable id)filterContext {
    NSString *senderHost = [GCDAsyncUdpSocket hostFromAddress:address];
    uint16_t senderPort = [GCDAsyncUdpSocket portFromAddress:address];

    NSNumber *socketId = nil;
    @synchronized(_asyncSockets) {
        for (NSNumber *sId in _asyncSockets) {
            if (_asyncSockets[sId] == sock) {
                socketId = sId;
                break;
            }
        }
    }

    if (!socketId) {
        UDP_ERROR(@"Received data on a socket not tracked by UDPDirectModule.");
        return;
    }

    NSNumber *newBufferId = @(-1); // Initialize with an invalid ID
    NSMutableData *mutableData = [data mutableCopy]; // Ensure data is mutable

    @synchronized(_buffers) {
        @synchronized(_bufferStatus) {
            newBufferId = @(_nextBufferId++);
            _buffers[newBufferId] = mutableData;
            _bufferStatus[newBufferId] = UDPBufferStatusReadyForJSAccess; // Mark as ready for JS
            UDP_LOG(@"Stored received data into buffer %@ (size: %lu), status set to ReadyForJSAccess", newBufferId, (unsigned long)[mutableData length]);
        }
    }

    if (_hasListeners) {
        [self sendEventWithName:@"didReceiveZeroCopyUDPData"
                           body:@{
                             @"socketId": socketId,
                             @"bufferId": newBufferId, // Send the ID of the new buffer
                             @"host": senderHost ? senderHost : [NSNull null],
                             @"port": @(senderPort)
                           }];
        // Also emit a generic "message" event for JS listeners
        [self sendEventWithName:@"message"
                           body:@{
                             @"socketId": socketId,
                             @"data": newBufferId, // For now, pass bufferId, JS might need to adapt or we refine this payload
                             @"address": senderHost ? senderHost : [NSNull null],
                             @"port": @(senderPort),
                             @"family": (sock.isIPv6 ? @"IPv6" : @"IPv4") // Add family
                           }];
    }
}

- (void)udpSocket:(GCDAsyncUdpSocket *)sock didNotSendDataWithTag:(long)tag dueToError:(NSError *)error {
    NSNumber *socketId = nil;
    // Find socketId for logging purposes (optional, but good for context)
    // This lookup can be slow if many sockets. For critical path, consider if essential.
    @synchronized(self) { // Synchronize if accessing shared _asyncSockets
        for (NSNumber *key in [self->_asyncSockets allKeys]) {
            if ([self->_asyncSockets objectForKey:key] == sock) {
                socketId = key;
              break;
          }
        }
    }
    UDP_ERROR(@"[GCD] Socket %@ failed to send data with tag %ld. Error: %@", socketId ? socketId : @"<unknown>", tag, error.localizedDescription);

    NSDictionary *promiseBlocks;
    @synchronized(self) {
        promiseBlocks = self->_pendingSendPromises[@(tag)];
        if (promiseBlocks) {
            [self->_pendingSendPromises removeObjectForKey:@(tag)];
        }
    }

    if (promiseBlocks) {
        RCTPromiseRejectBlock reject = promiseBlocks[@"reject"];
        if (reject) {
            NSString *errorCode = [NSString stringWithFormat:@"send_failed_tag_%ld", tag];
            // Use the original error object from GCDAsyncUdpSocket
            reject(errorCode, error.localizedDescription, error); 
            UDP_LOG(@"[GCD] Rejected promise for send tag %ld.", tag);
        } else {
            UDP_ERROR(@"[GCD] No reject block found for send tag %ld.", tag);
        }
    } else {
        UDP_LOG(@"[GCD] No promise blocks found for failed send tag %ld. Might have been already handled or not a promise-based send.", tag);
    }
    
    // Keep sending an event to JS about the failure, separate from promise, if desired
    if (socketId) {
      [self sendUDPErrorEvent:UDP_ERR_SEND_FAILED socketId:socketId error:error];
    }
}

- (void)udpSocket:(GCDAsyncUdpSocket *)sock didSendDataWithTag:(long)tag {
    NSNumber *socketId = nil;
     @synchronized(self) { // Synchronize if accessing shared _asyncSockets
        for (NSNumber *key in [self->_asyncSockets allKeys]) {
            if ([self->_asyncSockets objectForKey:key] == sock) {
                socketId = key;
                break;
            }
        }
    }
    UDP_LOG(@"[GCD] Socket %@ successfully sent data with tag %ld", socketId ? socketId : @"<unknown>", tag);

    NSDictionary *promiseBlocks;
    @synchronized(self) {
        promiseBlocks = self->_pendingSendPromises[@(tag)];
        if (promiseBlocks) {
            [self->_pendingSendPromises removeObjectForKey:@(tag)];
        }
    }

    if (promiseBlocks) {
        RCTPromiseResolveBlock resolve = promiseBlocks[@"resolve"];
        if (resolve) {
            // Resolve with the tag, or a dictionary like @{@"tag": @(tag), @"bytesSent": @(someValueIfAvailable)}
            // GCDAsyncUdpSocket doesn't provide bytesSent in this callback. Tag is the main identifier.
            resolve(@{@"tag": @(tag)}); 
            UDP_LOG(@"[GCD] Resolved promise for send tag %ld.", tag);
        } else {
            UDP_ERROR(@"[GCD] No resolve block found for send tag %ld.", tag);
        }
    } else {
        UDP_LOG(@"[GCD] No promise blocks found for successful send tag %ld. Might have been already handled or not a promise-based send.", tag);
    }
}

- (void)udpSocketDidClose:(GCDAsyncUdpSocket *)sock withError:(NSError *)error {
    NSNumber *sockId = nil;
    // Find the socket ID for this GCDAsyncUdpSocket instance
    // This is important because the delegate method only gives us the socket object
    @synchronized(self) {
        for (NSNumber *currentId in [self->_asyncSockets allKeys]) {
            if (self->_asyncSockets[currentId] == sock) {
                sockId = currentId;
                break;
            }
        }
    }

    if (!sockId) {
      UDP_ERROR(@"[GCD] udpSocketDidClose called for an unknown socket instance.");
      return; // Should not happen if all sockets are managed correctly
    }

    @synchronized(self) {
        UDP_LOG(@"[GCD] Socket %@ did close. Error: %@", sockId, (error ? error.localizedDescription : @"No error"));
        [self->_asyncSockets removeObjectForKey:sockId];
        [self->_socketInfo removeObjectForKey:sockId]; // Also remove associated info
        
        NSMutableDictionary *closeEventBody = [NSMutableDictionary dictionary];
        closeEventBody[@"socketId"] = sockId;

        if (error) {
            self->_socketStatus[sockId] = UDPSocketStatusError;
            [self sendUDPErrorEvent:UDP_ERR_SOCKET_CLOSED socketId:sockId error:error]; // This already sends 'directError' and 'error'
            closeEventBody[@"error"] = @{
                @"code": @(error.code),
                @"message": error.localizedDescription
            };
        } else {
            self->_socketStatus[sockId] = UDPSocketStatusClosed;
            // Optionally send a status event for clean closure
            // [self sendUDPEvent:@{@"type": @"status", @"status": @"closed", @"socketId": sockId} forSocketId:sockId];
        }

        // Emit the generic "close" event
        if (_hasListeners) {
            [self sendEventWithName:@"close" body:closeEventBody];
        }

        // Reject any pending send promises for this socket
        NSDictionary *promiseBlocks = self->_pendingSendPromises[sockId];
        if (promiseBlocks) {
            [self->_pendingSendPromises removeObjectForKey:sockId];
        }
    }
}

// Implementation for isBufferReadyForJSAccess
- (BOOL)isBufferReadyForJSAccess:(NSNumber *)bufferId {
  if (!bufferId) {
    return NO;
  }
  @synchronized(_buffers) {
    @synchronized(_bufferStatus) {
      NSMutableData *buffer = _buffers[bufferId];
      NSNumber *status = _bufferStatus[bufferId];
      // Buffer must exist and its status must be ReadyForJSAccess
      if (buffer && status && [status isEqualToNumber:UDPBufferStatusReadyForJSAccess]) {
        return YES;
      }
      return NO;
    }
  }
}

/**
 * Called by JSI layer *after* a SharedBufferHostObject for a received buffer is successfully created 
 * and is about to be returned to JavaScript.
 * This transitions the buffer's state from ReadyForJSAccess to InUseByJS.
 */
- (void)jsDidAcquireReceivedBuffer:(NSNumber *)bufferId {
  if (!bufferId) return;
  @synchronized(_bufferStatus) {
    NSNumber *currentStatus = _bufferStatus[bufferId];
    if (currentStatus && [currentStatus isEqualToNumber:UDPBufferStatusReadyForJSAccess]) {
      _bufferStatus[bufferId] = UDPBufferStatusInUseByJS;
      UDP_LOG(@"Buffer %@ transitioned to InUseByJS", bufferId);
    } else {
      UDP_ERROR(@"jsDidAcquireReceivedBuffer: Buffer %@ was not in ReadyForJSAccess state. Current: %@", bufferId, currentStatus);
    }
  }
}

// Close **all** sockets
RCT_EXPORT_METHOD(closeAllSockets:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject) {
  UDP_LOG(@"[GCD] closeAllSockets invoked from JS");
  int closedCount = 0;
  @try {
    @synchronized(self) {
      // Store keys to iterate over, as we are modifying the dictionary
      NSArray *allSocketIds = [self->_asyncSockets allKeys];
      for (NSNumber *sockId in allSocketIds) { 
        GCDAsyncUdpSocket *udpSocket = self->_asyncSockets[sockId];
        if (udpSocket && !udpSocket.isClosed) {
          [udpSocket close];
          closedCount++; // Increment if close was actually called
        }
        // Mark status and cleanup maps
        self->_socketStatus[sockId] = UDPSocketStatusClosed;
      }
      [self->_asyncSockets removeAllObjects];
      [self->_socketInfo removeAllObjects];
    }
    resolve(@(closedCount)); // Resolve with the count of closed sockets
  } @catch (NSException *exception) {
    NSString *errMsg = [NSString stringWithFormat:@"Exception in closeAllSockets: %@", exception.reason];
    UDP_ERROR(@"[GCD] %@", errMsg);
    NSError *err = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errMsg}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errMsg, err);
  }
}

// Added Method Implementations

- (NSArray<NSString *> *)getLocalIPAddresses {
  UDP_LOG(@"[GCD] getLocalIPAddresses called");
  NSMutableArray *ipAddresses = [NSMutableArray array];
  struct ifaddrs *interfaces = NULL;
  struct ifaddrs *temp_addr = NULL;
  int success = 0;

  // retrieve the current interfaces - returns 0 on success
  success = getifaddrs(&interfaces);
  if (success == 0) {
    // Loop through linked list of interfaces
    temp_addr = interfaces;
    while(temp_addr != NULL) {
      if(temp_addr->ifa_addr->sa_family == AF_INET) { // Check for IPv4
        // Get NSString from C String
        NSString *address = [NSString stringWithUTF8String:inet_ntoa(((struct sockaddr_in *)temp_addr->ifa_addr)->sin_addr)];
        if (address && ![address isEqualToString:@"0.0.0.0"] && ![address isEqualToString:@"127.0.0.1"]) {
            [ipAddresses addObject:address];
        }
      } else if (temp_addr->ifa_addr->sa_family == AF_INET6) { // Check for IPv6
        // Get NSString from C String
        char addrBuf[INET6_ADDRSTRLEN];
        const char* str = inet_ntop(AF_INET6, &(((struct sockaddr_in6 *)temp_addr->ifa_addr)->sin6_addr), addrBuf, INET6_ADDRSTRLEN);
        if (str) {
            NSString *address = [NSString stringWithUTF8String:str];
            // Filter out loopback and link-local addresses if needed, e.g. !([address hasPrefix:@"fe80:"])
            // For now, adding all non-nil IPv6
            if (address && ![address isEqualToString:@"::1"] && !([address rangeOfString:@"%"].location != NSNotFound) ) { // Exclude loopback and scoped addresses
                 [ipAddresses addObject:address];
            }
        }
      }
      temp_addr = temp_addr->ifa_next;
    }
  }
  // Free memory
  freeifaddrs(interfaces);
  UDP_LOG(@"[GCD] Found IP Addresses: %@", ipAddresses);
  return ipAddresses;
}

- (NSDictionary *)address:(NSNumber *)socketId {
  UDP_LOG(@"[GCD] address called for socket ID: %@", socketId);
  if (!socketId) {
    UDP_ERROR(@"[GCD] address: socketId is nil");
    return nil;
  }
  @synchronized(self) {
    GCDAsyncUdpSocket *udpSocket = self->_asyncSockets[socketId];
    if (udpSocket) {
      NSString *localHost = [udpSocket localHost_IPv4] ?: [udpSocket localHost_IPv6];
      uint16_t localPort = [udpSocket localPort];
      if (localHost) {
        return @{
          @"address": localHost,
          @"port": @(localPort),
          @"family": ([udpSocket isIPv6] ? @"IPv6" : @"IPv4")
        };
      } else {
        // Socket might exist but not be bound yet
        NSDictionary *sockInfo = self->_socketInfo[socketId];
        if (sockInfo && sockInfo[@"boundAddress"] && sockInfo[@"boundPort"]) {
            return @{
                @"address": sockInfo[@"boundAddress"],
                @"port": sockInfo[@"boundPort"],
                @"family": ([udpSocket isIPv6] ? @"IPv6" : @"IPv4") // or derive from options if not bound
            };
        }
        UDP_LOG(@"[GCD] address: Socket %@ found but not bound or local address unavailable.", socketId);
        return nil;
      }
    } else {
      UDP_ERROR(@"[GCD] address: Socket %@ not found.", socketId);
      return nil;
    }
  }
}

- (void)setMulticastTTL:(NSNumber *)socketId 
                    ttl:(NSNumber *)ttl 
                resolve:(RCTPromiseResolveBlock)resolve 
                 reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] Attempting to set Multicast TTL to %@ for socket %@", ttl, socketId);
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for setting Multicast TTL.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }

    int ttlValue = [ttl intValue];
    int fd4 = [udpSocket socket4FD];
    int fd6 = [udpSocket socket6FD];
    BOOL success = YES;
    int errCode = 0;

    if (fd4 != -1) {
      if (setsockopt(fd4, IPPROTO_IP, IP_MULTICAST_TTL, &ttlValue, sizeof(ttlValue)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to set IP_MULTICAST_TTL for socket %@ (IPv4 FD: %d): %s", socketId, fd4, strerror(errCode));
      }
    }
    if (fd6 != -1) {
      // For IPv6, IPV6_MULTICAST_HOPS is the equivalent
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_MULTICAST_HOPS, &ttlValue, sizeof(ttlValue)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to set IPV6_MULTICAST_HOPS for socket %@ (IPv6 FD: %d): %s", socketId, fd6, strerror(errCode));
      }
    }
    
    // If neither FD was valid, consider it a failure or an unconfigured socket for this op
    if (fd4 == -1 && fd6 == -1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ has no valid IPv4 or IPv6 file descriptor for setMulticastTTL.", socketId];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
        return;
    }

    if (!success) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set Multicast TTL to %@ for socket %@ (errno %d: %s)", ttl, socketId, errCode, strerror(errCode)];
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }

    UDP_LOG(@"[GCD] Socket %@ Multicast TTL successfully set to %@", socketId, ttl);
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception setting Multicast TTL for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

- (void)setMulticastLoopback:(NSNumber *)socketId 
                        flag:(BOOL)flag 
                     resolve:(RCTPromiseResolveBlock)resolve 
                      reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] Attempting to set Multicast Loopback to %s for socket %@", flag ? "YES" : "NO", socketId);
   @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
        udpSocket = self->_asyncSockets[socketId];
    }

    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for setting Multicast Loopback.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }

    // For setsockopt, loopback is typically u_char (0 or 1) or int
    unsigned char loopbackFlag = flag ? 1 : 0;
    int fd4 = [udpSocket socket4FD];
    int fd6 = [udpSocket socket6FD];
    BOOL success = YES;
    int errCode = 0;

    if (fd4 != -1) {
      if (setsockopt(fd4, IPPROTO_IP, IP_MULTICAST_LOOP, &loopbackFlag, sizeof(loopbackFlag)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to set IP_MULTICAST_LOOP for socket %@ (IPv4 FD: %d): %s", socketId, fd4, strerror(errCode));
      }
    }
    if (fd6 != -1) {
      // For IPv6, IPV6_MULTICAST_LOOP is the equivalent
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_MULTICAST_LOOP, &loopbackFlag, sizeof(loopbackFlag)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to set IPV6_MULTICAST_LOOP for socket %@ (IPv6 FD: %d): %s", socketId, fd6, strerror(errCode));
      }
    }
    
    if (fd4 == -1 && fd6 == -1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ has no valid IPv4 or IPv6 file descriptor for setMulticastLoopback.", socketId];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
        return;
    }

    if (!success) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set Multicast Loopback to %s for socket %@ (errno %d: %s)", flag ? "YES" : "NO", socketId, errCode, strerror(errCode)];
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }

    UDP_LOG(@"[GCD] Socket %@ Multicast Loopback successfully set to %s", socketId, flag ? "YES" : "NO");
    resolve(@YES);

  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception setting Multicast Loopback for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

- (void)forciblyReleasePort:(NSNumber *)port 
                    resolve:(RCTPromiseResolveBlock)resolve 
                     reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] forciblyReleasePort called for port: %@", port);
  unsigned short targetPort = [port unsignedShortValue];
  BOOL socketFoundAndClosed = NO;

  @try {
    @synchronized(self) {
      // Iterate over a copy of keys to avoid issues if _asyncSockets is modified during iteration (by close)
      NSArray *socketIds = [self->_asyncSockets allKeys];
      for (NSNumber *socketId in socketIds) {
        GCDAsyncUdpSocket *udpSocket = self->_asyncSockets[socketId];
        if (udpSocket && ![udpSocket isClosed] && [udpSocket localPort] == targetPort) {
          UDP_LOG(@"[GCD] forciblyReleasePort: Found socket %@ bound to port %@. Closing it.", socketId, port);
          [udpSocket close]; // This will trigger the delegate udpSocketDidClose, which handles cleanup
          // Note: We don't remove from _asyncSockets here directly, udpSocketDidClose handles it.
          socketFoundAndClosed = YES;
          // It's possible multiple sockets are on the same port if SO_REUSEPORT was used,
          // but typically we'd expect one. If we only want to close one, we can break here.
          // For now, let's assume we close all matching ones found.
        }
      }
    }

    if (socketFoundAndClosed) {
      resolve(@{ @"success": @(YES), @"message": [NSString stringWithFormat:@"Socket(s) bound to port %@ were closed.", port] });
    } else {
      resolve(@{ @"success": @(NO), @"message": [NSString stringWithFormat:@"No active socket managed by this module was found bound to port %@.", port] });
    }
  } @catch (NSException *exception) {
    NSString *errMsg = [NSString stringWithFormat:@"Exception in forciblyReleasePort for port %@: %@", port, exception.reason];
    UDP_ERROR(@"[GCD] %@", errMsg);
    reject(@"EXCEPTION_IN_FORCE_RELEASE", errMsg, [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errMsg}]);
  }
}

/**
 * Implementation for getSharedBufferObjectForJSI - allows direct JSI access to buffer
 */
- (id)getSharedBufferObjectForJSI:(NSNumber *)bufferId runtime:(facebook::jsi::Runtime *)runtime {
  if (!bufferId || !runtime) {
    UDP_ERROR(@"[JSI] getSharedBufferObjectForJSI: Invalid parameters (bufferId: %@, runtime: %p)", bufferId, runtime);
    return nil;
  }
  
  @synchronized(self) {
    NSMutableData *buffer = _buffers[bufferId];
    NSNumber *status = _bufferStatus[bufferId];
    
    if (!buffer || !status) {
      UDP_ERROR(@"[JSI] getSharedBufferObjectForJSI: Buffer %@ not found or status missing", bufferId);
      return nil;
    }
    
    // Check if buffer is ready for JS access
    if ([status isEqual:UDPBufferStatusReadyForJSAccess] || [status isEqual:UDPBufferStatusInUseByJS]) {
      // Create SharedBufferHostObject with the buffer
      // Note: This needs to be properly implemented in C++ context
      #ifdef __cplusplus
      try {
        SharedBufferHostObject* hostObject = new SharedBufferHostObject(
          *runtime, 
          self, 
          [bufferId intValue],
          nullptr
        );
        
        // Mark the buffer as in use by JS
        _bufferStatus[bufferId] = UDPBufferStatusInUseByJS;
        
        return (__bridge id)hostObject;
      } catch (const std::exception& e) {
        UDP_ERROR(@"[JSI] getSharedBufferObjectForJSI: Exception creating SharedBufferHostObject: %s", e.what());
        return nil;
      }
      #else
      UDP_ERROR(@"[JSI] getSharedBufferObjectForJSI: C++ context not available");
      return nil;
      #endif
    } else {
      UDP_ERROR(@"[JSI] getSharedBufferObjectForJSI: Buffer %@ not in appropriate state for JS access (status: %@)", bufferId, status);
      return nil;
    }
  }
}

/**
 * Implementation for getSharedBufferObjectAsync - async version of getSharedBufferObjectForJSI
 */
- (void)getSharedBufferObjectAsync:(NSNumber *)bufferId 
                           resolve:(RCTPromiseResolveBlock)resolve 
                            reject:(RCTPromiseRejectBlock)reject 
                           runtime:(facebook::jsi::Runtime *)runtime {
  if (!bufferId || !runtime) {
    NSString *errorMsg = [NSString stringWithFormat:@"Invalid parameters (bufferId: %@, runtime: %p)", bufferId, runtime];
    UDP_ERROR(@"[JSI] getSharedBufferObjectAsync: %@", errorMsg);
    reject(@"INVALID_PARAMS", errorMsg, nil);
    return;
  }
  
  // Dispatch to method queue to ensure thread safety
  dispatch_async(self.methodQueue, ^{
    @synchronized(self) {
      NSMutableData *buffer = self->_buffers[bufferId];
      NSNumber *status = self->_bufferStatus[bufferId];
      
      if (!buffer || !status) {
        NSString *errorMsg = [NSString stringWithFormat:@"Buffer %@ not found or status missing", bufferId];
        UDP_ERROR(@"[JSI] getSharedBufferObjectAsync: %@", errorMsg);
        reject(@"BUFFER_NOT_FOUND", errorMsg, nil);
        return;
      }
      
      // Check if buffer is ready for JS access
      if ([status isEqual:UDPBufferStatusReadyForJSAccess] || [status isEqual:UDPBufferStatusInUseByJS]) {
        // Create SharedBufferHostObject with the buffer
        // For async, we resolve with the bufferId and let the C++ layer create the host object
        self->_bufferStatus[bufferId] = UDPBufferStatusInUseByJS;
        resolve(bufferId);
      } else {
        NSString *errorMsg = [NSString stringWithFormat:@"Buffer %@ not in appropriate state for JS access (status: %@)", bufferId, status];
        UDP_ERROR(@"[JSI] getSharedBufferObjectAsync: %@", errorMsg);
        reject(@"INVALID_BUFFER_STATE", errorMsg, nil);
      }
    }
  });
}

/**
 * Implementation for setMulticastInterface - configure multicast interface for socket
 */
- (void)setMulticastInterface:(NSNumber *)socketId
   multicastInterfaceAddress:(NSString *)multicastInterfaceAddress
                     resolve:(RCTPromiseResolveBlock)resolve
                      reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] Attempting to set Multicast Interface to %@ for socket %@", multicastInterfaceAddress, socketId);
  
  @try {
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
      udpSocket = self->_asyncSockets[socketId];
    }
    
    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for setting Multicast Interface.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    int fd4 = [udpSocket socket4FD];
    int fd6 = [udpSocket socket6FD];
    BOOL success = YES;
    int errCode = 0;
    
    // Convert interface address to network format
    struct in_addr addr4;
    struct in6_addr addr6;
    
    if (fd4 != -1) {
      // Set IPv4 multicast interface
      if (inet_pton(AF_INET, [multicastInterfaceAddress UTF8String], &addr4) == 1) {
        if (setsockopt(fd4, IPPROTO_IP, IP_MULTICAST_IF, &addr4, sizeof(addr4)) < 0) {
          errCode = errno;
          success = NO;
          UDP_ERROR(@"[GCD] Failed to set IP_MULTICAST_IF for socket %@ (IPv4 FD: %d): %s", socketId, fd4, strerror(errCode));
        }
      } else {
        UDP_ERROR(@"[GCD] Invalid IPv4 address format for multicast interface: %@", multicastInterfaceAddress);
        success = NO;
      }
    }
    
    if (fd6 != -1) {
      // Set IPv6 multicast interface (uses interface index, not address)
      // For simplicity, we'll just use interface 0 (default) for now
      unsigned int ifIndex = 0; // Use default interface
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_MULTICAST_IF, &ifIndex, sizeof(ifIndex)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to set IPV6_MULTICAST_IF for socket %@ (IPv6 FD: %d): %s", socketId, fd6, strerror(errCode));
      }
    }
    
    if (fd4 == -1 && fd6 == -1) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ has no valid IPv4 or IPv6 file descriptor for setMulticastInterface.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    if (!success) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to set Multicast Interface to %@ for socket %@ (errno %d: %s)", multicastInterfaceAddress, socketId, errCode, strerror(errCode)];
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ Multicast Interface successfully set to %@", socketId, multicastInterfaceAddress);
    resolve(@YES);
    
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception setting Multicast Interface for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

/**
 * Implementation for addMembership - join a multicast group with specified interface
 */
- (void)addMembership:(NSNumber *)socketId
     multicastAddress:(NSString *)multicastAddress
    interfaceAddress:(nullable NSString *)interfaceAddress
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] Attempting to add membership to multicast group %@ using interface %@ for socket %@", 
          multicastAddress, interfaceAddress ?: @"default", socketId);
  
  @try {
    // Use the existing joinMulticastGroup implementation if interfaceAddress is nil
    if (interfaceAddress == nil) {
      [self joinMulticastGroup:socketId address:multicastAddress resolve:resolve reject:reject];
      return;
    }
    
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
      udpSocket = self->_asyncSockets[socketId];
    }
    
    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for adding multicast membership.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    int fd4 = [udpSocket socket4FD];
    int fd6 = [udpSocket socket6FD];
    BOOL success = YES;
    int errCode = 0;
    
    if (fd4 != -1) {
      // IPv4 multicast membership
      struct ip_mreq mreq;
      // Set multicast group address
      if (inet_pton(AF_INET, [multicastAddress UTF8String], &mreq.imr_multiaddr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv4 multicast group address format: %@", multicastAddress];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
        return;
      }
      
      // Set interface address
      if (interfaceAddress) {
        if (inet_pton(AF_INET, [interfaceAddress UTF8String], &mreq.imr_interface) != 1) {
          NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv4 interface address format: %@", interfaceAddress];
          UDP_ERROR(@"[GCD] %@", errorMsg);
          reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
          return;
        }
      } else {
        mreq.imr_interface.s_addr = INADDR_ANY; // Use default interface
      }
      
      if (setsockopt(fd4, IPPROTO_IP, IP_ADD_MEMBERSHIP, &mreq, sizeof(mreq)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to add IPv4 multicast membership for socket %@ (errno %d: %s)", socketId, errCode, strerror(errCode));
      }
    }
    
    if (fd6 != -1) {
      // IPv6 multicast membership (simplified implementation)
      struct ipv6_mreq mreq6;
      // Set multicast group address
      if (inet_pton(AF_INET6, [multicastAddress UTF8String], &mreq6.ipv6mr_multiaddr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv6 multicast group address format: %@", multicastAddress];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
        return;
      }
      
      // Set interface index (0 = default)
      mreq6.ipv6mr_interface = 0;
      
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_JOIN_GROUP, &mreq6, sizeof(mreq6)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to add IPv6 multicast membership for socket %@ (errno %d: %s)", socketId, errCode, strerror(errCode));
      }
    }
    
    if (fd4 == -1 && fd6 == -1) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ has no valid IPv4 or IPv6 file descriptor for adding multicast membership.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    if (!success) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to add multicast membership to group %@ for socket %@ (errno %d: %s)", 
                           multicastAddress, socketId, errCode, strerror(errCode)];
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ successfully joined multicast group %@ using interface %@", 
            socketId, multicastAddress, interfaceAddress ?: @"default");
    resolve(@YES);
    
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception adding multicast membership for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

/**
 * Implementation for dropMembership - leave a multicast group with specified interface
 */
- (void)dropMembership:(NSNumber *)socketId
      multicastAddress:(NSString *)multicastAddress
     interfaceAddress:(nullable NSString *)interfaceAddress
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject {
  UDP_LOG(@"[GCD] Attempting to drop membership from multicast group %@ using interface %@ for socket %@", 
          multicastAddress, interfaceAddress ?: @"default", socketId);
  
  @try {
    // Use the existing leaveMulticastGroup implementation if interfaceAddress is nil
    if (interfaceAddress == nil) {
      [self leaveMulticastGroup:socketId address:multicastAddress resolve:resolve reject:reject];
      return;
    }
    
    GCDAsyncUdpSocket *udpSocket;
    @synchronized(self) {
      udpSocket = self->_asyncSockets[socketId];
    }
    
    if (!udpSocket) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ not found for dropping multicast membership.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    int fd4 = [udpSocket socket4FD];
    int fd6 = [udpSocket socket6FD];
    BOOL success = YES;
    int errCode = 0;
    
    if (fd4 != -1) {
      // IPv4 multicast membership
      struct ip_mreq mreq;
      // Set multicast group address
      if (inet_pton(AF_INET, [multicastAddress UTF8String], &mreq.imr_multiaddr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv4 multicast group address format: %@", multicastAddress];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
        return;
      }
      
      // Set interface address
      if (interfaceAddress) {
        if (inet_pton(AF_INET, [interfaceAddress UTF8String], &mreq.imr_interface) != 1) {
          NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv4 interface address format: %@", interfaceAddress];
          UDP_ERROR(@"[GCD] %@", errorMsg);
          reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
          return;
        }
      } else {
        mreq.imr_interface.s_addr = INADDR_ANY; // Use default interface
      }
      
      if (setsockopt(fd4, IPPROTO_IP, IP_DROP_MEMBERSHIP, &mreq, sizeof(mreq)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to drop IPv4 multicast membership for socket %@ (errno %d: %s)", socketId, errCode, strerror(errCode));
      }
    }
    
    if (fd6 != -1) {
      // IPv6 multicast membership (simplified implementation)
      struct ipv6_mreq mreq6;
      // Set multicast group address
      if (inet_pton(AF_INET6, [multicastAddress UTF8String], &mreq6.ipv6mr_multiaddr) != 1) {
        NSString *errorMsg = [NSString stringWithFormat:@"Invalid IPv6 multicast group address format: %@", multicastAddress];
        UDP_ERROR(@"[GCD] %@", errorMsg);
        reject(UDP_ERR_INVALID_ADDRESS, errorMsg, nil);
        return;
      }
      
      // Set interface index (0 = default)
      mreq6.ipv6mr_interface = 0;
      
      if (setsockopt(fd6, IPPROTO_IPV6, IPV6_LEAVE_GROUP, &mreq6, sizeof(mreq6)) < 0) {
        errCode = errno;
        success = NO;
        UDP_ERROR(@"[GCD] Failed to drop IPv6 multicast membership for socket %@ (errno %d: %s)", socketId, errCode, strerror(errCode));
      }
    }
    
    if (fd4 == -1 && fd6 == -1) {
      NSString *errorMsg = [NSString stringWithFormat:@"Socket %@ has no valid IPv4 or IPv6 file descriptor for dropping multicast membership.", socketId];
      UDP_ERROR(@"[GCD] %@", errorMsg);
      reject(UDP_ERR_SOCKET_NOT_FOUND, errorMsg, [NSError errorWithDomain:@"UDPDirectModule" code:404 userInfo:@{NSLocalizedDescriptionKey: errorMsg}]);
      return;
    }
    
    if (!success) {
      NSString *errorMsg = [NSString stringWithFormat:@"Failed to drop multicast membership from group %@ for socket %@ (errno %d: %s)", 
                           multicastAddress, socketId, errCode, strerror(errCode)];
      NSError *nsErr = [NSError errorWithDomain:@"UDPDirectModule" code:errCode userInfo:@{NSLocalizedDescriptionKey: errorMsg}];
      reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsErr);
      return;
    }
    
    UDP_LOG(@"[GCD] Socket %@ successfully left multicast group %@ using interface %@", 
            socketId, multicastAddress, interfaceAddress ?: @"default");
    resolve(@YES);
    
  } @catch (NSException *exception) {
    NSString *errorMsg = [NSString stringWithFormat:@"Exception dropping multicast membership for socket %@: %@", socketId, exception.reason];
    UDP_ERROR(@"[GCD] %@", errorMsg);
    NSError *nsError = [NSError errorWithDomain:@"UDPDirectModule" code:-1 userInfo:@{NSLocalizedDescriptionKey: errorMsg, @"exceptionName": exception.name}];
    reject(UDP_ERR_INTERNAL_EXCEPTION, errorMsg, nsError);
  }
}

// End of Added Method Implementations

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 

@end // Ensure this @end is present and correctly terminates the @implementation


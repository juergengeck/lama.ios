#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// IMPORTANT: UDPModuleCompat.h must be imported before any other headers
// that might include C++ standard library headers with different settings.
#import "../UDPModule/UDPModuleCompat.h"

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

// Simple buffer management without BufferPoolManager
@implementation UDPDirectModuleObjC
{
    NSMutableDictionary<NSNumber *, NSMutableData *> *_buffers;
    BOOL _hasListeners;
}

// Note: We're using explicit module registration via RCTModuleProvider instead of RCT_EXPORT_MODULE
// RCT_EXPORT_MODULE();

// Add RCTModuleProvider protocol implementation
+ (Class)moduleClass {
  return [UDPDirectModuleObjC class];
}

+ (NSString *)moduleName {
  return @"UDPDirectModule";
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _buffers = [NSMutableDictionary dictionary];
        _hasListeners = NO;
    }
    return self;
}

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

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

// Fix event structure with consistent field sizes
- (NSArray<NSString *> *)supportedEvents {
  return @[@"udp-direct-message", @"udp-direct-error"];
}

// Improved helper method to create consistent event structure with required fields
- (NSDictionary *)createEventWithType:(NSString *)type 
                             socketId:(NSNumber *)socketId 
                              address:(NSString *)address 
                                 port:(NSNumber *)port 
                                extra:(NSDictionary *)extraFields {
  NSMutableDictionary *event = [NSMutableDictionary dictionary];
  
  // Always include these required fields
  [event setObject:type forKey:@"type"];
  [event setObject:socketId ?: @1 forKey:@"socketId"];
  [event setObject:address ?: @"127.0.0.1" forKey:@"address"];
  [event setObject:port ?: @0 forKey:@"port"];
  [event setObject:@"IPv4" forKey:@"family"];
  [event setObject:@([[NSDate date] timeIntervalSince1970] * 1000) forKey:@"timestamp"];
  
  // Always include a data field (even if empty) to match UDPModule structure
  if (![event objectForKey:@"data"]) {
    [event setObject:@"" forKey:@"data"];
  }
  
  // Add any extra fields
  if (extraFields) {
    [event addEntriesFromDictionary:extraFields];
  }
  
  RCTLogInfo(@"UDPDirectModule: Created event with fields: %@", [event allKeys]);
  
  return event;
}

// Helper method for safe event emission
- (void)emitEvent:(NSString *)eventType 
        withSocketId:(NSNumber *)socketId 
        andPayload:(NSDictionary *)payload {
  if (!_hasListeners) {
    RCTLogInfo(@"UDPDirectModule: No listeners registered, skipping event emission (_hasListeners is false)");
    return;
  }
  
  dispatch_async(dispatch_get_main_queue(), ^{
    NSDictionary *event = [self createEventWithType:eventType 
                                           socketId:socketId 
                                            address:payload[@"address"] 
                                               port:payload[@"port"] 
                                              extra:payload];
    
    RCTLogInfo(@"UDPDirectModule: Emitting event %@ with fields: %@", eventType, [event allKeys]);
    
    // CRITICAL FIX: Wrap the event sending in a try-catch block to catch any RCTCallableJSModules related errors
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
      
      // Try posting a notification as fallback
      [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPDirectModuleEvent" 
                                                        object:nil 
                                                      userInfo:@{
        @"eventType": eventType,
        @"socketId": socketId ?: @1,
        @"payload": event
      }];
    }
  });
}

// Helper method to create consistent event structure
- (NSDictionary *)createEventWithType:(NSString *)type payload:(NSDictionary *)payload {
  NSMutableDictionary *event = [NSMutableDictionary dictionaryWithDictionary:payload ?: @{}];
  [event setObject:type forKey:@"type"];
  [event setObject:@([[NSDate date] timeIntervalSince1970] * 1000) forKey:@"timestamp"];
  
  // Ensure required fields exist with default values
  if (![event objectForKey:@"socketId"]) {
    [event setObject:@1 forKey:@"socketId"];
  }
  
  // Add address and port if missing (required by JS handlers)
  if (![event objectForKey:@"address"]) {
    [event setObject:@"127.0.0.1" forKey:@"address"];
  }
  
  if (![event objectForKey:@"port"]) {
    [event setObject:@0 forKey:@"port"];
  }
  
  // Always include a data field (even if empty) to match UDPModule structure
  if (![event objectForKey:@"data"]) {
    [event setObject:@"" forKey:@"data"];
  }
  
  return event;
}

// Buffer management methods
- (nonnull NSNumber *)createBufferWithSize:(nonnull NSNumber *)size {
    uint32_t bufferId = (uint32_t)_buffers.count + 1;
    NSMutableData *buffer = [NSMutableData dataWithLength:[size unsignedIntegerValue]];
    _buffers[@(bufferId)] = buffer;
    RCTLogInfo(@"UDPDirectModule: Created buffer %@ with size %@", @(bufferId), size);
    return @(bufferId);
}

- (void)releaseBufferWithId:(nonnull NSNumber *)bufferId {
    [_buffers removeObjectForKey:bufferId];
    RCTLogInfo(@"UDPDirectModule: Released buffer %@", bufferId);
}

- (nonnull NSNumber *)getBufferSizeWithId:(nonnull NSNumber *)bufferId {
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
        RCTLogError(@"UDPDirectModule: Buffer %@ not found", bufferId);
        return @(0);
    }
    return @(buffer.length);
}

- (void)resizeBufferWithId:(nonnull NSNumber *)bufferId toSize:(nonnull NSNumber *)newSize {
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
        RCTLogError(@"UDPDirectModule: Buffer %@ not found", bufferId);
        return;
    }
    [buffer setLength:[newSize unsignedIntegerValue]];
    RCTLogInfo(@"UDPDirectModule: Resized buffer %@ to %@", bufferId, newSize);
}

- (nullable NSData *)getBufferDataWithId:(nonnull NSNumber *)bufferId {
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
        RCTLogError(@"UDPDirectModule: Buffer %@ not found", bufferId);
        return nil;
    }
    return [buffer copy];
}

- (void)updateBufferWithId:(nonnull NSNumber *)bufferId withData:(nonnull NSData *)data {
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
        RCTLogError(@"UDPDirectModule: Buffer %@ not found", bufferId);
        return;
    }
    
    if (data.length <= buffer.length) {
        [buffer replaceBytesInRange:NSMakeRange(0, data.length) withBytes:data.bytes];
    } else {
        [buffer setLength:0];
        [buffer appendData:data];
    }
    
    RCTLogInfo(@"UDPDirectModule: Updated buffer %@ with %lu bytes", bufferId, (unsigned long)data.length);
}

// Direct UDP operations
- (void)sendDirect:(nonnull NSNumber *)socketId
          bufferId:(nonnull NSNumber *)bufferId
            length:(nonnull NSNumber *)length
             host:(nonnull NSString *)host
             port:(nonnull NSNumber *)port
         resolver:(nonnull RCTPromiseResolveBlock)resolve
         rejecter:(nonnull RCTPromiseRejectBlock)reject {
    RCTLogInfo(@"UDPDirectModule: sendDirect called for socket %@ to %@:%@", socketId, host, port);
    
    // Get the buffer data
    NSMutableData *buffer = _buffers[bufferId];
    if (!buffer) {
        reject(@"ERR_BUFFER_NOT_FOUND", 
               [NSString stringWithFormat:@"Buffer %@ not found", bufferId], 
               nil);
        return;
    }
    
    // Limit the length to the buffer size
    NSUInteger dataLength = MIN([length unsignedIntegerValue], buffer.length);
    
    // TODO: Implementation of direct sending will go here in Phase 2
    // For now, just mock it with a success response
    resolve(@(dataLength));
}

// Socket registration for direct messages
- (void)registerDirectMessages:(nonnull NSNumber *)socketId
                      resolver:(nonnull RCTPromiseResolveBlock)resolve
                      rejecter:(nonnull RCTPromiseRejectBlock)reject {
    RCTLogInfo(@"UDPDirectModule: registerDirectMessages called for socket %@", socketId);
    
    // TODO: Implementation of direct socket registration will go here in Phase 2
    resolve(@YES);
}

- (void)unregisterDirectMessages:(nonnull NSNumber *)socketId
                        resolver:(nonnull RCTPromiseResolveBlock)resolve
                        rejecter:(nonnull RCTPromiseRejectBlock)reject {
    RCTLogInfo(@"UDPDirectModule: unregisterDirectMessages called for socket %@", socketId);
    
    // TODO: Implementation of direct socket unregistration will go here in Phase 2
    resolve(@YES);
}

#pragma mark - RCTTurboModuleWithJSIBindings (for RN >= 0.75)

- (void)installJSIBindingsWithRuntime:(facebook::jsi::Runtime &)runtime {
    RCTLogInfo(@"UDPDirectModule (ObjC): installJSIBindingsWithRuntime called. Calling extern C installUDPDirectModule.");
    installUDPDirectModule(runtime, self); // Pass self
}

#pragma mark - RCTTurboModule

// This links the Objective-C class to the C++ TurboModule binding
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
    // For direct JSI modules like this one, we don't need a TurboModule implementation
    // since our installJSIBindingsWithRuntime method handles the JSI setup directly.
    // Return nullptr in this case.
    return nullptr;
}

@end

#pragma mark - C++ Implementation

// C++ implementation of UDPDirectModuleImpl
UDPDirectModuleImpl::UDPDirectModuleImpl(facebook::jsi::Runtime& rt, UDPDirectModuleObjCPointer objcModule)
    : runtime_(rt), objcModuleInstance_(objcModule) {
  RCTLogInfo(@"UDPDirectModuleImpl initialized");
  // Initialize directSockets_ and socketFds_ maps as empty
}

UDPDirectModuleImpl::~UDPDirectModuleImpl() {
  RCTLogInfo(@"UDPDirectModuleImpl destroyed");
  // Cleanup: Close any managed sockets in socketFds_
  for (auto const& [jsiSocketId, nativeFd] : socketFds_) {
    if (nativeFd >= 0) {
      close(nativeFd);
    }
  }
  socketFds_.clear();
  directSockets_.clear();
}

std::shared_ptr<SharedBufferHostObject> UDPDirectModuleImpl::createBuffer(size_t size) {
  RCTLogInfo(@"UDPDirectModuleImpl::createBuffer called with size %zu", size);
  if (!objcModuleInstance_) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::createBuffer: Objective-C module instance is null.");
  }
  NSNumber* bufferIdObjC = [objcModuleInstance_ createBufferWithSize:@(size)];
  int bufferId = [bufferIdObjC intValue];
  // Pass the objcModuleInstance_ to SharedBufferHostObject so it can call back for buffer operations
  return std::make_shared<SharedBufferHostObject>(runtime_, objcModuleInstance_, bufferId);
}

void UDPDirectModuleImpl::releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer) {
  if (!buffer) {
    RCTLogError(@"UDPDirectModuleImpl::releaseBuffer called with null buffer");
    return;
  }
  
  if (!objcModuleInstance_) {
    RCTLogError(@"UDPDirectModuleImpl::releaseBuffer: Objective-C module instance is null");
    return;
  }
  
  int bufferId = buffer->getBufferId();
  [objcModuleInstance_ releaseBufferWithId:@(bufferId)];
  RCTLogInfo(@"UDPDirectModuleImpl::releaseBuffer called for buffer %d", bufferId);
}

// Create a native socket for direct use
int UDPDirectModuleImpl::createAndStoreSocket() {
    int fd = socket(AF_INET, SOCK_DGRAM, 0);
    if (fd < 0) {
        throw facebook::jsi::JSError(runtime_, "Failed to create native socket for direct use.");
    }
    // Make socket non-blocking
    int flags = fcntl(fd, F_GETFL, 0);
    fcntl(fd, F_SETFL, flags | O_NONBLOCK);
    
    return fd;
}

void UDPDirectModuleImpl::sendDirect(int jsiSocketId, std::shared_ptr<SharedBufferHostObject> bufferHostObject, 
                                    const std::string& address, int port) {
  RCTLogInfo(@"UDPDirectModuleImpl::sendDirect called with JSI socketId %d, address %s, port %d", 
             jsiSocketId, address.c_str(), port);
  
  if (!objcModuleInstance_) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::sendDirect: Objective-C module instance is null.");
  }
  if (!bufferHostObject) {
    throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::sendDirect: SharedBufferHostObject is null.");
  }

  // Get the native file descriptor for the given JSI socket ID
  auto it = socketFds_.find(jsiSocketId);
  if (it == socketFds_.end() || it->second < 0) {
    RCTLogError(@"UDPDirectModuleImpl::sendDirect: JSI Socket ID %d is not registered or invalid.", jsiSocketId);
    throw facebook::jsi::JSError(runtime_, "sendDirect: Invalid or unregistered JSI socket ID.");
  }
  int nativeFd = it->second;

  // Get NSData from SharedBufferHostObject via the Objective-C module
  NSData* data = [objcModuleInstance_ getBufferDataWithId:@(bufferHostObject->getBufferId())];
  if (!data) {
      throw facebook::jsi::JSError(runtime_, "UDPDirectModuleImpl::sendDirect: Failed to get data from buffer ID.");
  }

  struct sockaddr_in serverAddr;
  memset(&serverAddr, 0, sizeof(serverAddr));
  serverAddr.sin_family = AF_INET;
  serverAddr.sin_port = htons(port);
  if (inet_pton(AF_INET, address.c_str(), &serverAddr.sin_addr) <= 0) {
      throw facebook::jsi::JSError(runtime_, "Invalid address for sendDirect");
  }

  ssize_t bytesSent = sendto(nativeFd, [data bytes], [data length], 0, (struct sockaddr *)&serverAddr, sizeof(serverAddr));
  if (bytesSent < 0) {
      RCTLogError(@"UDPDirectModuleImpl::sendDirect: sendto failed with errno %d", errno);
      throw facebook::jsi::JSError(runtime_, "sendDirect: sendto failed.");
  }
  RCTLogInfo(@"UDPDirectModuleImpl::sendDirect: Sent %zd bytes to %s:%d from fd %d", bytesSent, address.c_str(), port, nativeFd);
}

void UDPDirectModuleImpl::registerDirectSocket(int jsiSocketId) {
  RCTLogInfo(@"UDPDirectModuleImpl::registerDirectSocket called with JSI socketId %d", jsiSocketId);
  if (socketFds_.count(jsiSocketId)) {
      // Already registered, close existing socket first
      int existingFd = socketFds_[jsiSocketId];
      if (existingFd >= 0) {
          close(existingFd);
      }
  }
  
  int nativeFd = createAndStoreSocket();
  socketFds_[jsiSocketId] = nativeFd;
  directSockets_[jsiSocketId] = true;
  RCTLogInfo(@"UDPDirectModuleImpl::registerDirectSocket: Registered JSI Socket ID %d with native fd %d", jsiSocketId, nativeFd);
}

void UDPDirectModuleImpl::unregisterDirectSocket(int jsiSocketId) {
  RCTLogInfo(@"UDPDirectModuleImpl::unregisterDirectSocket called with JSI socketId %d", jsiSocketId);
  auto it = socketFds_.find(jsiSocketId);
  if (it != socketFds_.end()) {
    if (it->second >= 0) {
      close(it->second);
      RCTLogInfo(@"UDPDirectModuleImpl::unregisterDirectSocket: Closed native fd %d for JSI Socket ID %d", it->second, jsiSocketId);
    }
    socketFds_.erase(it);
  } else {
      RCTLogWarn(@"UDPDirectModuleImpl::unregisterDirectSocket: JSI Socket ID %d not found.", jsiSocketId);
  }
  directSockets_.erase(jsiSocketId);
}

#pragma mark - JSI Installation

extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt, UDPDirectModuleObjCPointer objcModule) {
  auto udpDirectModuleImplShared = std::make_shared<UDPDirectModuleImpl>(rt, objcModule);
  
  auto createBufferFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "createBuffer"),
    1,  // size
    [udpDirectModuleImplShared](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "createBuffer requires a size parameter");
      }
      
      size_t size = static_cast<size_t>(args[0].asNumber());
      auto buffer = udpDirectModuleImplShared->createBuffer(size);
      
      if (!buffer) {
        throw facebook::jsi::JSError(rt, "Failed to create buffer");
      }
      
      return facebook::jsi::Object::createFromHostObject(rt, buffer);
    }
  );
  
  auto releaseBufferFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "releaseBuffer"),
    1,  // buffer
    [udpDirectModuleImplShared](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isObject()) {
        throw facebook::jsi::JSError(rt, "releaseBuffer requires a buffer parameter");
      }
      
      auto bufferObj = args[0].asObject(rt);
      auto buffer = bufferObj.getHostObject<SharedBufferHostObject>(rt);
      
      if (!buffer) {
        throw facebook::jsi::JSError(rt, "Invalid buffer object");
      }
      
      udpDirectModuleImplShared->releaseBuffer(buffer);
      return facebook::jsi::Value(true);
    }
  );
  
  auto sendDirectFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "sendDirect"),
    4,  // socketId, buffer, address, port
    [udpDirectModuleImplShared](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 4 || !args[0].isNumber() || !args[1].isObject() || 
          !args[2].isString() || !args[3].isNumber()) {
        throw facebook::jsi::JSError(rt, "sendDirect requires socketId, buffer, address, and port parameters");
      }
      
      int socketId = static_cast<int>(args[0].asNumber());
      auto bufferObj = args[1].asObject(rt);
      auto buffer = bufferObj.getHostObject<SharedBufferHostObject>(rt);
      std::string address = args[2].asString(rt).utf8(rt);
      int port = static_cast<int>(args[3].asNumber());
      
      if (!buffer) {
        throw facebook::jsi::JSError(rt, "Invalid buffer object");
      }
      
      udpDirectModuleImplShared->sendDirect(socketId, buffer, address, port);
      return facebook::jsi::Value(true);
    }
  );
  
  auto registerDirectSocketFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "registerDirectSocket"),
    1,  // socketId
    [udpDirectModuleImplShared](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "registerDirectSocket requires a socketId parameter");
      }
      
      int socketId = static_cast<int>(args[0].asNumber());
      udpDirectModuleImplShared->registerDirectSocket(socketId);
      return facebook::jsi::Value(true);
    }
  );
  
  auto unregisterDirectSocketFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "unregisterDirectSocket"),
    1,  // socketId
    [udpDirectModuleImplShared](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "unregisterDirectSocket requires a socketId parameter");
      }
      
      int socketId = static_cast<int>(args[0].asNumber());
      udpDirectModuleImplShared->unregisterDirectSocket(socketId);
      return facebook::jsi::Value(true);
    }
  );
  
  // Create global object
  auto udpDirectObj = facebook::jsi::Object(rt);
  udpDirectObj.setProperty(rt, "createBuffer", createBufferFunc);
  udpDirectObj.setProperty(rt, "releaseBuffer", releaseBufferFunc);
  udpDirectObj.setProperty(rt, "sendDirect", sendDirectFunc);
  udpDirectObj.setProperty(rt, "registerDirectSocket", registerDirectSocketFunc);
  udpDirectObj.setProperty(rt, "unregisterDirectSocket", unregisterDirectSocketFunc);
  
  // Install on global object
  rt.global().setProperty(rt, "UDPDirect", udpDirectObj);
} 

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
#pragma clang diagnostic pop  // Close the pragma directive opened at the top 

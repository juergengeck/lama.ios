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
 * UDPDirectModule.mm - Implementation of the UDPDirect native module
 * This file implements the UDPDirectModule class that provides direct access
 * to UDP sockets with minimal overhead for high-performance applications.
 */

#import "UDPDirectModule.h"
#import "SharedBufferHostObject.h"
#import <React/RCTLog.h>
#import <React/RCTBridge.h>
#import <React/RCTUtils.h>
#import <Network/Network.h>

// CRITICAL FIX: Forward declare RCTCallableJSModules instead of importing it
@class RCTCallableJSModules;

// Add these JSI-related includes
#import <jsi/jsi.h>
#import <ReactCommon/RCTTurboModule.h>

// Ensure the C++ function is properly exposed for the linker
extern "C" {
  void installUDPDirectModule(facebook::jsi::Runtime& rt);
}

// Simple buffer management without BufferPoolManager
@interface UDPDirectModule()
@property (nonatomic, strong) NSMutableDictionary<NSNumber *, NSMutableData *> *buffers;
@property (nonatomic, strong) NSMutableDictionary<NSNumber *, NSNumber *> *directSockets;
@property (nonatomic, assign) int nextBufferId;
@property (nonatomic, assign) BOOL hasListeners;
@end

@implementation UDPDirectModule

RCT_EXPORT_MODULE();

- (instancetype)init {
  if (self = [super init]) {
    _buffers = [NSMutableDictionary dictionary];
    _directSockets = [NSMutableDictionary dictionary];
    _nextBufferId = 1;
    _hasListeners = NO;
    RCTLogInfo(@"UDPDirectModule initialized");
  }
  return self;
}

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (void)startObserving {
  [super startObserving];
  self.hasListeners = YES;
  RCTLogInfo(@"UDPDirectModule: startObserving called, listeners registered");
  
  // Don't automatically send a test event - this is causing crashes
  // dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
  //   NSDictionary *testEvent = [self createEventWithType:@"test" 
  //                                             socketId:@1 
  //                                             address:@"127.0.0.1" 
  //                                                port:@0 
  //                                               extra:@{@"isTest": @YES}];
  //   [self sendEventWithName:@"udpDirect" body:testEvent];
  //   RCTLogInfo(@"UDPDirectModule: Sent test event: %@", testEvent);
  // });
}

- (void)stopObserving {
  [super stopObserving];
  self.hasListeners = NO;
  RCTLogInfo(@"UDPDirectModule: stopObserving called, no more listeners");
}

// Fix event structure with consistent field sizes
- (NSArray<NSString *> *)supportedEvents {
  return @[
    @"udpDirect", 
    @"directMessage", 
    @"directMessage-1"
  ];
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
  if (!self.hasListeners) {
    RCTLogInfo(@"UDPDirectModule: No listeners registered, skipping event emission");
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

#pragma mark - Buffer Management

RCT_EXPORT_METHOD(createBuffer:(nonnull NSNumber *)size
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  @synchronized (self) {
    if ([size intValue] <= 0) {
      reject(@"invalid_size", @"Buffer size must be greater than 0", nil);
      return;
    }
    
    NSMutableData *buffer = [NSMutableData dataWithLength:[size unsignedIntegerValue]];
    if (!buffer) {
      reject(@"allocation_failed", @"Failed to allocate buffer", nil);
      return;
    }
    
    NSNumber *bufferId = @(self.nextBufferId++);
    self.buffers[bufferId] = buffer;
    
    RCTLogInfo(@"Created buffer %@ with size %@", bufferId, size);
    resolve(bufferId);
  }
}

RCT_EXPORT_METHOD(releaseBuffer:(nonnull NSNumber *)bufferId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  @synchronized (self) {
    if (self.buffers[bufferId]) {
      [self.buffers removeObjectForKey:bufferId];
      RCTLogInfo(@"Released buffer %@", bufferId);
      resolve(@YES);
    } else {
      RCTLogWarn(@"Attempted to release non-existent buffer %@", bufferId);
      reject(@"invalid_buffer", @"Buffer does not exist", nil);
    }
  }
}

#pragma mark - UDP Direct Operations

RCT_EXPORT_METHOD(sendDirect:(nonnull NSNumber *)socketId
                  bufferId:(nonnull NSNumber *)bufferId
                  length:(nonnull NSNumber *)length
                  host:(nonnull NSString *)host
                  port:(nonnull NSNumber *)port
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject) {
  // This is a stub implementation - in a real implementation, you would send the UDP packet
  RCTLogInfo(@"sendDirect called with socketId: %@, bufferId: %@, length: %@, host: %@, port: %@",
             socketId, bufferId, length, host, port);
  
  // Check if buffer exists
  NSMutableData *buffer = self.buffers[bufferId];
  if (!buffer) {
    reject(@"invalid_buffer", @"Buffer does not exist", nil);
    return;
  }
  
  // Check if socket is registered
  if (!self.directSockets[socketId]) {
    reject(@"invalid_socket", @"Socket is not registered for direct messages", nil);
    return;
  }
  
  // In a real implementation, you would send the UDP packet here
  // For now, we'll just resolve with success
  resolve(@YES);
}

#pragma mark - Socket Registration

RCT_EXPORT_METHOD(registerDirectMessages:(nonnull NSNumber *)socketId
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject) {
  @synchronized (self) {
    self.directSockets[socketId] = @YES;
    RCTLogInfo(@"Registered socket %@ for direct messages", socketId);
    resolve(@YES);
  }
}

RCT_EXPORT_METHOD(unregisterDirectMessages:(nonnull NSNumber *)socketId
                  resolver:(nonnull RCTPromiseResolveBlock)resolve
                  rejecter:(nonnull RCTPromiseRejectBlock)reject) {
  @synchronized (self) {
    [self.directSockets removeObjectForKey:socketId];
    RCTLogInfo(@"Unregistered socket %@ from direct messages", socketId);
    resolve(@YES);
  }
}

@end

#pragma mark - C++ Implementation

// C++ implementation of UDPDirectModuleImpl
UDPDirectModuleImpl::UDPDirectModuleImpl(facebook::jsi::Runtime& rt) : runtime_(rt) {
  RCTLogInfo(@"UDPDirectModuleImpl initialized");
}

UDPDirectModuleImpl::~UDPDirectModuleImpl() {
  RCTLogInfo(@"UDPDirectModuleImpl destroyed");
}

std::shared_ptr<SharedBufferHostObject> UDPDirectModuleImpl::createBuffer(size_t size) {
  RCTLogInfo(@"UDPDirectModuleImpl::createBuffer called with size %zu", size);
  
  // Create a new buffer directly without using BufferPoolManager
  void* data = malloc(size);
  if (!data) {
    RCTLogError(@"Failed to allocate buffer of size %zu", size);
    return nullptr;
  }
  
  // Initialize buffer with zeros
  memset(data, 0, size);
  
  // Create and return a SharedBufferHostObject
  return std::make_shared<SharedBufferHostObject>(data, size, size);
}

void UDPDirectModuleImpl::releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer) {
  if (buffer) {
    RCTLogInfo(@"UDPDirectModuleImpl::releaseBuffer called");
    // The SharedBufferHostObject will handle freeing the memory in its destructor
  }
}

void UDPDirectModuleImpl::sendDirect(int socketId, std::shared_ptr<SharedBufferHostObject> buffer, 
                                    const std::string& address, int port) {
  RCTLogInfo(@"UDPDirectModuleImpl::sendDirect called with socketId %d, address %s, port %d", 
             socketId, address.c_str(), port);
  
  // Check if socket is registered
  auto it = directSockets_.find(socketId);
  if (it == directSockets_.end()) {
    RCTLogError(@"Socket %d is not registered for direct messages", socketId);
    return;
  }
  
  // In a real implementation, you would send the UDP packet here
}

void UDPDirectModuleImpl::registerDirectSocket(int socketId) {
  RCTLogInfo(@"UDPDirectModuleImpl::registerDirectSocket called with socketId %d", socketId);
  directSockets_[socketId] = true;
}

void UDPDirectModuleImpl::unregisterDirectSocket(int socketId) {
  RCTLogInfo(@"UDPDirectModuleImpl::unregisterDirectSocket called with socketId %d", socketId);
  directSockets_.erase(socketId);
}

#pragma mark - JSI Installation

extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt) {
  auto udpDirectModule = std::make_shared<UDPDirectModuleImpl>(rt);
  
  auto createBufferFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "createBuffer"),
    1,  // size
    [udpDirectModule](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "createBuffer requires a size parameter");
      }
      
      size_t size = static_cast<size_t>(args[0].asNumber());
      auto buffer = udpDirectModule->createBuffer(size);
      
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
    [udpDirectModule](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isObject()) {
        throw facebook::jsi::JSError(rt, "releaseBuffer requires a buffer parameter");
      }
      
      auto bufferObj = args[0].asObject(rt);
      auto buffer = bufferObj.getHostObject<SharedBufferHostObject>(rt);
      
      if (!buffer) {
        throw facebook::jsi::JSError(rt, "Invalid buffer object");
      }
      
      udpDirectModule->releaseBuffer(buffer);
      return facebook::jsi::Value(true);
    }
  );
  
  auto sendDirectFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "sendDirect"),
    4,  // socketId, buffer, address, port
    [udpDirectModule](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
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
      
      udpDirectModule->sendDirect(socketId, buffer, address, port);
      return facebook::jsi::Value(true);
    }
  );
  
  auto registerDirectSocketFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "registerDirectSocket"),
    1,  // socketId
    [udpDirectModule](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "registerDirectSocket requires a socketId parameter");
      }
      
      int socketId = static_cast<int>(args[0].asNumber());
      udpDirectModule->registerDirectSocket(socketId);
      return facebook::jsi::Value(true);
    }
  );
  
  auto unregisterDirectSocketFunc = facebook::jsi::Function::createFromHostFunction(
    rt,
    facebook::jsi::PropNameID::forAscii(rt, "unregisterDirectSocket"),
    1,  // socketId
    [udpDirectModule](facebook::jsi::Runtime& rt, const facebook::jsi::Value& thisVal, const facebook::jsi::Value* args, size_t count) -> facebook::jsi::Value {
      if (count < 1 || !args[0].isNumber()) {
        throw facebook::jsi::JSError(rt, "unregisterDirectSocket requires a socketId parameter");
      }
      
      int socketId = static_cast<int>(args[0].asNumber());
      udpDirectModule->unregisterDirectSocket(socketId);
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
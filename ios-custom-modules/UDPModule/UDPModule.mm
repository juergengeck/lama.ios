#import "UDPModule.h"
#import "UDPSocketManager.h"
#import <React/RCTLog.h>

@implementation UDPModule {
  UDPSocketManager *_socketManager;
}

// Using the custom module name explicitly
RCT_EXPORT_MODULE(UDPModule)

#pragma mark - Singleton

+ (instancetype)shared {
  static UDPModule *sharedInstance = nil;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    sharedInstance = [[self alloc] init];
  });
  return sharedInstance;
}

#pragma mark - RCTEventEmitter

- (NSArray<NSString *> *)supportedEvents {
  return @[
    UDPEventGeneral,   // General UDP events
    UDPEventMessage,   // UDP message received events
    UDPEventError,     // UDP error events
    UDPEventListening, // Socket listening status events
    UDPEventClosed     // Socket closed events
  ];
}

#pragma mark - UDPSocketManagerDelegate stubs

- (void)didReceiveData:(NSData *)data fromAddress:(NSString *)address port:(uint16_t)port onSocketId:(NSInteger)socketId {
  if (!self.bridge || !data) {
    return;
  }
  
  // Convert binary data to base64 string for JS
  NSString *base64Data = [data base64EncodedStringWithOptions:0];
  
  // Create the event payload
  NSDictionary<NSString *, id> *payload = @{
    UDPPayloadSocketId: @(socketId),
    UDPPayloadData: base64Data,
    UDPPayloadAddress: address,
    UDPPayloadPort: @(port)
  };
  
  // Emit as both general and specific event types
  [self sendEventWithName:UDPEventGeneral body:payload];
  [self sendEventWithName:UDPEventMessage body:payload];
}

- (void)didEncounterError:(NSError *)error onSocketId:(NSInteger)socketId {
  if (!self.bridge || !error) {
    return;
  }
  
  // Create the error payload
  NSDictionary<NSString *, id> *payload = @{
    UDPPayloadSocketId: @(socketId),
    UDPPayloadCode: @(error.code),
    UDPPayloadMessage: error.localizedDescription,
    UDPPayloadUserInfo: error.userInfo ?: @{}
  };
  
  // Emit the error event
  [self sendEventWithName:UDPEventError body:payload];
}

#pragma mark - Initialization

- (instancetype)init {
  self = [super init];
  if (self) {
    // Get the shared socket manager and set this class as its delegate
    UDPSocketManager *socketManager = [UDPSocketManager sharedManager];
    [self setSocketManager:socketManager];
    
    // Log initialization
    RCTLogInfo(@"UDPModule initialized");
  }
  return self;
}

#pragma mark - API implementations

- (void)setSocketManager:(UDPSocketManager *)socketManager {
  _socketManager = socketManager;
  _socketManager.delegate = self;
}

- (void)createSocket:(NSDictionary<NSString *, id> *)options callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available", @(-1) ]);
    return;
  }
  
  NSError *error = nil;
  NSInteger socketId = [_socketManager createSocketWithOptions:options error:&error];
  
  if (error || socketId < 0) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to create socket", @(-1) ]);
    return;
  }
  
  // Emit socket created event
  NSDictionary<NSString *, id> *payload = @{
    UDPPayloadSocketId: @(socketId),
    UDPPayloadType: @"created"
  };
  [self sendEventWithName:UDPEventGeneral body:payload];
  
  if (callback) callback(@[ [NSNull null], @(socketId) ]);
}

- (void)create:(NSDictionary<NSString *, id> *)options callback:(RCTResponseSenderBlock)callback {
  [self createSocket:options callback:callback];
}

- (void)bind:(NSNumber *)cId port:(NSNumber *)port address:(NSString *)address callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager bindSocket:[cId integerValue] 
                                     toPort:[port unsignedShortValue] 
                                    address:address 
                                      error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to bind socket" ]);
    return;
  }
  
  // Start listening on socket
  NSError *listenErr = nil;
 [_socketManager startListeningOnSocket:[cId integerValue] error:&listenErr];
 if (listenErr) {
   if (callback) callback(@[ listenErr.localizedDescription ]);
   return;
 }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)send:(NSNumber *)cId data:(NSString *)data port:(NSNumber *)port address:(NSString *)address callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  // Convert base64 string to NSData
  NSData *nsData = [[NSData alloc] initWithBase64EncodedString:data
                                                     options:NSDataBase64DecodingIgnoreUnknownCharacters];
  if (!nsData) {
    if (callback) callback(@[ @"Invalid data format" ]);
    return;
  }
  
  NSError *error = nil;
  NSInteger bytesSent = [_socketManager sendFromSocket:[cId integerValue] 
                                                  data:nsData 
                                                toPort:[port unsignedShortValue] 
                                               address:address 
                                                 error:&error];
  
  if (error || bytesSent < 0) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to send data" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null], @(bytesSent) ]);
}

- (void)close:(NSNumber *)cId callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  BOOL success = [_socketManager closeSocket:[cId integerValue]];
  
  if (callback) callback(@[ success ? [NSNull null] : @"Failed to close socket" ]);
}

- (void)setBroadcast:(NSNumber *)cId flag:(BOOL)flag callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager setBroadcast:flag 
                                     onSocket:[cId integerValue] 
                                        error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to set broadcast flag" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)addMembership:(NSNumber *)cId address:(NSString *)address callback:(RCTResponseSenderBlock)callback {
  [self addMembership:cId address:address interfaceAddress:@"0.0.0.0" callback:callback];
}

- (void)addMembership:(NSNumber *)cId address:(NSString *)address interfaceAddress:(nullable NSString *)interfaceAddress callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager addMembershipOnSocket:[cId integerValue] 
                                      multicastAddress:address 
                                     interfaceAddress:interfaceAddress ?: @"0.0.0.0" 
                                                error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to add membership" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)dropMembership:(NSNumber *)cId address:(NSString *)address callback:(RCTResponseSenderBlock)callback {
  [self dropMembership:cId address:address interfaceAddress:@"0.0.0.0" callback:callback];
}

- (void)dropMembership:(NSNumber *)cId address:(NSString *)address interfaceAddress:(nullable NSString *)interfaceAddress callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager dropMembershipOnSocket:[cId integerValue] 
                                       multicastAddress:address 
                                      interfaceAddress:interfaceAddress ?: @"0.0.0.0" 
                                                 error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to drop membership" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)setTTL:(NSNumber *)cId ttl:(NSNumber *)ttl callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager setTTL:[ttl unsignedCharValue] 
                               onSocket:[cId integerValue] 
                                  error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to set TTL" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)setMulticastTTL:(NSNumber *)cId ttl:(NSNumber *)ttl callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager setMulticastTTL:[ttl unsignedCharValue] 
                                        onSocket:[cId integerValue] 
                                           error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to set multicast TTL" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)setMulticastLoopback:(NSNumber *)cId flag:(BOOL)flag callback:(RCTResponseSenderBlock)callback {
  if (!_socketManager) {
    if (callback) callback(@[ @"Socket manager not available" ]);
    return;
  }
  
  NSError *error = nil;
  BOOL success = [_socketManager setMulticastLoopback:flag 
                                             onSocket:[cId integerValue] 
                                                error:&error];
  
  if (!success) {
    if (callback) callback(@[ error ? error.localizedDescription : @"Failed to set multicast loopback" ]);
    return;
  }
  
  if (callback) callback(@[ [NSNull null] ]);
}

- (void)diagnosticTest:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  if (!_socketManager) {
    if (reject) reject(@"udp_error", @"Socket manager not available", nil);
    return;
  }
  
  // Basic diagnostics - just check if we can create and close a socket
  NSError *error = nil;
  
  // Create with empty options dictionary
  NSDictionary<NSString *, id> *options = @{};
  NSInteger socketId = [_socketManager createSocketWithOptions:options error:&error];
  
  if (error || socketId < 0) {
    if (reject) reject(@"udp_error", error ? error.localizedDescription : @"Failed to create test socket", error);
    return;
  }
  
  BOOL closeSuccess = [_socketManager closeSocket:socketId];
  
  if (resolve) {
    NSDictionary<NSString *, id> *result = @{
      @"success": @(YES),
      @"socketCreated": @(socketId >= 0),
      @"socketClosed": @(closeSuccess)
    };
    resolve(result);
  }
}

@end 
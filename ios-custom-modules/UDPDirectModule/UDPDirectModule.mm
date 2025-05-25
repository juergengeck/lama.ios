#import "UDPDirectModule.h"
#import "UDPSocketManager.h"

// Import the generated spec
#ifdef RCT_NEW_ARCH_ENABLED
#import "UDPDirectModuleSpec.h"
#endif

@implementation UDPDirectModule

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup {
    return NO;
}

- (NSArray<NSString *> *)supportedEvents {
    return @[@"onMessage", @"onError", @"onClose"];
}

- (instancetype)init {
    self = [super init];
    if (self) {
        // Create UDP queue
        dispatch_queue_t udpQueue = dispatch_queue_create("com.lama.udp.socket.queue", DISPATCH_QUEUE_SERIAL);
        
        // Initialize socket manager
        self.socketManager = [[UDPSocketManager alloc] initWithDelegateQueue:udpQueue];
        
        // Set up event callbacks
        [self setupEventCallbacks];
        
        NSLog(@"[UDPDirectModule] Initialized with proper RCTEventEmitter architecture");
    }
    return self;
}

- (void)setupEventCallbacks {
    __weak typeof(self) weakSelf = self;
    
    // Data received callback
    self.socketManager.onDataReceived = ^(NSNumber* socketId, NSData* data, NSString* host, uint16_t port, NSNumber* bufferId) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (strongSelf) {
            NSString *base64Data = [data base64EncodedStringWithOptions:0];
            NSDictionary *eventData = @{
                @"socketId": [socketId stringValue],
                @"data": base64Data,
                @"address": host,
                @"port": @(port),
                @"family": @"IPv4"
            };
            [strongSelf sendEventWithName:@"onMessage" body:eventData];
        }
    };
    
    // Socket closed callback
    self.socketManager.onSocketClosed = ^(NSNumber* socketId, NSError* _Nullable error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (strongSelf) {
            NSDictionary *eventData = @{
                @"socketId": [socketId stringValue],
                @"error": error ? error.localizedDescription : [NSNull null]
            };
            [strongSelf sendEventWithName:@"onClose" body:eventData];
        }
    };
    
    // Send failure callback
    self.socketManager.onSendFailure = ^(NSNumber* socketId, long tag, NSError* error) {
        __strong typeof(weakSelf) strongSelf = weakSelf;
        if (strongSelf) {
            NSDictionary *eventData = @{
                @"socketId": [socketId stringValue],
                @"tag": @(tag),
                @"error": error.localizedDescription
            };
            [strongSelf sendEventWithName:@"onError" body:eventData];
        }
    };
}

// MARK: - TurboModule Methods

RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    NSLog(@"[UDPDirectModule] createSocket called with proper event architecture");
    
    NSError *error = nil;
    NSNumber *socketId = [self.socketManager createSocketWithOptions:options error:&error];
    
    if (socketId) {
        NSDictionary *result = @{@"socketId": [socketId stringValue]};
        resolve(result);
    } else {
        reject(@"CREATE_SOCKET_ERROR", error.localizedDescription, error);
    }
}

RCT_EXPORT_METHOD(bind:(NSString *)socketId
                  port:(double)port
                  address:(NSString *)address
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    NSNumber *nsSocketId = @([socketId integerValue]);
    NSError *error = nil;
    
    BOOL success = [self.socketManager bindSocket:nsSocketId 
                                           toPort:(uint16_t)port 
                                          address:address 
                                            error:&error];
    
    if (success) {
        resolve(nil);
    } else {
        reject(@"BIND_ERROR", error.localizedDescription, error);
    }
}

RCT_EXPORT_METHOD(close:(NSString *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    NSNumber *nsSocketId = @([socketId integerValue]);
    [self.socketManager closeSocket:nsSocketId];
    resolve(nil);
}

RCT_EXPORT_METHOD(send:(NSString *)socketId
                  data:(NSString *)base64Data
                  port:(double)port
                  address:(NSString *)address
                  options:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    NSNumber *nsSocketId = @([socketId integerValue]);
    NSData *data = [[NSData alloc] initWithBase64EncodedString:base64Data options:0];
    
    if (!data) {
        reject(@"INVALID_DATA", @"Invalid base64 data", nil);
        return;
    }
    
    [self.socketManager sendData:data 
                        onSocket:nsSocketId 
                          toHost:address 
                            port:(uint16_t)port 
                             tag:0];
    resolve(nil);
}

RCT_EXPORT_METHOD(setBroadcast:(NSString *)socketId
                  flag:(BOOL)flag
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    NSNumber *nsSocketId = @([socketId integerValue]);
    NSError *error = nil;
    
    BOOL success = [self.socketManager setBroadcast:nsSocketId enable:flag error:&error];
    
    if (success) {
        resolve(nil);
    } else {
        reject(@"SET_BROADCAST_ERROR", error.localizedDescription, error);
    }
}

RCT_EXPORT_METHOD(setDataEventHandler:(NSString *)socketId
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
    // With the new architecture, event handlers are already set up in init
    // Start receiving on bound sockets
    [self.socketManager startReceivingOnBoundSockets];
    resolve(nil);
}

#ifdef RCT_NEW_ARCH_ENABLED
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
    return std::shared_ptr<facebook::react::NativeUDPDirectModuleSpecJSI>(
        new facebook::react::NativeUDPDirectModuleSpecJSI(params)
    );
}
#endif

@end 
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <ReactCommon/RCTTurboModule.h>

// Forward declaration
@class UDPSocketManager;

@interface UDPDirectModule : RCTEventEmitter <RCTBridgeModule, RCTTurboModule>

@property (nonatomic, strong) UDPSocketManager *socketManager;

@end 
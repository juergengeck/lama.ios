/**
 * Provider class for registering the UDPDirectModule with the React Native TurboModule system
 * This implementation ensures proper memory management and JSI binding
 */

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <ReactCommon/RCTTurboModule.h>

// Forward declaration for C++ implementation
namespace facebook { namespace react {
    class UDPDirectModuleCxxImpl;
}}

NS_ASSUME_NONNULL_BEGIN

/**
 * TurboModule provider for UDPDirectModule C++ implementation with EventEmitter support
 */
@interface UDPDirectModuleTurboProvider : RCTEventEmitter <RCTTurboModule>

// Store reference to the C++ implementation for delegation
@property (nonatomic) std::shared_ptr<facebook::react::UDPDirectModuleCxxImpl> cppDelegate;

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:(const facebook::react::ObjCTurboModule::InitParams &)params;

@end

NS_ASSUME_NONNULL_END 
#pragma once

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <Foundation/Foundation.h>
#import <jsi/jsi.h>

#include <unordered_map>
#include <string>
#include <memory>

// Forward declarations
class SharedBufferHostObject;

using namespace facebook::jsi;

// Objective-C interface for React Native bridge
@interface UDPDirectModule : RCTEventEmitter <RCTBridgeModule>

// Buffer management
- (nullable NSNumber *)createBuffer:(nonnull NSNumber *)size;
- (BOOL)releaseBuffer:(nonnull NSNumber *)bufferId;

// Direct UDP operations
- (void)sendDirect:(nonnull NSNumber *)socketId
          bufferId:(nonnull NSNumber *)bufferId
            length:(nonnull NSNumber *)length
             host:(nonnull NSString *)host
             port:(nonnull NSNumber *)port
         resolver:(nonnull RCTPromiseResolveBlock)resolve
         rejecter:(nonnull RCTPromiseRejectBlock)reject;

// Socket registration for direct messages
- (void)registerDirectMessages:(nonnull NSNumber *)socketId
                      resolver:(nonnull RCTPromiseResolveBlock)resolve
                      rejecter:(nonnull RCTPromiseRejectBlock)reject;

- (void)unregisterDirectMessages:(nonnull NSNumber *)socketId
                        resolver:(nonnull RCTPromiseResolveBlock)resolve
                        rejecter:(nonnull RCTPromiseRejectBlock)reject;

@end

// C++ interface for JSI integration
class UDPDirectModuleImpl {
public:
  UDPDirectModuleImpl(Runtime& rt);
  ~UDPDirectModuleImpl();
  
  // Buffer management
  std::shared_ptr<SharedBufferHostObject> createBuffer(size_t size);
  void releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer);
  
  // Direct UDP operations
  void sendDirect(int socketId, std::shared_ptr<SharedBufferHostObject> buffer, 
                  const std::string& address, int port);
  
  // Socket registration
  void registerDirectSocket(int socketId);
  void unregisterDirectSocket(int socketId);
  
private:
  Runtime& runtime_;
  std::unordered_map<int, bool> direct_sockets_;
};

// Install the module into the JSI runtime
void installUDPDirectModule(Runtime& rt); 
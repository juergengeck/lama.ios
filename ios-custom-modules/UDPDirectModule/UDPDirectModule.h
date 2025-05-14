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
 * UDPDirectModule.h - Header for the UDPDirect native module
 * 
 * This module provides high-performance UDP socket functionality with direct 
 * memory buffer access. It implements a JSI-based API to eliminate overhead
 * of the React Native bridge.
 */

#pragma once

// Include our compatibility headers first to ensure proper macro definitions
#include "UDPDirectModuleCompat.h"

// React Native includes and Objective-C specific parts
#ifdef __OBJC__
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <Foundation/Foundation.h>

// Import our shared protocol definition instead of redefining it here
#import "../UDPModule/RCTModuleProviderProtocol.h"
// Import our custom registry macro compatibility file
#import "../UDPModule/RCTNativeModuleRegistryMacro.h"

// Forward declare other needed Objective-C protocols
@protocol RCTTurboModule;

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPDirectModuleObjC
 * 
 * The Objective-C implementation of the UDPDirectModule. This class handles
 * the React Native module interface, event emitting, and buffer management.
 */
@interface UDPDirectModuleObjC : RCTEventEmitter <RCTBridgeModule>

/**
 * Class method to get the module class for registration
 */
+ (Class)moduleClass;

/**
 * Class method to get the module name for registration
 */
+ (NSString *)moduleName;

#pragma mark - Buffer Management API

/**
 * Create a new buffer with the specified size
 * 
 * @param size Size of the buffer to create
 * @return Buffer ID as NSNumber
 */
- (nonnull NSNumber *)createBufferWithSize:(nonnull NSNumber *)size;

/**
 * Release a buffer by ID
 * 
 * @param bufferId ID of the buffer to release
 */
- (void)releaseBufferWithId:(nonnull NSNumber *)bufferId;

/**
 * Get the size of a buffer
 * 
 * @param bufferId ID of the buffer
 * @return Size of the buffer as NSNumber
 */
- (nonnull NSNumber *)getBufferSizeWithId:(nonnull NSNumber *)bufferId;

/**
 * Resize an existing buffer
 * 
 * @param bufferId ID of the buffer to resize
 * @param newSize New size for the buffer
 */
- (void)resizeBufferWithId:(nonnull NSNumber *)bufferId toSize:(nonnull NSNumber *)newSize;

/**
 * Get the data from a buffer
 * 
 * @param bufferId ID of the buffer
 * @return Buffer contents as NSData or nil if not found
 */
- (nullable NSData *)getBufferDataWithId:(nonnull NSNumber *)bufferId;

/**
 * Update buffer contents with new data
 * 
 * @param bufferId ID of the buffer to update
 * @param data New data to put in the buffer
 */
- (void)updateBufferWithId:(nonnull NSNumber *)bufferId withData:(nonnull NSData *)data;

#pragma mark - Direct UDP Operations

/**
 * Send data directly from a buffer to a remote host
 * 
 * @param socketId Socket ID to use for sending
 * @param bufferId Buffer ID containing data to send
 * @param length Number of bytes to send from the buffer
 * @param host Destination IP address
 * @param port Destination port
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)sendDirect:(nonnull NSNumber *)socketId
          bufferId:(nonnull NSNumber *)bufferId
            length:(nonnull NSNumber *)length
             host:(nonnull NSString *)host
             port:(nonnull NSNumber *)port
         resolver:(nonnull RCTPromiseResolveBlock)resolve
         rejecter:(nonnull RCTPromiseRejectBlock)reject;

/**
 * Register a socket for direct message handling
 * 
 * @param socketId Socket ID to register
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)registerDirectMessages:(nonnull NSNumber *)socketId
                      resolver:(nonnull RCTPromiseResolveBlock)resolve
                      rejecter:(nonnull RCTPromiseRejectBlock)reject;

/**
 * Unregister a socket from direct message handling
 * 
 * @param socketId Socket ID to unregister
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)unregisterDirectMessages:(nonnull NSNumber *)socketId
                        resolver:(nonnull RCTPromiseResolveBlock)resolve
                        rejecter:(nonnull RCTPromiseRejectBlock)reject;

@end

NS_ASSUME_NONNULL_END

#endif // End of __OBJC__ block

// C++ interface for JSI integration
#ifdef __cplusplus

// Forward declare the SharedBufferHostObject class
class SharedBufferHostObject;

/**
 * UDPDirectModuleImpl
 * 
 * C++ implementation of the UDPDirectModule that interfaces with the
 * Objective-C module and provides the JSI bindings.
 */
class UDPDirectModuleImpl {
public:
    /**
     * Constructor
     * 
     * @param rt JSI runtime
     * @param objcModule Pointer to the Objective-C module implementation
     */
    UDPDirectModuleImpl(facebook::jsi::Runtime& rt, UDPDirectModuleObjCPointer _Nullable objcModule);
    
    /**
     * Destructor - cleans up socket resources
     */
  ~UDPDirectModuleImpl();
  
    /**
     * Create a new shared buffer of the specified size
     * 
     * @param size Size of the buffer to create
     * @return Shared pointer to the SharedBufferHostObject
     */
  std::shared_ptr<SharedBufferHostObject> createBuffer(size_t size);
    
    /**
     * Release a buffer (typically called by the host object destructor)
     * 
     * @param buffer Shared pointer to the buffer to release
     */
  void releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer);
  
    /**
     * Send data directly from a buffer to a remote host
     * 
     * @param jsiSocketId Socket ID to use for sending
     * @param buffer Shared pointer to the buffer containing data
     * @param address Destination IP address
     * @param port Destination port
     */
  void sendDirect(int jsiSocketId, std::shared_ptr<SharedBufferHostObject> buffer, 
                  const std::string& address, int port);
  
    /**
     * Register a socket for direct message handling
     * 
     * @param jsiSocketId Socket ID to register
     */
  void registerDirectSocket(int jsiSocketId);
    
    /**
     * Unregister a socket from direct message handling
     * 
     * @param jsiSocketId Socket ID to unregister
     */
  void unregisterDirectSocket(int jsiSocketId);
  
private:
    /**
     * The JSI runtime
     */
  facebook::jsi::Runtime& runtime_;
    
    /**
     * Pointer to the Objective-C module instance
     */
    UDPDirectModuleObjCPointer _Nullable objcModuleInstance_; 
    
    /**
     * Map of socket IDs to direct socket status
     */
  std::unordered_map<int, bool> directSockets_;
    
    /**
     * Map of socket IDs to native socket file descriptors
     */
  std::unordered_map<int, int> socketFds_;
    
    /**
     * Create and store a new socket
     * 
     * @return Native socket file descriptor
     */
    int createAndStoreSocket();
};

/**
 * Install the UDPDirectModule into the JSI runtime
 * 
 * @param rt JSI runtime
 * @param objcModule Pointer to the Objective-C module implementation
 */
extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt, UDPDirectModuleObjCPointer _Nullable objcModule);

#endif // __cplusplus 
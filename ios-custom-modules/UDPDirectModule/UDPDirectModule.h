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
 * 
 * DOCUMENTATION:
 * See detailed documentation in:
 * - Overview: ../README-UDP.md
 * - C++ Compatibility: ../UDPModule/CPP-COMPATIBILITY.md
 * - Architecture Diagram: ../../docs/images/udp-architecture.svg
 */

#pragma once   // single include-guard is enough

// Handle VSCode IntelliSense which doesn't properly recognize Objective-C++ code
#ifdef __INTELLISENSE__
  // Provide minimal definitions to satisfy IntelliSense parser
  #define __OBJC__ 1
  #define NS_ASSUME_NONNULL_BEGIN
  #define NS_ASSUME_NONNULL_END
  #define BOOL int
  #define _Nullable
  #define nonnull
  #define nullable
  #define DEPRECATED_MSG_ATTRIBUTE(msg)
  @protocol RCTTurboModule
  @end
  class RCTEventEmitter {};
  typedef void* RCTPromiseResolveBlock;
  typedef void* RCTPromiseRejectBlock;
  typedef int NSInteger;
  class NSData {};
  class NSString {};
  class NSDictionary {};
  class NSNumber {};
  
  // Forward declare JSI types
  namespace facebook {
    namespace jsi {
      class Runtime;
      class HostObject;
      class Object;
      class Value;
      class PropNameID;
    }
    namespace react {
      class TurboModule;
      class CallInvoker;
    }
  }
#endif

// Include our JSI compatibility header first to handle namespace issues
#import "../UDPModule/JSICompat.h"

// Include React's standard headers
#import <Foundation/Foundation.h>
#import <React/RCTEventEmitter.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Include our compatibility headers in the correct order
#import "UDPRCTCompat.h"               // RCT compatibility 
#import "../UDPModule/UDPModuleCompat.h"    // Then the shared module compatibility
#import "UDPDirectModuleCompat.h"      // Then our module-specific compatibility

// ForwardDeclarations for C++ class
#ifdef __cplusplus
class SharedBufferHostObject;
#endif

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPDirectModuleObjC
 * 
 * The Objective-C implementation of the UDPDirectModule. This class handles
 * the React Native module interface, event emitting, and buffer management.
 */
@interface UDPDirectModuleObjC : RCTEventEmitter <RCTTurboModule>

/**
 * Class method to get the module class for registration
 */
+ (Class)moduleClass;

/**
 * Class method to get the module name for registration
 */
+ (NSString *)moduleName;

/**
 * Create a UDP socket
 * 
 * @param options Dictionary of socket options
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)createSocket:(NSDictionary *)options
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject;

/**
 * Close a UDP socket
 *
 * @param socketId Socket ID to close
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)closeSocket:(NSNumber *)socketId
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject;

/**
 * Send data on a UDP socket
 *
 * @param socketId Socket ID to use
 * @param buffer Buffer containing data to send
 * @param port Destination port
 * @param address Destination address
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)send:(NSNumber *)socketId
      buffer:(nonnull NSData *)buffer
        port:(NSNumber *)port
     address:(NSString *)address
     resolve:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject;

/**
 * Send data from an ArrayBuffer on a UDP socket
 *
 * @param socketId Socket ID to use
 * @param bufferId ID of the shared buffer containing data to send
 * @param offset Offset within the buffer to start from
 * @param length Number of bytes to send
 * @param port Destination port
 * @param address Destination address
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)sendFromArrayBuffer:(NSNumber *)socketId
               bufferId:(NSNumber *)bufferId
                     offset:(NSNumber *)offset
                     length:(NSNumber *)length
                       port:(NSNumber *)port
                    address:(NSString *)address
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject;

/**
 * Bind a UDP socket to an address and port
 *
 * @param socketId Socket ID to bind
 * @param port Port to bind to
 * @param address Address to bind to
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)bind:(NSNumber *)socketId
        port:(NSNumber *)port
     address:(NSString *)address
     resolve:(RCTPromiseResolveBlock)resolve
      reject:(RCTPromiseRejectBlock)reject;

/**
 * Join a multicast group
 *
 * @param socketId Socket ID to use
 * @param address Multicast group address to join
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)joinMulticastGroup:(NSNumber *)socketId
                   address:(NSString *)address
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject;

/**
 * Leave a multicast group
 *
 * @param socketId Socket ID to use
 * @param address Multicast group address to leave
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)leaveMulticastGroup:(NSNumber *)socketId
                    address:(NSString *)address
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject;

/**
 * Set broadcast mode on a socket
 *
 * @param socketId Socket ID to modify
 * @param enable Whether to enable broadcast
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)setBroadcast:(NSNumber *)socketId
              enable:(BOOL)enable
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject;

/**
 * ========================================================================
 * DEPRECATED BUFFER API - MIGRATION GUIDE
 * ========================================================================
 * 
 * The following methods are deprecated in favor of the canonical synchronous 
 * buffer API (marked with "Buffer Management API (Canonical API)" below).
 * 
 * Migration mapping:
 * - createSharedArrayBuffer    → createBufferWithSize
 * - releaseSharedArrayBuffer   → releaseBufferWithId  
 * - writeToSharedArrayBuffer   → writeToBufferWithId
 * 
 * For optimal performance, use the JSI-based SharedBufferHostObject directly
 * via the UDPDirectModuleImpl C++ interface for buffer management.
 * ========================================================================
 */

/**
 * Create a shared ArrayBuffer for efficient data transfers
 * 
 * @deprecated Use the synchronous createBufferWithSize method instead,
 * which integrates better with JSI and provides the same functionality
 * without the Promise overhead.
 *
 * @param size Size of the buffer to create in bytes
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)createSharedArrayBuffer:(NSNumber *)size
                        resolve:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
                 DEPRECATED_MSG_ATTRIBUTE("Use createBufferWithSize and JSI SharedBuffer objects instead");

/**
 * Release a shared ArrayBuffer when no longer needed
 *
 * @deprecated Use the synchronous releaseBufferWithId method instead,
 * which integrates better with JSI and provides the same functionality
 * without the Promise overhead.
 *
 * @param bufferId ID of the buffer to release
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)releaseSharedArrayBuffer:(NSNumber *)bufferId
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject
                 DEPRECATED_MSG_ATTRIBUTE("Use releaseBufferWithId instead");

/**
 * Write data to a shared ArrayBuffer
 *
 * @deprecated Use the synchronous writeToBufferWithId method instead,
 * which integrates better with JSI and provides the same functionality
 * without the Promise overhead.
 *
 * @param bufferId ID of the buffer to write to
 * @param data Data to write (string or array)
 * @param offset Offset within the buffer to write at
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)writeToSharedArrayBuffer:(NSNumber *)bufferId
                            data:(id)data
                          offset:(NSNumber *)offset
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject
                 DEPRECATED_MSG_ATTRIBUTE("Use writeToBufferWithId instead");

/**
 * Get diagnostic information about the module
 *
 * @param resolve Promise resolve callback
 * @param reject Promise reject callback
 */
- (void)getDiagnostics:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject;

#pragma mark - Buffer Management API (Canonical API)

/**
 * CANONICAL BUFFER MANAGEMENT API
 * 
 * This is the preferred API for buffer management, optimized for JSI integration.
 * It provides direct, synchronous access to native memory buffers without the
 * overhead of promises or the React Native bridge.
 * 
 * The older promise-based API (createSharedArrayBuffer, etc.) is now deprecated
 * and will be removed in a future release.
 */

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
 * @return Updated size as NSNumber
 */
- (nonnull NSNumber *)resizeBufferWithId:(nonnull NSNumber *)bufferId 
                                 newSize:(nonnull NSNumber *)newSize;

/**
 * Get the data from a buffer
 * 
 * @param bufferId ID of the buffer
 * @return NSData object containing the buffer data
 */
- (nullable NSData *)getBufferDataWithId:(nonnull NSNumber *)bufferId;

/**
 * Write data to a buffer at a specific offset
 * 
 * @param bufferId ID of the buffer
 * @param data Data to write
 * @param offset Offset to write at
 * @return Success flag
 */
- (BOOL)writeToBufferWithId:(nonnull NSNumber *)bufferId 
                       data:(nonnull NSData *)data 
                     offset:(nonnull NSNumber *)offset;

/**
 * Send data directly from a buffer
 * 
 * @param socketId Socket ID to use
 * @param bufferId Buffer ID containing data to send
 * @param address Destination address
 * @param port Destination port
 * @return Bytes sent or error code
 */
- (NSInteger)sendDirectWithSocketId:(nonnull NSNumber *)socketId 
                          bufferId:(nonnull NSNumber *)bufferId 
                           address:(nonnull NSString *)address 
                              port:(nonnull NSNumber *)port;

@end

NS_ASSUME_NONNULL_END

// C++ section - only included when compiled as C++
#ifdef __cplusplus

#include "SharedBufferHostObject.h"

namespace facebook {
namespace react {
  // Export the C++ module implementation
  std::shared_ptr<facebook::react::TurboModule> createUDPDirectModuleModule(
      jsi::Runtime& runtime,
      const std::shared_ptr<facebook::react::CallInvoker>& jsInvoker);
}
}

#pragma mark - C++ Implementation

// Direct pointer definition for Objective-C instance
using UDPDirectModuleObjCPtr = UDPDirectModuleObjC * _Nullable;

/**
 * UDPDirectModuleImpl - C++ implementation of the UDPDirect module
 * 
 * This class provides the JSI interface for the UDPDirect module, allowing
 * direct access to native memory from JavaScript.
 * 
 * IMPORTANT: This implementation uses the canonical synchronous buffer API,
 * not the deprecated promise-based API. All JSI integrations should use
 * these methods for better performance and cleaner code.
 */
class UDPDirectModuleImpl {
public:
    /**
     * Constructor
     * 
     * @param rt JSI runtime
     * @param objcModule Pointer to the Objective-C module implementation
     */
    UDPDirectModuleImpl(facebook::jsi::Runtime& rt, UDPDirectModuleObjC* _Nullable objcModule);
    
    /**
     * Destructor - cleans up socket resources
     */
    ~UDPDirectModuleImpl();
    
    /**
     * Create a direct buffer with the specified size
     * 
     * @param size Size of the buffer in bytes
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
     * @param jsiSocketId Socket ID to use
     * @param buffer Shared pointer to the buffer containing data to send
     * @param address Destination address
     * @param port Destination port
     * @return Bytes sent or error code (negative values indicate errors)
     */
    int sendDirect(int jsiSocketId, std::shared_ptr<SharedBufferHostObject> buffer, 
                  const std::string& address, int port);
  
    /**
     * Set up the JSI functions on the provided object
     * 
     * @param runtime JSI runtime
     * @param object Object to install functions on
     */
    void installJsiFunctions(facebook::jsi::Runtime& runtime, facebook::jsi::Object& object);
    
private:
    /** JSI runtime reference */
    facebook::jsi::Runtime& runtime_;
    
    /** Pointer to the Objective-C module implementation */
    UDPDirectModuleObjC* _Nullable objcModuleInstance_;
};

/**
 * Install the UDPDirect module into a JSI runtime
 * 
 * @param rt JSI runtime
 * @param objcModule Pointer to the Objective-C module implementation
 */
extern "C" void installUDPDirectModule(facebook::jsi::Runtime& rt, UDPDirectModuleObjC* _Nullable objcModule);

#endif // __cplusplus
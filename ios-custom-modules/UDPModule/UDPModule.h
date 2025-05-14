#pragma once

// Include our header fix at the very top to ensure C++ standard library headers are available
// #import "UDPHeaderFix.h"

#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>
// #import "UDPSocketManager.h" // Moved to UDPModule.m
#import "UDPSocketManagerDelegate.h" // Import delegate protocol directly

// Import our shared protocol definition
#import "RCTModuleProviderProtocol.h"
// Import our custom registry macro compatibility file
#import "RCTNativeModuleRegistryMacro.h"

// Forward declaration of UDPModuleBridge and UDPSocketManager
@class UDPModuleBridge;
@class UDPSocketManager; // Added forward declaration

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPModule - React Native bridge for UDPSocketManager
 * 
 * This module acts as a bridge between React Native and the native
 * UDPSocketManager which handles the actual UDP socket operations.
 */
@interface UDPModule : RCTEventEmitter <RCTBridgeModule, UDPSocketManagerDelegate>

// Add class methods required by the RCTModuleProvider protocol
+ (Class)moduleClass;
+ (NSString *)moduleName;

/**
 * Get the shared instance of the UDPModule
 */
+ (instancetype)shared;

/**
 * Create a UDP socket
 * @return The socket ID
 */
- (NSNumber *)createSocket;

/**
 * Bind a socket to a port
 * @param socketId The socket ID
 * @param port The port to bind to
 * @return YES if the socket was bound successfully, NO otherwise
 */
- (BOOL)bindSocket:(NSNumber *)socketId toPort:(NSNumber *)port;

/**
 * Close a socket
 * @param socketId The socket ID
 * @return YES if the socket was closed successfully, NO otherwise
 */
- (BOOL)closeSocket:(NSNumber *)socketId;

#pragma mark - UDPSocketManagerDelegate Methods

/**
 * Called when data is received on a socket
 */
- (void)didReceiveData:(nonnull NSData *)data
          fromAddress:(nonnull NSString *)address
                 port:(uint16_t)port
           onSocketId:(NSInteger)socketId;

/**
 * Called when an error occurs on a socket
 */
- (void)didEncounterError:(nonnull NSError *)error onSocketId:(NSInteger)socketId;

@end

NS_ASSUME_NONNULL_END 
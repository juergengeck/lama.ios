/**
 * UDPModule.h
 * 
 * React Native module for UDP socket operations
 * 
 * DOCUMENTATION:
 * See detailed documentation in:
 * - Overview: ../README-UDP.md
 * - C++ Compatibility: ./CPP-COMPATIBILITY.md
 * - Architecture Diagram: ../../docs/images/udp-architecture.svg
 */

#pragma once

// Include standard Apple headers
#import <Foundation/Foundation.h>

// Include minimal React Native headers
#import <React/RCTEventEmitter.h>
#import <React/RCTBridgeModule.h>

// Include our own socket manager protocol and constants
#import "UDPSocketManagerDelegate.h"
#import "UDPModuleConstants.h"

// Forward declarations
@class UDPSocketManager;

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPModule - React Native module for UDP socket operations
 */
@interface UDPModule : RCTEventEmitter <RCTBridgeModule, UDPSocketManagerDelegate>

/**
 * Get the shared instance of the UDPModule
 */
+ (instancetype)shared;

/**
 * Setup the module with a socket manager
 */
- (void)setSocketManager:(UDPSocketManager *)socketManager;

/**
 * Create a new UDP socket
 */
- (void)createSocket:(NSDictionary<NSString *, id> *)options callback:(RCTResponseSenderBlock)callback;

/**
 * Create socket with a different name for compatibility
 */
- (void)create:(NSDictionary<NSString *, id> *)options callback:(RCTResponseSenderBlock)callback;

/**
 * Bind a socket to a port and address
 */
- (void)bind:(nonnull NSNumber *)cId port:(nonnull NSNumber *)port address:(NSString *)address callback:(RCTResponseSenderBlock)callback;

/**
 * Send data using a socket
 */
- (void)send:(nonnull NSNumber *)cId data:(NSString *)data port:(nonnull NSNumber *)port address:(NSString *)address callback:(RCTResponseSenderBlock)callback;

/**
 * Close a socket
 */
- (void)close:(nonnull NSNumber *)cId callback:(RCTResponseSenderBlock)callback;

/**
 * Set broadcast mode for a socket
 */
- (void)setBroadcast:(nonnull NSNumber *)cId flag:(BOOL)flag callback:(RCTResponseSenderBlock)callback;

/**
 * Join a multicast group
 */
- (void)addMembership:(nonnull NSNumber *)cId address:(NSString *)address callback:(RCTResponseSenderBlock)callback;

/**
 * Leave a multicast group
 */
- (void)dropMembership:(nonnull NSNumber *)cId address:(NSString *)address callback:(RCTResponseSenderBlock)callback;

/**
 * Join a multicast group with interface
 */
- (void)addMembership:(nonnull NSNumber *)cId address:(NSString *)address interfaceAddress:(nullable NSString *)interfaceAddress callback:(RCTResponseSenderBlock)callback;

/**
 * Leave a multicast group with interface
 */
- (void)dropMembership:(nonnull NSNumber *)cId address:(NSString *)address interfaceAddress:(nullable NSString *)interfaceAddress callback:(RCTResponseSenderBlock)callback;

/**
 * Set Time To Live (TTL) for unicast packets
 */
- (void)setTTL:(nonnull NSNumber *)cId ttl:(nonnull NSNumber *)ttl callback:(RCTResponseSenderBlock)callback;

/**
 * Set Multicast Time To Live (TTL)
 */
- (void)setMulticastTTL:(nonnull NSNumber *)cId ttl:(nonnull NSNumber *)ttl callback:(RCTResponseSenderBlock)callback;

/**
 * Set multicast loopback
 */
- (void)setMulticastLoopback:(nonnull NSNumber *)cId flag:(BOOL)flag callback:(RCTResponseSenderBlock)callback;

/**
 * Run module diagnostics
 */
- (void)diagnosticTest:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject;

@end

NS_ASSUME_NONNULL_END 
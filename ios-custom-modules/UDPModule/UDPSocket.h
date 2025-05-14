#pragma once

#import <Foundation/Foundation.h>

// Forward declare instead of importing
@class UDPModule;

/**
 * UDPSocket - Native socket implementation using BSD sockets
 * This class wraps the low-level BSD socket API for UDP
 */
@interface UDPSocket : NSObject

// Socket properties
@property (nonatomic, assign) int socketFd;
@property (nonatomic, strong) NSNumber *socketId;
@property (nonatomic, weak) UDPModule *module;
@property (nonatomic, assign) BOOL broadcastEnabled;
@property (nonatomic, assign) BOOL dataEventHandlerActive;
@property (nonatomic, strong) dispatch_queue_t queue;
@property (nonatomic, assign) BOOL isBound;
@property (nonatomic, assign) BOOL isListening;
@property (nonatomic, assign) uint16_t port;
@property (nonatomic, strong) NSString *address;
@property (nonatomic, assign) uint8_t ttl;
@property (nonatomic, assign) uint8_t multicastTTL;
@property (nonatomic, assign) BOOL multicastLoopbackEnabled;
@property (nonatomic, strong) NSMutableArray<NSString *> *memberships;
@property (nonatomic, assign) BOOL hasBeenClosed;

/**
 * Initialize with a socket ID and reference to the module
 */
- (instancetype)initWithSocketId:(NSNumber *)socketId module:(UDPModule *)module;

/**
 * Default initializer to be used by UDPSocketManager
 */
- (instancetype)init;

/**
 * Bind the socket to the specified port and address
 */
- (BOOL)bindToPort:(uint16_t)port address:(NSString *)address;

/**
 * Send data to the specified host and port
 */
- (NSInteger)sendData:(NSData *)data toHost:(NSString *)host port:(uint16_t)port;

/**
 * Close the socket
 */
- (void)close;

/**
 * Enable or disable broadcast
 */
- (void)setBroadcastEnabled:(BOOL)enabled;

/**
 * Add to multicast group
 */
- (void)addToMulticastGroup:(NSString *)multicastAddress onInterface:(NSString *)interfaceAddress;

/**
 * Remove from multicast group
 */
- (void)removeFromMulticastGroup:(NSString *)multicastAddress onInterface:(NSString *)interfaceAddress;

/**
 * Set time to live (TTL)
 */
- (void)setTimeToLive:(uint8_t)ttl;

/**
 * Set multicast time to live (TTL)
 */
- (void)setMulticastTimeToLive:(uint8_t)ttl;

/**
 * Set multicast loopback
 */
- (void)setMulticastLoopback:(BOOL)enabled;

/**
 * Get socket address info
 */
- (NSDictionary *)getSocketAddress;

/**
 * Activate data event handler
 */
- (void)activateDataEventHandler;

@end
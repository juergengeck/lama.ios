#pragma once

#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * UDPSocketManagerDelegate Protocol
 * 
 * This protocol defines the methods that a delegate of UDPSocketManager should implement
 * to receive notifications about UDP data and errors.
 */
@protocol UDPSocketManagerDelegate <NSObject>

/**
 * Called when data is received on a socket
 *
 * @param data The received UDP datagram as NSData
 * @param address The sender's IP address as a string
 * @param port The sender's port number
 * @param socketId The ID of the socket that received the data
 */
- (void)didReceiveData:(nonnull NSData *)data
           fromAddress:(nonnull NSString *)address
                  port:(uint16_t)port
            onSocketId:(NSInteger)socketId;

/**
 * Called when an error occurs on a socket
 *
 * @param error The error that occurred
 * @param socketId The ID of the socket where the error occurred
 */
- (void)didEncounterError:(nonnull NSError *)error onSocketId:(NSInteger)socketId;

@end

NS_ASSUME_NONNULL_END 
#import <Foundation/Foundation.h>
#import "UDPSocketManagerDelegate.h"
#import "UDPModuleConstants.h"

NS_ASSUME_NONNULL_BEGIN

// Forward declaration
@class UDPSocket;

/**
 * UDPSocketManager provides a native UDP socket implementation
 * that is completely independent of React Native.
 *
 * This class can be used directly by any iOS application.
 */
@interface UDPSocketManager : NSObject

/**
 * Delegate to receive UDP events
 */
@property (nonatomic, weak, nullable) id<UDPSocketManagerDelegate> delegate;

/**
 * Get shared singleton instance
 */
+ (instancetype)sharedManager;

/**
 * Create a new UDP socket
 * @param options Configuration options
 * @param error Error pointer
 * @return Socket ID or -1 on failure
 */
- (NSInteger)createSocketWithOptions:(nullable NSDictionary<NSString *, id> *)options 
                               error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Bind a socket to a port and address
 * @param socketId Socket ID
 * @param port Port to bind to
 * @param address Address to bind to
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)bindSocket:(NSInteger)socketId 
            toPort:(uint16_t)port 
           address:(nonnull NSString *)address 
             error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Send data from a socket
 * @param socketId Socket ID
 * @param data Data to send
 * @param port Destination port
 * @param address Destination address
 * @param error Error pointer
 * @return Number of bytes sent or -1 on failure
 */
- (NSInteger)sendFromSocket:(NSInteger)socketId 
                       data:(nonnull NSData *)data 
                     toPort:(uint16_t)port 
                    address:(nonnull NSString *)address 
                      error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Close a socket
 * @param socketId Socket ID
 * @return YES on success, NO on failure
 */
- (BOOL)closeSocket:(NSInteger)socketId;

/**
 * Start listening on a socket
 * @param socketId Socket ID
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)startListeningOnSocket:(NSInteger)socketId 
                         error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Set broadcast flag on a socket
 * @param flag Broadcast flag
 * @param socketId Socket ID
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)setBroadcast:(BOOL)flag 
            onSocket:(NSInteger)socketId 
               error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Add membership to a multicast group
 * @param socketId Socket ID
 * @param multicastAddress Multicast group address
 * @param interfaceAddress Interface address
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)addMembershipOnSocket:(NSInteger)socketId 
             multicastAddress:(nonnull NSString *)multicastAddress 
            interfaceAddress:(nonnull NSString *)interfaceAddress 
                       error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Drop membership from a multicast group
 * @param socketId Socket ID
 * @param multicastAddress Multicast group address
 * @param interfaceAddress Interface address
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)dropMembershipOnSocket:(NSInteger)socketId 
              multicastAddress:(nonnull NSString *)multicastAddress 
             interfaceAddress:(nonnull NSString *)interfaceAddress 
                        error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Set TTL on a socket
 * @param ttl TTL value
 * @param socketId Socket ID
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)setTTL:(uint8_t)ttl 
      onSocket:(NSInteger)socketId 
         error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Set multicast TTL on a socket
 * @param ttl TTL value
 * @param socketId Socket ID
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)setMulticastTTL:(uint8_t)ttl 
               onSocket:(NSInteger)socketId 
                  error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Set multicast loopback on a socket
 * @param flag Loopback flag
 * @param socketId Socket ID
 * @param error Error pointer
 * @return YES on success, NO on failure
 */
- (BOOL)setMulticastLoopback:(BOOL)flag 
                    onSocket:(NSInteger)socketId 
                       error:(NSError * __autoreleasing _Nullable * _Nullable)error;

/**
 * Get address information for a socket
 * @param socketId Socket ID
 * @param error Error pointer
 * @return Dictionary with address information or nil on failure
 */
- (nullable NSDictionary<NSString *, id> *)getAddressForSocket:(NSInteger)socketId 
                                         error:(NSError * __autoreleasing _Nullable * _Nullable)error;

@end

NS_ASSUME_NONNULL_END 
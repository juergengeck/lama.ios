#import "UDPSocketManager.h"
#import <arpa/inet.h>
#import <sys/socket.h>
#import <ifaddrs.h>
#import <netdb.h>
#import <unistd.h>
#import <React/RCTLog.h>

@interface UDPSocketManager ()

@property (nonatomic, strong) NSMutableDictionary<NSNumber *, NSNumber *> *sockets;
@property (nonatomic, strong) NSMutableDictionary<NSNumber *, NSRunLoop *> *socketRunLoops;
@property (nonatomic, strong) NSMutableDictionary<NSNumber *, NSThread *> *socketThreads;

@end

@implementation UDPSocketManager

+ (instancetype)sharedManager {
    static UDPSocketManager *_sharedManager = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        _sharedManager = [[UDPSocketManager alloc] init];
    });
    return _sharedManager;
}

- (instancetype)init {
    self = [super init];
    if (self) {
        _sockets = [NSMutableDictionary dictionary];
        _socketRunLoops = [NSMutableDictionary dictionary];
        _socketThreads = [NSMutableDictionary dictionary];
    }
    return self;
}

- (NSInteger)createSocketWithOptions:(nullable NSDictionary *)options error:(NSError * _Nullable * _Nullable)error {
    // Create a UDP socket
    int socketFD = socket(AF_INET, SOCK_DGRAM, 0);
    if (socketFD < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:socketFD 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to create socket"}];
        }
        return -1;
    }
    
    // Generate a unique socket ID 
    NSInteger socketId = socketFD;
    
    // Store the socket
    @synchronized(self.sockets) {
        self.sockets[@(socketId)] = @(socketFD);
    }
    
    return socketId;
}

- (BOOL)bindSocket:(NSInteger)socketId toPort:(uint16_t)port address:(nonnull NSString *)address error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set up the socket address
    struct sockaddr_in sin;
    memset(&sin, 0, sizeof(sin));
    sin.sin_family = AF_INET;
    sin.sin_port = htons(port);
    
    if ([address isEqualToString:@"0.0.0.0"]) {
        sin.sin_addr.s_addr = htonl(INADDR_ANY);
    } else {
        sin.sin_addr.s_addr = inet_addr([address UTF8String]);
    }
    
    // Bind the socket
    int bindResult = bind(socketFD, (struct sockaddr *)&sin, sizeof(sin));
    if (bindResult < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:bindResult 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to bind socket"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)startListeningOnSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    // Already listening?
    if (self.socketThreads[@(socketId)]) {
        return YES;
    }
    
    // Start a background thread for this socket
    NSThread *thread = [[NSThread alloc] initWithBlock:^{
        NSRunLoop *runLoop = [NSRunLoop currentRunLoop];
        
        // Store the run loop
        @synchronized(self.socketRunLoops) {
            self.socketRunLoops[@(socketId)] = runLoop;
        }
        
        // Create a source to listen for socket data
        int socketFD = [socketFDNumber intValue];
        
        // Create socket context with the socketId as info
        CFSocketContext socketContext = {0, (void*)(uintptr_t)socketId, NULL, NULL, NULL};
        
        CFSocketRef socket = CFSocketCreateWithNative(kCFAllocatorDefault, 
                                                     socketFD, 
                                                     kCFSocketReadCallBack, 
                                                     [self createSocketCallbackWithSocketId:socketId], 
                                                     &socketContext);
        
        if (socket) {
            CFRunLoopSourceRef source = CFSocketCreateRunLoopSource(kCFAllocatorDefault, socket, 0);
            if (source) {
                CFRunLoopAddSource(CFRunLoopGetCurrent(), source, kCFRunLoopDefaultMode);
                CFRelease(source);
            }
            // Don't close the socket when CFSocket is invalidated
            CFSocketSetSocketFlags(socket, CFSocketGetSocketFlags(socket) & ~kCFSocketCloseOnInvalidate);
            CFRelease(socket);
        }
        
        // Run the loop
        [runLoop run];
    }];
    
    thread.name = [NSString stringWithFormat:@"UDPSocketManager-Socket-%ld", (long)socketId];
    
    // Store the thread
    @synchronized(self.socketThreads) {
        self.socketThreads[@(socketId)] = thread;
    }
    
    // Start the thread
    [thread start];
    
    return YES;
}

- (CFSocketCallBack)createSocketCallbackWithSocketId:(NSInteger)socketId {
    // We can't use blocks directly as CFSocketCallBack, we need to use a C function
    return SocketCallback;
}
    
// Static C function to act as socket callback
static void SocketCallback(CFSocketRef s, CFSocketCallBackType type, CFDataRef address, const void *data, void *info) {
        if (type != kCFSocketReadCallBack) {
            return;
        }
        
    int socketFD = CFSocketGetNative(s);
    NSInteger socketId = (NSInteger)info;
    
    // Get the UDPSocketManager singleton
    UDPSocketManager *manager = [UDPSocketManager sharedManager];
    if (!manager) {
            return;
        }
        
        // Create a buffer to receive data
        uint8_t buffer[65536];
        struct sockaddr_in sin;
        socklen_t sinLen = sizeof(sin);
        
        // Receive the data
        ssize_t bytesRead = recvfrom(socketFD, buffer, sizeof(buffer), 0, (struct sockaddr *)&sin, &sinLen);
        
        if (bytesRead > 0) {
            // Create a data object with the received bytes
        NSData *receivedData = [NSData dataWithBytes:buffer length:bytesRead];
            
            // Get the address as a string
            char addrStr[INET_ADDRSTRLEN];
            inet_ntop(AF_INET, &sin.sin_addr, addrStr, sizeof(addrStr));
            NSString *address = [NSString stringWithUTF8String:addrStr];
            
            // Get the port
            uint16_t port = ntohs(sin.sin_port);
            
            // Call the delegate if it exists (using main thread)
        if (manager.delegate && [manager.delegate respondsToSelector:@selector(didReceiveData:fromAddress:port:onSocketId:)]) {
                dispatch_async(dispatch_get_main_queue(), ^{
                [manager.delegate didReceiveData:receivedData 
                                           fromAddress:address 
                                                  port:port 
                                            onSocketId:socketId];
                });
            }
        } else if (bytesRead < 0) {
            // Error receiving data
            NSError *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                                 code:(int)bytesRead 
                                             userInfo:@{NSLocalizedDescriptionKey: @"Error receiving data"}];
            
            // Call the delegate if it exists
        if (manager.delegate && [manager.delegate respondsToSelector:@selector(didEncounterError:onSocketId:)]) {
                dispatch_async(dispatch_get_main_queue(), ^{
                [manager.delegate didEncounterError:error onSocketId:socketId];
                });
            }
        }
}

- (NSInteger)sendFromSocket:(NSInteger)socketId data:(nonnull NSData *)data toPort:(uint16_t)port address:(nonnull NSString *)address error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return -1;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set up the destination address
    struct sockaddr_in sin;
    memset(&sin, 0, sizeof(sin));
    sin.sin_family = AF_INET;
    sin.sin_port = htons(port);
    sin.sin_addr.s_addr = inet_addr([address UTF8String]);
    
    // Send the data
    ssize_t bytesSent = sendto(socketFD, data.bytes, data.length, 0, (struct sockaddr *)&sin, sizeof(sin));
    
    if (bytesSent < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:(int)bytesSent 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to send data"}];
        }
        return -1;
    }
    
    return bytesSent;
}

- (BOOL)closeSocket:(NSInteger)socketId {
    NSNumber *socketFDNumber = nil;
    NSThread *thread = nil;
    NSRunLoop *runLoop = nil;
    
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
        if (!socketFDNumber) {
            return NO;
        }
        [self.sockets removeObjectForKey:@(socketId)];
    }
    
    @synchronized(self.socketThreads) {
        thread = self.socketThreads[@(socketId)];
        [self.socketThreads removeObjectForKey:@(socketId)];
    }
    
    @synchronized(self.socketRunLoops) {
        runLoop = self.socketRunLoops[@(socketId)];
        [self.socketRunLoops removeObjectForKey:@(socketId)];
    }
    
    // Stop the run loop
    if (runLoop && thread && thread.isExecuting) {
        [runLoop performSelector:@selector(stop) onThread:thread withObject:nil waitUntilDone:NO];
    }
    
    // Close the socket
    int socketFD = [socketFDNumber intValue];
    close(socketFD);
    
    return YES;
}

- (BOOL)setBroadcast:(BOOL)flag onSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set the SO_BROADCAST option
    int broadcastEnable = flag ? 1 : 0;
    int result = setsockopt(socketFD, SOL_SOCKET, SO_BROADCAST, &broadcastEnable, sizeof(broadcastEnable));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to set broadcast option"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)addMembershipOnSocket:(NSInteger)socketId multicastAddress:(nonnull NSString *)multicastAddress interfaceAddress:(nonnull NSString *)interfaceAddress error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set up the multicast membership
    struct ip_mreq mreq;
    mreq.imr_multiaddr.s_addr = inet_addr([multicastAddress UTF8String]);
    mreq.imr_interface.s_addr = inet_addr([interfaceAddress UTF8String]);
    
    // Add the membership
    int result = setsockopt(socketFD, IPPROTO_IP, IP_ADD_MEMBERSHIP, &mreq, sizeof(mreq));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to add multicast membership"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)dropMembershipOnSocket:(NSInteger)socketId multicastAddress:(nonnull NSString *)multicastAddress interfaceAddress:(nonnull NSString *)interfaceAddress error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set up the multicast membership
    struct ip_mreq mreq;
    mreq.imr_multiaddr.s_addr = inet_addr([multicastAddress UTF8String]);
    mreq.imr_interface.s_addr = inet_addr([interfaceAddress UTF8String]);
    
    // Drop the membership
    int result = setsockopt(socketFD, IPPROTO_IP, IP_DROP_MEMBERSHIP, &mreq, sizeof(mreq));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to drop multicast membership"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)setTTL:(uint8_t)ttl onSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set the IP_TTL option
    int result = setsockopt(socketFD, IPPROTO_IP, IP_TTL, &ttl, sizeof(ttl));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to set TTL"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)setMulticastTTL:(uint8_t)ttl onSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set the IP_MULTICAST_TTL option
    int result = setsockopt(socketFD, IPPROTO_IP, IP_MULTICAST_TTL, &ttl, sizeof(ttl));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to set multicast TTL"}];
        }
        return NO;
    }
    
    return YES;
}

- (BOOL)setMulticastLoopback:(BOOL)flag onSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return NO;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Set the IP_MULTICAST_LOOP option
    u_char loop = flag ? 1 : 0;
    int result = setsockopt(socketFD, IPPROTO_IP, IP_MULTICAST_LOOP, &loop, sizeof(loop));
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to set multicast loopback"}];
        }
        return NO;
    }
    
    return YES;
}

- (nullable NSDictionary *)getAddressForSocket:(NSInteger)socketId error:(NSError * _Nullable * _Nullable)error {
    NSNumber *socketFDNumber = nil;
    @synchronized(self.sockets) {
        socketFDNumber = self.sockets[@(socketId)];
    }
    
    if (!socketFDNumber) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:-1 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Socket not found"}];
        }
        return nil;
    }
    
    int socketFD = [socketFDNumber intValue];
    
    // Get the local address
    struct sockaddr_in sin;
    socklen_t len = sizeof(sin);
    int result = getsockname(socketFD, (struct sockaddr *)&sin, &len);
    
    if (result < 0) {
        if (error) {
            *error = [NSError errorWithDomain:@"UDPSocketManagerErrorDomain" 
                                         code:result 
                                     userInfo:@{NSLocalizedDescriptionKey: @"Failed to get socket address"}];
        }
        return nil;
    }
    
    // Convert the address to a string
    char addrStr[INET_ADDRSTRLEN];
    inet_ntop(AF_INET, &sin.sin_addr, addrStr, sizeof(addrStr));
    NSString *address = [NSString stringWithUTF8String:addrStr];
    
    // Get the port
    uint16_t port = ntohs(sin.sin_port);
    
    // Return the address info
    return @{
        @"address": address,
        @"port": @(port),
        @"family": @"IPv4"
    };
}

@end 
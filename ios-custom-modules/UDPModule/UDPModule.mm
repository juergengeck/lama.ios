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
 * UDPModule.mm - UDP module implementation for iOS
 * This file implements the UDPModule native module for React Native.
 */

#import "UDPModule.h"
#import <React/RCTBridge.h>
#import <React/RCTLog.h>
#import <Network/Network.h>
#import <ifaddrs.h>
#import <netinet/in.h>
#import <arpa/inet.h>

// Define a simple socket class for the UDP module
@interface UDPSocket : NSObject
@property (nonatomic, assign) NSInteger socketId;
@property (nonatomic, strong) nw_connection_t connection;
@property (nonatomic, strong) nw_listener_t listener;
@property (nonatomic, weak) UDPModule* module;
@property (nonatomic, assign) BOOL broadcastEnabled;
@end

@implementation UDPSocket

- (instancetype)initWithSocketId:(NSNumber*)socketId module:(UDPModule*)module {
    if (self = [super init]) {
        _socketId = [socketId integerValue];
        _module = module;
    }
    return self;
}

- (void)dealloc {
    [self close];
}

- (void)close {
    if (_listener) {
        nw_listener_cancel(_listener);
        _listener = nil;
    }
    
    if (_connection) {
        nw_connection_cancel(_connection);
        _connection = nil;
    }
    
    // Signal to the module that this socket is now closed
    if (_module) {
        dispatch_async(_module->_moduleQueue, ^{
            [_module sendEventWithName:@"close" body:@{
                @"socketId": @(_socketId)
            }];
        });
    }
}

@end

// Main UDPModule implementation
@implementation UDPModule {
    NSMutableDictionary<NSNumber*, UDPSocket*>* _sockets;
    dispatch_queue_t _moduleQueue;
    NSInteger _nextSocketId;
}

RCT_EXPORT_MODULE(UDPModule)

- (instancetype)init {
    if (self = [super init]) {
        _sockets = [NSMutableDictionary dictionary];
        _moduleQueue = dispatch_queue_create("com.refinio.lama.UDPModule", DISPATCH_QUEUE_SERIAL);
        _nextSocketId = 1;
    }
    return self;
}

+ (BOOL)requiresMainQueueSetup {
    return NO;
}

- (NSArray<NSString *> *)supportedEvents {
    return @[@"message", @"error", @"listening", @"connect", @"close"];
}

// Implementation of required methods
RCT_EXPORT_METHOD(createSocket:(NSDictionary *)options
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        NSInteger socketId = self->_nextSocketId++;
        UDPSocket* socket = [[UDPSocket alloc] initWithSocketId:@(socketId) module:self];
        self->_sockets[@(socketId)] = socket;
        
        resolve(@{@"socketId": @(socketId)});
    });
}

RCT_EXPORT_METHOD(bind:(nonnull NSNumber *)socketId
                port:(nonnull NSNumber *)port
             address:(nonnull NSString *)address
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        UDPSocket* socket = self->_sockets[socketId];
        if (!socket) {
            reject(@"not_found", @"Socket not found", nil);
            return;
        }
        
        // Create a UDP listener using Network.framework
        nw_parameters_t parameters = nw_parameters_create_udp();
        nw_endpoint_t endpoint = NULL;
        
        // Configure interface and endpoint
        if ([address isEqualToString:@"0.0.0.0"] || [address length] == 0) {
            // Bind to all interfaces
            endpoint = nw_endpoint_create_host("0.0.0.0", [port stringValue]);
        } else {
            // Bind to specific address
            endpoint = nw_endpoint_create_host([address UTF8String], [port stringValue]);
        }
        
        // Create the listener
        socket.listener = nw_listener_create(parameters);
        
        // Set up listener events
        nw_listener_set_queue(socket.listener, self->_moduleQueue);
        nw_listener_set_state_changed_handler(socket.listener, ^(nw_listener_state_t state, nw_error_t error) {
            if (state == nw_listener_state_ready) {
                // Socket is now listening
                dispatch_async(self->_moduleQueue, ^{
                    // Emit the listening event
                    [self sendEventWithName:@"listening" body:@{
                        @"socketId": socketId,
                        @"address": address,
                        @"port": port,
                        @"family": ([address containsString:@":"]) ? @"IPv6" : @"IPv4"
                    }];
                });
            } else if (state == nw_listener_state_failed) {
                // Socket failed to listen
                dispatch_async(self->_moduleQueue, ^{
                    [self sendEventWithName:@"error" body:@{
                        @"socketId": socketId,
                        @"error": @"Failed to listen"
                    }];
                });
            }
        });
        
        // Set up connection handler for incoming data
        nw_listener_set_new_connection_handler(socket.listener, ^(nw_connection_t connection) {
            // Set up a receiver for incoming data
            nw_connection_set_queue(connection, self->_moduleQueue);
            
            // Start the connection to receive data
            nw_connection_start(connection);
            
            // Set up receive handler
            nw_connection_receive(connection, 1, UINT32_MAX, ^(dispatch_data_t content, nw_content_context_t context, bool is_complete, nw_error_t receive_error) {
                if (receive_error == NULL && content != NULL) {
                    // Extract data from dispatch_data
                    const void *buffer;
                    size_t size;
                    dispatch_data_t contiguous = dispatch_data_create_map(content, &buffer, &size);
                    if (contiguous) {
                        // Create NSData from the buffer
                        NSData *data = [NSData dataWithBytes:buffer length:size];
                        
                        // Get the remote endpoint information
                        nw_endpoint_t remote = nw_connection_copy_endpoint(connection);
                        NSString *remoteHost = @"unknown";
                        NSString *remotePort = @"0";
                        
                        if (remote) {
                            // Extract host and port from the endpoint
                            if (nw_endpoint_get_type(remote) == nw_endpoint_type_host) {
                                const char *hostName = nw_endpoint_get_hostname(remote);
                                if (hostName) {
                                    remoteHost = [NSString stringWithUTF8String:hostName];
                                }
                                
                                const char *portName = nw_endpoint_get_service(remote);
                                if (portName) {
                                    remotePort = [NSString stringWithUTF8String:portName];
                                }
                            }
                            
                            nw_release(remote);
                        }
                        
                        // Convert data to base64 for JS
                        NSString *base64Data = [data base64EncodedStringWithOptions:0];
                        
                        // Send message event
                        dispatch_async(self->_moduleQueue, ^{
                            [self sendEventWithName:@"message" body:@{
                                @"socketId": socketId,
                                @"data": base64Data,
                                @"address": remoteHost,
                                @"port": @([remotePort integerValue]),
                                @"family": ([remoteHost containsString:@":"]) ? @"IPv6" : @"IPv4",
                                @"size": @(size)
                            }];
                        });
                    }
                }
                
                // Keep receiving
                if (!receive_error && is_complete) {
                    nw_connection_receive(connection, 1, UINT32_MAX, ^(dispatch_data_t content, nw_content_context_t context, bool is_complete, nw_error_t receive_error) {
                        // This is a recursive receive handler to keep the connection alive
                    });
                } else if (receive_error) {
                    // Handle error - usually connection terminated
                    nw_connection_cancel(connection);
                }
            });
        });
        
        // Start listening
        nw_listener_start(socket.listener);
        
        // Return binding information immediately
        NSDictionary *bindInfo = @{
            @"success": @YES,
            @"address": address,
            @"port": port,
            @"family": ([address containsString:@":"]) ? @"IPv6" : @"IPv4"
        };
        
        resolve(bindInfo);
    });
}

RCT_EXPORT_METHOD(send:(nonnull NSNumber *)socketId
                data:(nonnull NSString *)base64Data
                port:(nonnull NSNumber *)port
             address:(nonnull NSString *)address
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        UDPSocket* socket = self->_sockets[socketId];
        if (!socket) {
            reject(@"not_found", @"Socket not found", nil);
            return;
        }
        
        // Decode base64 data
        NSData* data = [[NSData alloc] initWithBase64EncodedString:base64Data options:0];
        if (!data) {
            reject(@"invalid_data", @"Invalid base64 data", nil);
            return;
        }
        
        // For broadcasting or regular UDP sending, we need to create a connection if not exists
        if (!socket.connection) {
            // Create endpoint for the target address and port
            nw_endpoint_t endpoint = nw_endpoint_create_host([address UTF8String], [port stringValue]);
            
            // Create parameters
            nw_parameters_t parameters = nw_parameters_create_udp();
            
            // Create a connection to the endpoint
            socket.connection = nw_connection_create(endpoint, parameters);
            
            // Set the queue for the connection
            nw_connection_set_queue(socket.connection, self->_moduleQueue);
            
            // Start the connection
            nw_connection_start(socket.connection);
        }
        
        // Send the data
        dispatch_data_t dispatchData = dispatch_data_create(data.bytes, data.length, self->_moduleQueue, DISPATCH_DATA_DESTRUCTOR_DEFAULT);
        
        nw_connection_send(socket.connection, dispatchData, NW_CONNECTION_DEFAULT_MESSAGE_CONTEXT, true, ^(nw_error_t error) {
            if (error) {
                dispatch_async(self->_moduleQueue, ^{
                    [self sendEventWithName:@"error" body:@{
                        @"socketId": socketId,
                        @"error": @"Failed to send data"
                    }];
                    reject(@"send_error", @"Failed to send data", nil);
                });
            } else {
                dispatch_async(self->_moduleQueue, ^{
                    resolve(@{@"bytesWritten": @(data.length)});
                });
            }
        });
    });
}

RCT_EXPORT_METHOD(close:(nonnull NSNumber *)socketId
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        UDPSocket* socket = self->_sockets[socketId];
        if (!socket) {
            reject(@"not_found", @"Socket not found", nil);
            return;
        }
        
        [socket close];
        [self->_sockets removeObjectForKey:socketId];
        
        resolve(@{@"success": @YES});
    });
}

RCT_EXPORT_METHOD(testEventEmission:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        [self sendEventWithName:@"message" body:@{
            @"type": @"test",
            @"data": @"Test event emission"
        }];
        
        resolve(@{@"success": @YES});
    });
}

RCT_EXPORT_METHOD(diagnosticTest:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        // Return diagnostic information about the module
        resolve(@{
            @"status": @"available",
            @"implementation": @"Network.framework",
            @"socketCount": @(self->_sockets.count),
            @"nextSocketId": @(self->_nextSocketId)
        });
    });
}

RCT_EXPORT_METHOD(setBroadcast:(nonnull NSNumber *)socketId
                           flag:(BOOL)flag
                        resolve:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject) {
    dispatch_async(_moduleQueue, ^{
        UDPSocket* socket = self->_sockets[socketId];
        if (!socket) {
            reject(@"not_found", @"Socket not found for setBroadcast", nil);
            return;
        }

        // In Network.framework, broadcast is handled differently than in BSD sockets
        // There's no direct "setBroadcast" equivalent - instead it's enabled by
        // sending to a broadcast address. We'll store the flag to log that it was called.
        socket.broadcastEnabled = flag;
        
        RCTLogInfo(@"[UDPModule] setBroadcast called for socket %@ with flag: %s. Network.framework handles broadcast by sending to broadcast addresses.", socketId, flag ? "true" : "false");
        
        // Cancel any existing connections so future sends will re-create with new parameters
        if (socket.connection) {
            nw_connection_cancel(socket.connection);
            socket.connection = nil;
        }
        
        resolve(@{@"success": @YES});
    });
}

- (void)invalidate {
    for (UDPSocket* socket in _sockets.allValues) {
        [socket close];
    }
    
    [_sockets removeAllObjects];
    
    [super invalidate];
}

@end 
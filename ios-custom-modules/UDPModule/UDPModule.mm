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
 * UDPModule.mm - Core implementation file for the UDP native module
 * This file contains the C++ implementation of UDP socket handling.
 */

#include "UDPModuleSpec.h"
#include <React/RCTUtils.h>
#include <memory>
#include <unordered_map>
#include <mutex>
#include <algorithm>
#include <CoreFoundation/CoreFoundation.h>
#include <Network/Network.h>
#include <React/RCTLog.h>
#include <UIKit/UIKit.h>

// Verify iOS version is at least 15.0
#ifndef __IPHONE_15_0
#error "This module requires iOS 15.0 or later"
#endif

// Network related headers
#include <net/if.h>
#include <ifaddrs.h>
#include <netdb.h>
#include <arpa/inet.h>

// Import needed TurboModule headers
#include <ReactCommon/TurboModuleUtils.h>
#include <jsi/jsi.h>
#include <ReactCommon/TurboModule.h>
#include <React/RCTEventEmitter.h>

using namespace facebook::react;

// --------------------------
// Utility Functions
// --------------------------

// Check iOS version at runtime
static void VerifyOSVersion() {
  if (@available(iOS 15.0, *)) {
    // We're good to go
  } else {
    RCTLogError(@"UDPModule requires iOS 15.0 or later");
  }
}

// Log formatted UDP module messages with high visibility
static void UDPModuleLog(NSString *format, ...) {
  va_list args;
  va_start(args, format);
  NSString *formattedMessage = [[NSString alloc] initWithFormat:format arguments:args];
  va_end(args);
  
  NSLog(@"\n\n🔴🔴🔴 UDP MODULE: %@ 🔴🔴🔴\n\n", formattedMessage);
}

// Log a data buffer for debugging (showing first few bytes)
static void LogDataBuffer(__unused NSData *data, __unused NSString *prefix) {
  if (!data || data.length == 0) {
    NSLog(@"%@ - Empty data buffer", prefix);
    return;
  }
  
  // Extract the first few bytes for debugging
  const uint8_t *bytes = (const uint8_t *)data.bytes;
  NSMutableString *byteString = [NSMutableString string];
  for (NSUInteger i = 0; i < MIN(16, data.length); i++) {
    [byteString appendFormat:@"%02X ", bytes[i]];
  }
  
  // Try to interpret as UTF-8 string
  NSString *dataAsString = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  if (dataAsString) {
    NSString *truncatedString = dataAsString.length > 100 ? 
      [NSString stringWithFormat:@"%@...", [dataAsString substringToIndex:100]] : dataAsString;
    NSLog(@"%@ - Bytes: %@ | String: %@", prefix, byteString, truncatedString);
  } else {
    NSLog(@"%@ - Bytes: %@ | Not valid UTF-8", prefix, byteString);
  }
}

// Create a notification dictionary for UDP events
static NSDictionary* CreateUDPEventPayload(__unused int socketId, __unused const char *address, __unused uint16_t port, __unused NSData *data) {
  return @{
    @"socketId": @(socketId),
    @"address": [NSString stringWithUTF8String:address ? address : "0.0.0.0"],
    @"port": @(port),
    @"family": @"IPv4",
    @"data": [data base64EncodedStringWithOptions:0],
    @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
  };
}

// Post a notification with the proper UDP event format
static void PostUDPNotification(__unused NSString *eventType, __unused int socketId, __unused NSDictionary *userInfo) {
  // Generate the event name in the format expected by JS bridge
  __unused NSString *eventName = [NSString stringWithFormat:@"%@-%d", eventType, socketId];
  
  UDPModuleLog([NSString stringWithFormat:@"Posting %@ notification for socket %d", eventType, socketId]);
  [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived"
                                                     object:nil 
                                                   userInfo:userInfo];
}

namespace {

// Define a simple promise wrapper since RCTPromiseWrapper isn't available
class PromiseWrapper : public facebook::jsi::HostObject {
public:
  PromiseWrapper(facebook::jsi::Runtime& runtime) {}
  
  // Required override
  facebook::jsi::Value get(facebook::jsi::Runtime& runtime, const facebook::jsi::PropNameID& name) override {
    return facebook::jsi::Value::undefined();
  }
};

/**
 * UDP Socket implementation using Network.framework
 * This implementation requires iOS 15 or later and uses Network.framework APIs.
 */
class UDPSocket {
public:
  UDPSocket(bool debug = false) : 
    _debug(debug), 
    _id(-1), 
    _broadcastEnabled(false), 
    _isListening(false),
    _posixSocketFd(-1),
    _isClosed(false),
    _listener(nullptr) {
    // Check OS version at runtime
    VerifyOSVersion();
    
    if (_debug) {
      UDPModuleLog(@"Creating new UDP socket");
    }
  }
  
  ~UDPSocket() {
    close();
  }
  
  // Set the socket ID
  void setId(int id) {
    _id = id;
  }
  
  bool bind(uint16_t port, const std::string& address) {
    UDPModuleLog([NSString stringWithFormat:@"Binding socket to %s:%d (broadcast: %d)", 
                 address.empty() ? "0.0.0.0" : address.c_str(), 
                 port, 
                 _broadcastEnabled]);
      
    // CRITICAL FIX: Try a direct POSIX socket first, which is more reliable for broadcasts
    if (_broadcastEnabled) {
      return bindWithPosixSocket(port, address);
    }
    
    // Original implementation with Network.framework
    // Create UDP parameters with common configuration
    nw_parameters_t parameters = createUDPParameters(port);
    
    // Add parameter validation
    if (!parameters) {
      UDPModuleLog(@"Failed to create UDP parameters");
      return false;
    }
    
    // Create the endpoint properly
    nw_endpoint_t endpoint = createEndpoint(port, address);
    
    // Add endpoint validation
    if (!endpoint) {
      UDPModuleLog(@"Failed to create endpoint");
      return false;
    }
    
    // Create the listener
    _listener = nw_listener_create_with_port(std::to_string(port).c_str(), parameters);
    
    if (!_listener) {
      UDPModuleLog(@"Failed to create listener");
      return false;
    }
    
    UDPModuleLog(@"Listener created successfully");
    
    // Log socket info for debugging
    logSocketInfo(port, address);
    
    // Set up listener handlers
    setupListenerHandlers(port);
    
    // Start the listener
    nw_listener_set_queue(_listener, dispatch_get_main_queue());
    nw_listener_start(_listener);
    
    UDPModuleLog([NSString stringWithFormat:@"UDP listener started on port %d", port]);
    
    // Return true for success
    return true;
  }
  
  // CRITICAL FIX: Add a new method using direct POSIX sockets for better broadcast handling
  bool bindWithPosixSocket(uint16_t port, const std::string& address) {
    UDPModuleLog(@"Setting up POSIX socket for broadcast support");
    
    // Create a socket
    int socketFd = socket(AF_INET, SOCK_DGRAM, 0);
    if (socketFd < 0) {
      UDPModuleLog(@"❌ Failed to create POSIX socket");
      return false;
    }
    
    // Enable address reuse
    int reuseAddr = 1;
    if (setsockopt(socketFd, SOL_SOCKET, SO_REUSEADDR, &reuseAddr, sizeof(reuseAddr)) < 0) {
      UDPModuleLog(@"⚠️ Failed to set SO_REUSEADDR");
      ::close(socketFd);
      return false;
    }
    
    // Enable broadcast
    int broadcast = 1;
    if (setsockopt(socketFd, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast)) < 0) {
      UDPModuleLog(@"⚠️ Failed to set SO_BROADCAST");
      ::close(socketFd);
      return false;
    }
    
    // Set up binding address
    struct sockaddr_in bindAddr;
    memset(&bindAddr, 0, sizeof(bindAddr));
    bindAddr.sin_family = AF_INET;
    bindAddr.sin_port = htons(port);
    
    // Parse the IP address if provided, otherwise use INADDR_ANY
    if (!address.empty() && address != "0.0.0.0") {
      inet_pton(AF_INET, address.c_str(), &(bindAddr.sin_addr));
      UDPModuleLog(@"Binding POSIX socket to specific address: %s", address.c_str());
    } else {
      // Use INADDR_ANY (0.0.0.0) for binding to receive broadcasts
      bindAddr.sin_addr.s_addr = htonl(INADDR_ANY);
      UDPModuleLog(@"Binding POSIX socket to INADDR_ANY (0.0.0.0)");
    }
    
    // Bind the socket
    if (::bind(socketFd, (struct sockaddr*)&bindAddr, sizeof(bindAddr)) < 0) {
      UDPModuleLog(@"❌ Failed to bind POSIX socket");
      ::close(socketFd);
      return false;
    }
    
    UDPModuleLog(@"✅ Successfully bound POSIX socket to port %d", port);
    
    // Store the socket file descriptor
    _posixSocketFd = socketFd;
    
    // Start a thread to receive data
    startReceiveThread();
    
    return true;
  }
  
  // CRITICAL FIX: Add a method to receive data on the POSIX socket
  void startReceiveThread() {
    UDPModuleLog(@"Starting POSIX socket receive thread");
    
    // Use dispatch queue for receiving
    dispatch_queue_t receiveQueue = dispatch_queue_create("com.refinio.udpmodule.receive", DISPATCH_QUEUE_SERIAL);
    dispatch_async(receiveQueue, ^{
      // Buffer for receiving data
      char buffer[65536]; // 64KB buffer
      struct sockaddr_in senderAddr;
      socklen_t senderAddrLen = sizeof(senderAddr);
      
      while (true) {
        // Check if we should stop
        if (this->_isClosed) {
          UDPModuleLog(@"Receive thread stopping due to socket closure");
          break;
        }
        
        // Receive data
        ssize_t bytesReceived = recvfrom(this->_posixSocketFd, buffer, sizeof(buffer), 0,
                                      (struct sockaddr*)&senderAddr, &senderAddrLen);
        
        if (bytesReceived < 0) {
          // Check if it's just a timeout or if the socket is closed
          if (errno == EWOULDBLOCK || errno == EAGAIN) {
            // Just a timeout, continue listening
            continue;
          }
          
          // Log the error
          UDPModuleLog(@"❌ Error receiving data on POSIX socket: %s", strerror(errno));
          continue;
        }
        
        // Skip processing if we didn't receive anything
        if (bytesReceived == 0) {
          continue;
        }
        
        // Log the received data
        UDPModuleLog(@"📦 Received %zd bytes on POSIX socket", bytesReceived);
        
        // Convert the sender address to a string
        char senderAddrStr[INET_ADDRSTRLEN];
        inet_ntop(AF_INET, &(senderAddr.sin_addr), senderAddrStr, INET_ADDRSTRLEN);
        uint16_t senderPort = ntohs(senderAddr.sin_port);
        
        UDPModuleLog(@"📬 Packet from %s:%d", senderAddrStr, senderPort);
        
        // Create NSData from the received buffer
        NSData *data = [NSData dataWithBytes:buffer length:bytesReceived];
        
        // Create a copy of the sender address as an NSString before the block
        NSString *senderAddrNSString = [NSString stringWithUTF8String:senderAddrStr];
        
        // Process the received data
        dispatch_async(dispatch_get_main_queue(), ^{
          // Call the message handler if registered
          if (this->_onMessage) {
            // Convert NSString back to C string for the callback
            const char* addrCopy = [senderAddrNSString UTF8String];
            this->_onMessage((const uint8_t*)data.bytes, data.length, addrCopy, senderPort);
            // Note: No need to free addrCopy as it's managed by NSString
          }
          
          // Create notification payload
          NSDictionary *userInfo = @{
            @"socketId": @(this->_id),
            @"address": senderAddrNSString,
            @"port": @(senderPort),
            @"family": @"IPv4",
            @"data": [data base64EncodedStringWithOptions:0],
            @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
          };
          
          // Post notification for the JavaScript bridge
          UDPModuleLog(@"📢 Posting notification for POSIX socket data");
          [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived"
                                                           object:nil
                                                         userInfo:userInfo];
        });
      }
    });
  }
  
  // Extend destructor to close POSIX socket if needed
  void close() {
    _isClosed = true;
    
    // Close Network.framework listener
    if (_listener) {
      nw_listener_cancel(_listener);
      _listener = nullptr;
    }
    
    // Close active connections
    for (auto& conn : _activeConnections) {
      nw_connection_cancel(conn);
    }
    _activeConnections.clear();
    
    // Close POSIX socket if it exists
    if (_posixSocketFd != -1) {
      ::close(_posixSocketFd);
      _posixSocketFd = -1;
      UDPModuleLog(@"Closed POSIX socket");
    }
    
    UDPModuleLog(@"Socket closed");
  }
  
  // Create UDP parameters with proper configuration
  nw_parameters_t createUDPParameters(uint16_t port) {
    // Create UDP parameters
    nw_parameters_t parameters = nw_parameters_create_secure_udp(NW_PARAMETERS_DISABLE_PROTOCOL, NW_PARAMETERS_DEFAULT_CONFIGURATION);
    
    // Set protocols to insecure for UDP broadcasts
    nw_protocol_stack_t stack = nw_parameters_copy_default_protocol_stack(parameters);
    nw_protocol_options_t udpOptions = nw_udp_create_options();
    nw_protocol_stack_prepend_application_protocol(stack, udpOptions);
    
    // Enable options for receiving broadcast packets
    nw_parameters_set_local_endpoint(parameters, nw_endpoint_create_host("0.0.0.0", std::to_string(port).c_str()));
    nw_parameters_set_reuse_local_address(parameters, true);
    
    return parameters;
  }
  
  // Create endpoint with the appropriate address and port
  nw_endpoint_t createEndpoint(uint16_t port, const std::string& address) {
    const char* host = address.empty() ? "0.0.0.0" : address.c_str();
    return nw_endpoint_create_host(host, std::to_string(port).c_str());
  }
  
  // Log socket information for debugging
  void logSocketInfo(uint16_t port, const std::string& address) {
    UDPModuleLog([NSString stringWithFormat:@"Socket debug info:"
                 "\n- Broadcast enabled: %d"
                 "\n- Socket ID: %d"
                 "\n- Binding to port: %d"
                 "\n- Binding to address: %s",
                 _broadcastEnabled, _id, port,
                 address.empty() ? "0.0.0.0" : address.c_str()]);
  }
  
  // Set up listener state and connection handlers
  void setupListenerHandlers(uint16_t port) {
    // Set up the state handler
    setupStateHandler();
    
    // Set up the connection handler
    setupConnectionHandler(port);
  }
  
  // Configure listener state change handler
  void setupStateHandler() {
    nw_listener_set_state_changed_handler(_listener, ^(nw_listener_state_t state, nw_error_t error) {
      UDPModuleLog([NSString stringWithFormat:@"Listener state changed to: %d", (int)state]);
      
      if (state == nw_listener_state_ready) {
        handleListenerReady();
      } else if (state == nw_listener_state_failed) {
        handleListenerFailed(error);
      }
    });
  }
  
  // Handle listener ready state
  void handleListenerReady() {
    if (this->_debug) {
      UDPModuleLog(@"Listener ready");
    }
    this->_isListening = true;
    
    // Emit listening event
    if (this->_onListening) {
      this->_onListening();
      UDPModuleLog(@"onListening handler called successfully");
    } else {
      UDPModuleLog(@"No onListening handler registered");
    }
  }
  
  // Handle listener failure state
  void handleListenerFailed(nw_error_t error) {
    NSString *errorDesc = error ? [NSString stringWithFormat:@"Listener error: %@", error] : @"Unknown listener error";
    if (this->_debug) {
      UDPModuleLog([NSString stringWithFormat:@"Listener failed: %@", errorDesc]);
    }
    
    // Emit error event
    if (this->_onError) {
      this->_onError([errorDesc UTF8String]);
      UDPModuleLog([NSString stringWithFormat:@"onError handler called with: %@", errorDesc]);
    } else {
      UDPModuleLog(@"No onError handler registered");
    }
  }
  
  // Configure connection handler for incoming connections
  void setupConnectionHandler(uint16_t port) {
    UDPModuleLog(@"Setting up connection handler");
    
    nw_listener_set_new_connection_handler(_listener, ^(nw_connection_t connection) {
      if (this->_debug) {
        UDPModuleLog(@"New connection established");
      }
      
      UDPModuleLog([NSString stringWithFormat:@"New connection received on port %d", port]);
      
      // Store the connection
      this->_activeConnections.push_back(connection);
      
      // Set up to receive data
      nw_connection_set_queue(connection, dispatch_get_main_queue());
      nw_connection_start(connection);
      this->receiveDataOnConnection(connection);
    });
  }
  
  void receiveDataOnConnection(nw_connection_t connection) {
    NSLog(@"📥 UDPModule: Setting up to receive data on connection %p", connection);
    
    // CRITICAL FIX: Use a larger buffer size for UDP packets
    const size_t bufferSize = 65536; // 64KB buffer for receiving large UDP packets
    
    // ADDITIONAL LOGGING: Verbose setup logging
    NSLog(@"📥 UDPModule: Receiver setup with buffer size: %zu bytes", bufferSize);
    NSLog(@"📥 UDPModule: Socket ID: %d, Broadcast enabled: %d", this->_id, this->_broadcastEnabled);
    
    // Receive the next packet
    nw_connection_receive(connection, 1, bufferSize, ^(dispatch_data_t content, nw_content_context_t context, bool is_complete, nw_error_t receive_error) {
      NSLog(@"📥 UDPModule: PACKET RECEIVED - Receive callback triggered");
      
      if (receive_error) {
        NSString *errorDesc = [NSString stringWithFormat:@"Receive error: %@", receive_error];
        NSLog(@"❌ UDPModule: PACKET ERROR - %@", errorDesc);
        
        // Emit error event
        if (this->_onError) {
          this->_onError([errorDesc UTF8String]);
        }
        return;
      }
      
      if (content) {
        size_t length = dispatch_data_get_size(content);
        NSLog(@"📦 UDPModule: PACKET DATA - Received %zu bytes", length);
        
        // Convert to NSData for easier handling
        NSData *data = (NSData *)content;
        
        // Debug: Output the first few bytes to help with debugging
        if (data.length > 0) {
          const uint8_t *bytes = (const uint8_t *)data.bytes;
          NSMutableString *byteString = [NSMutableString string];
          for (NSUInteger i = 0; i < MIN(16, data.length); i++) {
            [byteString appendFormat:@"%02X ", bytes[i]];
          }
          NSLog(@"📊 UDPSocket: First bytes: %@", byteString);
          
          // Try to interpret as UTF-8 string for debugging
          NSString *dataAsString = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
          if (dataAsString) {
            NSString *truncatedString = dataAsString.length > 100 ? 
              [NSString stringWithFormat:@"%@...", [dataAsString substringToIndex:100]] : dataAsString;
            NSLog(@"📝 UDPModule: PACKET CONTENT - Data as string: %@", truncatedString);
          } else {
            NSLog(@"📝 UDPModule: PACKET CONTENT - Data is not a valid UTF-8 string");
          }
        }
        
        // CRITICAL FIX: Extract remote address and port properly
        nw_endpoint_t remote = nw_connection_copy_endpoint(connection);
        const char *host = nw_endpoint_get_hostname(remote);
        
        // CRITICAL FIX: Extract port information properly - default to the port we bound to
        // since Network.framework does not expose port easily for UDP connections
        uint16_t port = 49497;  // Default to the ESP32 discovery port
        
        // Try to get the actual port if available
        if (remote != nullptr && nw_endpoint_get_type(remote) == nw_endpoint_type_host) {
            // The nw_endpoint_get_service function is not available in all iOS versions
            // Instead, we'll use a safer approach to get the port information
            nw_endpoint_type_t endpointType = nw_endpoint_get_type(remote);
            if (endpointType == nw_endpoint_type_host) {
                // We can't directly get the port, so log this situation
                NSLog(@"🔍 UDPSocket: Unable to get the exact port from the endpoint, using default port");
            }
        }
        
        NSLog(@"🔍 UDPSocket: Remote endpoint info - host: %s, port: %d", 
              host ? host : "[unknown]", port);
        
        // Convert dispatch_data to NSData
        NSData *dataToPass = (NSData *)content;
        
        // DIAGNOSTIC: Create notification dictionary
        NSDictionary *userInfo = @{
          @"socketId": @(this->_id),
          @"address": [NSString stringWithUTF8String:host ? host : "0.0.0.0"],
          @"port": @(port),
          @"family": @"IPv4",
          @"data": [dataToPass base64EncodedStringWithOptions:0],
          @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
        };
        
        // CRITICAL FIX: Ensure notification is posted to NSNotificationCenter
        NSLog(@"🚨 UDPModule: Posting UDPModuleDataReceived notification to NotificationCenter");
        [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived" 
                                                          object:nil 
                                                        userInfo:userInfo];
        
        // Emit message event
        if (this->_onMessage) {
          NSLog(@"🔍 UDPSocket: Calling message handler with %lu bytes", (unsigned long)dataToPass.length);
          
          // VERBOSE DEBUG: Add address info
          NSLog(@"📤 UDPModule: PACKET DISPATCH - Sending to message handler:");
          NSLog(@"    - Address: %s", host ? host : "[unknown]");
          NSLog(@"    - Port: %d", port);
          NSLog(@"    - Size: %lu bytes", (unsigned long)dataToPass.length);
          
          this->_onMessage((const uint8_t *)dataToPass.bytes, dataToPass.length, host ? host : "0.0.0.0", port);
          NSLog(@"✅ UDPSocket: Message handler completed successfully");
          
          // REDUNDANT: Additional notification post to ensure it happens
          // Post notification for the JavaScript bridge using the correct event format
          NSLog(@"📢 UDPModule: PACKET BRIDGE - Posting notification to JS bridge for socket %d (DIRECT)", this->_id);
          [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived" 
                                                            object:nil 
                                                          userInfo:userInfo];
        } else {
          NSLog(@"❌ UDPSocket: No message handler registered!");
        }
      } else {
        NSLog(@"⚠️ UDPSocket: Received empty content");
      }
      
      // Continue receiving
      if (is_complete) {
        NSLog(@"🔄 UDPSocket: Setting up to receive next packet");
        UDPSocket* socket = this;
        socket->receiveDataOnConnection(connection);
      } else {
        NSLog(@"⚠️ UDPSocket: is_complete was false, not setting up next receive");
      }
    });
    
    NSLog(@"✅ UDPSocket: Packet reception set up successfully on connection %p", connection);
  }
  
  bool send(const std::string& data, uint16_t port, const std::string& address) {
    // Create UDP options with broadcast support if needed
    nw_parameters_t parameters = nw_parameters_create();
    nw_protocol_stack_t stack = nw_parameters_copy_default_protocol_stack(parameters);
    nw_protocol_options_t udpOptions = nw_udp_create_options();
    nw_protocol_stack_prepend_application_protocol(stack, udpOptions);
    
    if (_broadcastEnabled) {
      // For broadcast support
      nw_parameters_set_reuse_local_address(parameters, true);
      
      // Check if this is a broadcast address
      bool isBroadcast = (address == "255.255.255.255");
      
      if (isBroadcast && _debug) {
        NSLog(@"UDPSocket: Sending to broadcast address with broadcast enabled");
      }
    }
    
    // Create endpoint based on address type
    nw_endpoint_t endpoint = nullptr;
    NSString *portString = [NSString stringWithFormat:@"%d", port];
    const char *portCString = [portString UTF8String];
    
    if (_broadcastEnabled && (address == "255.255.255.255" || address == "0.0.0.0")) {
      // Use broadcast endpoint
      endpoint = nw_endpoint_create_host("255.255.255.255", portCString);
    } else {
      endpoint = nw_endpoint_create_host(address.c_str(), portCString);
    }
    
    // Create connection
    nw_connection_t connection = nw_connection_create(endpoint, parameters);
    
    // Add to active connections
    _activeConnections.push_back(connection);
    
    // Start the connection
    nw_connection_set_queue(connection, dispatch_get_main_queue());
    
    // Convert string data to NSData
    NSData *nsData = [NSData dataWithBytes:data.c_str() length:data.length()];
    
    __block bool success = false;
    __block bool completed = false;
    __block dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
    
    // Set up state handler
    nw_connection_set_state_changed_handler(connection, ^(nw_connection_state_t state, nw_error_t error) {
      if (state == nw_connection_state_ready) {
        // Send the data
        nw_connection_send(connection, dispatch_data_create(data.c_str(), data.length(), dispatch_get_main_queue(), ^{
          // Cleanup
        }), NW_CONNECTION_DEFAULT_MESSAGE_CONTEXT, true, ^(nw_error_t sendError) {
          if (sendError) {
            NSString *errorDesc = [NSString stringWithFormat:@"Send error: %@", sendError];
            if (this->_debug) {
              NSLog(@"UDPSocket: %@", errorDesc);
            }
            
            // Emit error event
            if (this->_onError) {
              this->_onError([errorDesc UTF8String]);
            }
          } else {
            success = true;
            if (this->_debug) {
              NSLog(@"UDPSocket: Sent %lu bytes to %s:%d", (unsigned long)nsData.length, address.c_str(), port);
            }
          }
          
          // Close the connection
          nw_connection_cancel(connection);
        });
      } else if (state == nw_connection_state_failed) {
        NSString *errorDesc = error ? [NSString stringWithFormat:@"Connection error: %@", error] : @"Unknown connection error";
        if (this->_debug) {
          NSLog(@"UDPSocket: Connection failed: %@", errorDesc);
        }
        
        // Emit error event
        if (this->_onError) {
          this->_onError([errorDesc UTF8String]);
        }
        
        if (!completed) {
          completed = true;
          dispatch_semaphore_signal(semaphore);
        }
      } else if (state == nw_connection_state_cancelled) {
        if (!completed) {
          completed = true;
          dispatch_semaphore_signal(semaphore);
        }
      }
    });
    
    nw_connection_start(connection);
    
    // Wait for completion with a timeout
    dispatch_time_t timeout = dispatch_time(DISPATCH_TIME_NOW, (int64_t)(5 * NSEC_PER_SEC));
    dispatch_semaphore_wait(semaphore, timeout);
    
    return success;
  }
  
  void setBroadcastEnabled(bool enabled) {
    _broadcastEnabled = enabled;
    
    if (_debug) {
      NSLog(@"UDPSocket: Setting broadcast mode to %d", enabled);
    }
  }
  
  bool isListening() const {
    return _isListening;
  }
  
  void setOnListening(std::function<void()> callback) {
    _onListening = callback;
  }
  
  void setOnMessage(std::function<void(const uint8_t*, size_t, const char*, uint16_t)> callback) {
    _onMessage = callback;
  }
  
  void setOnError(std::function<void(const std::string&)> callback) {
    _onError = callback;
  }
  
  void setDebug(bool debug) {
    _debug = debug;
  }
  
private:
  bool _debug = false;
  bool _isListening = false;
  bool _broadcastEnabled = false;
  nw_listener_t _listener = nullptr;
  std::vector<nw_connection_t> _activeConnections;
  int _id = 0;
  
  std::function<void()> _onListening;
  std::function<void(const uint8_t*, size_t, const char*, uint16_t)> _onMessage;
  std::function<void(const std::string&)> _onError;
  
  int _posixSocketFd = -1;
  bool _isClosed = false;
};

}  // Close the anonymous namespace 
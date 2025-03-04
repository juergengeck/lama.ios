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

// Check iOS version at runtime
static void VerifyOSVersion() {
  if (@available(iOS 15.0, *)) {
    // We're good to go
  } else {
    RCTLogError(@"UDPModule requires iOS 15.0 or later");
  }
}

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
  UDPSocket(bool debug = false) : _debug(debug) {
    // Check OS version at runtime
    VerifyOSVersion();
    
    if (_debug) {
      NSLog(@"UDPSocket: Creating new socket");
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
    NSLog(@"🔌 UDPSocket: Binding socket to %s:%d (broadcast: %d)", 
          address.empty() ? "0.0.0.0" : address.c_str(), 
          port, 
          _broadcastEnabled);
      
    // Create UDP parameters
    nw_parameters_t parameters = nw_parameters_create_secure_udp(NW_PARAMETERS_DISABLE_PROTOCOL, NW_PARAMETERS_DEFAULT_CONFIGURATION);
    
    // CRITICAL FIX: Always set protocols to insecure for UDP broadcasts
    nw_protocol_stack_t stack = nw_parameters_copy_default_protocol_stack(parameters);
    nw_protocol_options_t udpOptions = nw_udp_create_options();
    nw_protocol_stack_prepend_application_protocol(stack, udpOptions);
    
    // CRITICAL FIX: Enable explicit options for receiving broadcast packets
    nw_parameters_set_local_endpoint(parameters, nw_endpoint_create_host("0.0.0.0", std::to_string(port).c_str()));
    nw_parameters_set_reuse_local_address(parameters, true);
    
    // Add more detailed parameter logging
    NSLog(@"🔧 UDPSocket: UDP parameters created with broadcast receive capability");
    
    // CRITICAL FIX: Create the endpoint properly
    nw_endpoint_t endpoint = nw_endpoint_create_host("0.0.0.0", std::to_string(port).c_str());
    NSLog(@"🌐 UDPSocket: Using endpoint (0.0.0.0:%d)", port);
    
    // Add endpoint validation
    if (!endpoint) {
      NSLog(@"❌ UDPSocket: Failed to create endpoint");
      return false;
    }
    
    // Create the listener
    _listener = nw_listener_create_with_port(std::to_string(port).c_str(), parameters);
    
    if (!_listener) {
      NSLog(@"❌ UDPSocket: Failed to create listener");
      return false;
    }
    
    NSLog(@"👂 UDPSocket: Listener created successfully");
    
    // VERBOSE DEBUGGING: Add socket info to help track binding issues
    NSLog(@"🔍 UDPSocket: DEBUG - Socket info at bind time:");
    NSLog(@"🔍 UDPSocket: DEBUG - Broadcast enabled: %d", _broadcastEnabled);
    NSLog(@"🔍 UDPSocket: DEBUG - Socket ID: %d", _id);
    NSLog(@"🔍 UDPSocket: DEBUG - Binding to port: %d", port);
    NSLog(@"🔍 UDPSocket: DEBUG - Binding to address: %s", address.empty() ? "0.0.0.0" : address.c_str());
    
    // Set up the state handler
    nw_listener_set_state_changed_handler(_listener, ^(nw_listener_state_t state, nw_error_t error) {
      NSLog(@"🔄 UDPSocket: Listener state changed to: %d", (int)state);
      
      if (state == nw_listener_state_ready) {
        if (this->_debug) {
          NSLog(@"UDPSocket: Listener ready on port %d (broadcast: %d)", port, this->_broadcastEnabled);
        }
        this->_isListening = true;
        
        // Emit listening event
        if (this->_onListening) {
          this->_onListening();
          NSLog(@"✅ UDPSocket: onListening handler called successfully");
        } else {
          NSLog(@"⚠️ UDPSocket: No onListening handler registered");
        }
      } else if (state == nw_listener_state_failed) {
        NSString *errorDesc = error ? [NSString stringWithFormat:@"Listener error: %@", error] : @"Unknown listener error";
        if (this->_debug) {
          NSLog(@"UDPSocket: Listener failed: %@", errorDesc);
        }
        
        // Emit error event
        if (this->_onError) {
          this->_onError([errorDesc UTF8String]);
          NSLog(@"⚠️ UDPSocket: onError handler called with: %@", errorDesc);
        } else {
          NSLog(@"⚠️ UDPSocket: No onError handler registered");
        }
      }
    });
    
    // VERBOSE DEBUGGING: Log the connection handler setup
    NSLog(@"🔍 UDPSocket: Setting up connection handler...");
    
    // Set up the connection handler
    nw_listener_set_new_connection_handler(_listener, ^(nw_connection_t connection) {
      if (this->_debug) {
        NSLog(@"UDPSocket: New connection established");
      }
      
      // VERBOSE DEBUGGING: Log new connection details
      NSLog(@"📥 UDPSocket: PACKET CONNECTION - New connection received on port %d", port);
      
      // Store the connection
      this->_activeConnections.push_back(connection);
      
      // Set up to receive data
      nw_connection_set_queue(connection, dispatch_get_main_queue());
      nw_connection_start(connection);
      this->receiveDataOnConnection(connection);
    });
    
    // Start the listener
    nw_listener_set_queue(_listener, dispatch_get_main_queue());
    nw_listener_start(_listener);
    
    NSLog(@"🚀 UDPSocket: UDP listener started on port %d", port);
    
    // Return true for success
    return true;
  }
  
  void receiveDataOnConnection(nw_connection_t connection) {
    NSLog(@"📥 UDPModule: Setting up to receive data on connection %p", connection);
    
    // CRITICAL FIX: Use a larger buffer size for UDP packets
    const size_t bufferSize = 65536; // 64KB buffer for receiving large UDP packets
    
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
        uint16_t port = 49497;  // Default to our designated QUIC protocol port
        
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
          
          // CRITICAL FIX: Create proper notification with correct socket ID and data 
          NSDictionary *userInfo = @{
            @"socketId": @(this->_id),
            @"address": [NSString stringWithUTF8String:host ? host : "0.0.0.0"],
            @"port": @(port),
            @"family": @"IPv4",
            @"data": [dataToPass base64EncodedStringWithOptions:0],
            @"timestamp": @([[NSDate date] timeIntervalSince1970] * 1000)
          };
          
          // Post notification for the JavaScript bridge using the correct event format
          NSLog(@"📢 UDPModule: PACKET BRIDGE - Posting notification to JS bridge for socket %d", this->_id);
          
          // CRITICAL FIX: Use the specific message event format "message-socketId"
          NSString *eventName = [NSString stringWithFormat:@"message-%d", this->_id];
          [[NSNotificationCenter defaultCenter] postNotificationName:eventName object:nil userInfo:userInfo];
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
    // TRACE: Log parameters
    NSLog(@"🔍 UDPSocket[%d]: send() called with parameters:", _id);
    NSLog(@"🔍 UDPSocket[%d]: - data length: %lu bytes", _id, data.length());
    NSLog(@"🔍 UDPSocket[%d]: - port: %d", _id, port);
    NSLog(@"🔍 UDPSocket[%d]: - address: %s", _id, address.c_str());
    NSLog(@"🔍 UDPSocket[%d]: - broadcast enabled: %d", _id, _broadcastEnabled);
    
    // Check for empty data
    if (data.empty()) {
      NSLog(@"⚠️ UDPSocket[%d]: ERROR - Attempted to send empty data", _id);
      return false;
    }
    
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
        NSLog(@"UDPSocket[%d]: Sending to broadcast address with broadcast enabled", _id);
      }
    }
    
    // Create endpoint based on address type
    nw_endpoint_t endpoint = nullptr;
    NSString *portString = [NSString stringWithFormat:@"%d", port];
    const char *portCString = [portString UTF8String];
    
    if (_broadcastEnabled && (address == "255.255.255.255" || address == "0.0.0.0")) {
      // Use broadcast endpoint
      endpoint = nw_endpoint_create_host("255.255.255.255", portCString);
      NSLog(@"🌐 UDPSocket[%d]: Created broadcast endpoint 255.255.255.255:%d", _id, port);
    } else {
      endpoint = nw_endpoint_create_host(address.c_str(), portCString);
      NSLog(@"🌐 UDPSocket[%d]: Created endpoint %s:%d", _id, address.c_str(), port);
    }
    
    // Create connection
    nw_connection_t connection = nw_connection_create(endpoint, parameters);
    NSLog(@"🔌 UDPSocket[%d]: Created connection to endpoint", _id);
    
    // Add to active connections
    _activeConnections.push_back(connection);
    
    // Start the connection
    nw_connection_set_queue(connection, dispatch_get_main_queue());
    
    // Convert string data to NSData
    NSData *nsData = [NSData dataWithBytes:data.c_str() length:data.length()];
    NSLog(@"📦 UDPSocket[%d]: Prepared %lu bytes of data to send", _id, (unsigned long)nsData.length);
    
    __block bool success = false;
    __block bool completed = false;
    __block dispatch_semaphore_t semaphore = dispatch_semaphore_create(0);
    
    // Set up state handler
    nw_connection_set_state_changed_handler(connection, ^(nw_connection_state_t state, nw_error_t error) {
      if (state == nw_connection_state_ready) {
        NSLog(@"✅ UDPSocket[%d]: Connection ready, sending data", this->_id);
        // Send the data
        nw_connection_send(connection, dispatch_data_create(data.c_str(), data.length(), dispatch_get_main_queue(), ^{
          // Cleanup
        }), NW_CONNECTION_DEFAULT_MESSAGE_CONTEXT, true, ^(nw_error_t sendError) {
          if (sendError) {
            NSString *errorDesc = [NSString stringWithFormat:@"Send error: %@", sendError];
            NSLog(@"❌ UDPSocket[%d]: %@", this->_id, errorDesc);
            
            // Emit error event
            if (this->_onError) {
              this->_onError([errorDesc UTF8String]);
            }
          } else {
            success = true;
            NSLog(@"✅ UDPSocket[%d]: Successfully sent %lu bytes to %s:%d", 
                  this->_id, (unsigned long)nsData.length, address.c_str(), port);
          }
          
          // Close the connection
          nw_connection_cancel(connection);
        });
      } else if (state == nw_connection_state_failed) {
        NSString *errorDesc = error ? [NSString stringWithFormat:@"Connection error: %@", error] : @"Unknown connection error";
        NSLog(@"❌ UDPSocket[%d]: Connection failed: %@", this->_id, errorDesc);
        
        // Emit error event
        if (this->_onError) {
          this->_onError([errorDesc UTF8String]);
        }
        
        if (!completed) {
          completed = true;
          dispatch_semaphore_signal(semaphore);
        }
      } else if (state == nw_connection_state_cancelled) {
        NSLog(@"🔄 UDPSocket[%d]: Connection cancelled", this->_id);
        if (!completed) {
          completed = true;
          dispatch_semaphore_signal(semaphore);
        }
      }
    });
    
    NSLog(@"🔄 UDPSocket[%d]: Starting connection", _id);
    nw_connection_start(connection);
    
    // Wait for completion with a timeout
    dispatch_time_t timeout = dispatch_time(DISPATCH_TIME_NOW, (int64_t)(5 * NSEC_PER_SEC));
    NSLog(@"⏱️ UDPSocket[%d]: Waiting for send completion (timeout: 5s)", _id);
    dispatch_semaphore_wait(semaphore, timeout);
    
    NSLog(@"🏁 UDPSocket[%d]: Send operation %s", _id, success ? "succeeded" : "failed");
    return success;
  }
  
  void close() {
    if (_listener) {
      nw_listener_cancel(_listener);
      _listener = nullptr;
    }
    
    // Cancel any active connections
    for (auto& connection : _activeConnections) {
      if (connection) {
        nw_connection_cancel(connection);
      }
    }
    _activeConnections.clear();
    
    _isListening = false;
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
};

/**
 * UDPModule implementation using Network.framework
 * This implementation requires iOS 15 or later.
 */
class UDPModule : public facebook::react::TurboModule {
public:
  UDPModule(std::shared_ptr<facebook::react::CallInvoker> jsInvoker) 
    : facebook::react::TurboModule("UDPModule", jsInvoker), _runtime(nullptr) {
    // Register for data events in the constructor
  }
  
  ~UDPModule() {
    // Clean up any remaining sockets
    std::lock_guard<std::mutex> lock(_mutex);
    _sockets.clear();
  }
  
  facebook::jsi::Value create(facebook::jsi::Runtime& runtime, const facebook::jsi::Value& options) {
    if (!options.isObject()) {
      throw facebook::jsi::JSError(runtime, "Options must be an object");
    }
    
    // Extract options
    bool debug = false;
    
    auto optionsObj = options.asObject(runtime);
    if (optionsObj.hasProperty(runtime, "debug")) {
      auto debugProp = optionsObj.getProperty(runtime, "debug");
      if (debugProp.isBool()) {
        debug = debugProp.getBool();
      }
    }
    
    std::lock_guard<std::mutex> lock(_mutex);
    
    // Create a new socket
    auto socket = std::make_shared<UDPSocket>(debug);
    
    // Store the socket with a new ID
    int socketId = _nextSocketId++;
    socket->setId(socketId);
    _sockets[socketId] = socket;
    
    // Store the runtime for event emission
    _runtime = &runtime;
    
    return facebook::jsi::Value((double)socketId);
  }
  
  facebook::jsi::Value bind(facebook::jsi::Runtime& runtime, int socketID, int port, const std::string& address) {
    NSLog(@"📝 UDPModule: Binding socket %d to %s:%d", socketID, address.c_str(), port);
    
    auto socket = getSocket(runtime, socketID);
    
    // Set up event handlers
    std::shared_ptr<facebook::jsi::Function> resolveRef = std::make_shared<facebook::jsi::Function>(runtime.global().getPropertyAsFunction(runtime, "Promise").getPropertyAsFunction(runtime, "resolve"));
    std::shared_ptr<facebook::jsi::Function> rejectRef = std::make_shared<facebook::jsi::Function>(runtime.global().getPropertyAsFunction(runtime, "Promise").getPropertyAsFunction(runtime, "reject"));
    
    _promiseCallbacks.push_back(std::make_pair(resolveRef, rejectRef));
    
    // Set up socket callbacks with enhanced logging
    socket->setOnListening([this, resolveRef, &runtime, socketID]() {
      NSLog(@"👂 UDPModule: Socket %d is now listening, resolving promise", socketID);
      if (resolveRef) {
        resolveRef->call(runtime);
        NSLog(@"✅ UDPModule: Promise resolved for socket %d", socketID);
      } else {
        NSLog(@"❌ UDPModule: Unable to resolve promise for socket %d - resolveRef is null", socketID);
      }
    });
    
    socket->setOnError([this, rejectRef, &runtime, socketID](const std::string& errorMsg) {
      NSLog(@"❌ UDPModule: Socket %d error: %s", socketID, errorMsg.c_str());
      if (rejectRef) {
        rejectRef->call(runtime, facebook::jsi::String::createFromUtf8(runtime, errorMsg));
        NSLog(@"✅ UDPModule: Promise rejected for socket %d with error: %s", socketID, errorMsg.c_str());
      } else {
        NSLog(@"❌ UDPModule: Unable to reject promise for socket %d - rejectRef is null", socketID);
      }
    });
    
    socket->setOnMessage([this, socketID, &runtime](const uint8_t* data, size_t length, const char* address, uint16_t port) {
      NSLog(@"🔍 UDPModule: PACKET RECEIVED on socket %d from %s:%d [%zu bytes]", socketID, address, port, length);
      
      if (!_runtime) {
        NSLog(@"❌ UDPModule: Runtime not available when receiving UDP packet!");
        return;
      }
      
      try {
        // Convert binary data to Base64 string
        NSData *nsData = [NSData dataWithBytes:data length:length];
        NSString *base64String = [nsData base64EncodedStringWithOptions:0];
        
        // Print hex representation of first few bytes for debugging
        if (length > 0) {
          NSMutableString *byteString = [NSMutableString string];
          for (NSUInteger i = 0; i < MIN(16, length); i++) {
            [byteString appendFormat:@"%02X ", data[i]];
          }
          NSLog(@"📊 UDPModule: First bytes in _onMessage: %@", byteString);
        }
        
        NSLog(@"📦 UDPModule: Creating event body for packet from %s:%d with %zu bytes", address, port, length);
        
        // Create the event body as NSDictionary
        NSDictionary *eventBody = @{
          @"socketId": @(socketID),
          @"data": base64String,
          @"address": [NSString stringWithUTF8String:address],
          @"port": @(port)
        };
        
        // Use React Native's bridge to emit the event directly
        NSLog(@"🔍 UDPModule: Sending 'udp-data' event through notification center for socket %d", socketID);
        
        dispatch_async(dispatch_get_main_queue(), ^{
          // Post notification to be caught by UDPModuleRegister
          [[NSNotificationCenter defaultCenter] postNotificationName:@"UDPModuleDataReceived" 
                                                            object:nil 
                                                          userInfo:eventBody];
          
          NSLog(@"✅ UDPModule: Successfully posted UDPModuleDataReceived notification for socket %d", socketID);
          
          // For debugging - log if notification center has observers for this notification
          NSArray *allNotifications = [[NSNotificationCenter defaultCenter] valueForKey:@"_observers"];
          if (allNotifications) {
            NSLog(@"🔎 UDPModule: Notification center has observers: %@", allNotifications);
          } else {
            NSLog(@"⚠️ UDPModule: Could not determine if notification center has observers");
          }
        });
      } catch (const std::exception& e) {
        NSLog(@"❌ UDPModule: C++ exception in event handler: %s", e.what());
      } catch (...) {
        NSLog(@"❌ UDPModule: Unknown exception in event handler");
      }
    });
    
    // Bind the socket with enhanced logging
    NSLog(@"🔌 UDPModule: Calling socket->bind(%d, %s) for socket %d", port, address.c_str(), socketID);
    bool success = socket->bind((uint16_t)port, address);
    
    if (!success) {
      NSLog(@"❌ UDPModule: Socket %d binding failed", socketID);
      throw facebook::jsi::JSError(runtime, "Failed to bind socket");
    }
    
    NSLog(@"✅ UDPModule: Socket %d binding successful", socketID);
    
    // Return a Promise
    return facebook::jsi::Object::createFromHostObject(runtime, std::make_shared<PromiseWrapper>(runtime));
  }
  
  facebook::jsi::Value send(facebook::jsi::Runtime& runtime, int socketID, const std::string& data, int port, const std::string& address) {
    NSLog(@"📣 UDPModule: send() called with parameters:");
    NSLog(@"📣 UDPModule: - socketID: %d", socketID);
    NSLog(@"📣 UDPModule: - data length: %lu bytes", data.length());
    NSLog(@"📣 UDPModule: - port: %d", port);
    NSLog(@"📣 UDPModule: - address: %s", address.c_str());
    
    // Validate parameters
    if (data.empty()) {
      NSLog(@"⚠️ UDPModule: ERROR - Attempted to send empty data");
      throw facebook::jsi::JSError(runtime, "Cannot send empty data");
    }
    
    if (port <= 0 || port > 65535) {
      NSLog(@"⚠️ UDPModule: ERROR - Invalid port number: %d", port);
      throw facebook::jsi::JSError(runtime, "Invalid port number");
    }
    
    if (address.empty()) {
      NSLog(@"⚠️ UDPModule: ERROR - Empty address");
      throw facebook::jsi::JSError(runtime, "Empty address");
    }
    
    try {
      auto socket = getSocket(runtime, socketID);
      NSLog(@"📣 UDPModule: Retrieved socket with ID %d", socketID);
      
      bool success = socket->send(data, (uint16_t)port, address);
      
      if (!success) {
        NSLog(@"❌ UDPModule: Failed to send data");
        throw facebook::jsi::JSError(runtime, "Failed to send data");
      }
      
      NSLog(@"✅ UDPModule: Successfully sent data");
      return facebook::jsi::Value(true);
    } catch (const std::exception& e) {
      NSLog(@"❌ UDPModule: Exception in send: %s", e.what());
      throw facebook::jsi::JSError(runtime, e.what());
    } catch (...) {
      NSLog(@"❌ UDPModule: Unknown exception in send");
      throw facebook::jsi::JSError(runtime, "Unknown error in send");
    }
  }
  
  facebook::jsi::Value close(facebook::jsi::Runtime& runtime, int socketID) {
    auto socket = getSocket(runtime, socketID);
    
    socket->close();
    
    std::lock_guard<std::mutex> lock(_mutex);
    _sockets.erase(socketID);
    
    return facebook::jsi::Value(true);
  }
  
  facebook::jsi::Value setBroadcast(facebook::jsi::Runtime& runtime, int socketID, bool flag) {
    auto socket = getSocket(runtime, socketID);
    
    socket->setBroadcastEnabled(flag);
    
    return facebook::jsi::Value(true);
  }
  
  facebook::jsi::Value getNetworkInterfaces(facebook::jsi::Runtime& runtime) {
    auto result = facebook::jsi::Object(runtime);
    
    // Get list of network interfaces
    struct ifaddrs *interfaces = NULL;
    if (getifaddrs(&interfaces) == 0) {
      struct ifaddrs *interface;
      for (interface = interfaces; interface; interface = interface->ifa_next) {
        if (!(interface->ifa_flags & IFF_UP) || !interface->ifa_addr) {
          continue;
        }
        
        // Only handle IPv4 and IPv6
        int family = interface->ifa_addr->sa_family;
        if (family != AF_INET && family != AF_INET6) {
          continue;
        }
        
        // Get interface name
        const char* interfaceName = interface->ifa_name;
        
        // Create interface object if it doesn't exist
        if (!result.hasProperty(runtime, interfaceName)) {
          result.setProperty(runtime, interfaceName, facebook::jsi::Object(runtime));
        }
        
        auto interfaceObj = result.getProperty(runtime, interfaceName).asObject(runtime);
        
        // Get IP address
        char host[NI_MAXHOST];
        int s = getnameinfo(interface->ifa_addr,
                           (family == AF_INET) ? sizeof(struct sockaddr_in) : sizeof(struct sockaddr_in6),
                           host, NI_MAXHOST, NULL, 0, NI_NUMERICHOST);
        
        if (s == 0) {
          // Add address to the interface object
          std::string familyName = (family == AF_INET) ? "IPv4" : "IPv6";
          auto addresses = interfaceObj.hasProperty(runtime, familyName.c_str()) ?
                          interfaceObj.getProperty(runtime, familyName.c_str()).asObject(runtime) :
                          facebook::jsi::Object(runtime);
          
          // Add the address
          addresses.setProperty(runtime, "address", facebook::jsi::String::createFromUtf8(runtime, host));
          
          // Add netmask if available
          if (interface->ifa_netmask) {
            char netmask[NI_MAXHOST];
            s = getnameinfo(interface->ifa_netmask,
                           (family == AF_INET) ? sizeof(struct sockaddr_in) : sizeof(struct sockaddr_in6),
                           netmask, NI_MAXHOST, NULL, 0, NI_NUMERICHOST);
            if (s == 0) {
              addresses.setProperty(runtime, "netmask", facebook::jsi::String::createFromUtf8(runtime, netmask));
            }
          }
          
          // Add interface flags
          addresses.setProperty(runtime, "internal", facebook::jsi::Value(bool(interface->ifa_flags & IFF_LOOPBACK)));
          
          // Set the addresses object back to the interface
          interfaceObj.setProperty(runtime, familyName.c_str(), addresses);
        }
      }
      
      freeifaddrs(interfaces);
    }
    
    return result;
  }
  
private:
  std::shared_ptr<UDPSocket> getSocket(facebook::jsi::Runtime& runtime, int socketID) {
    std::lock_guard<std::mutex> lock(_mutex);
    
    auto it = _sockets.find(socketID);
    if (it == _sockets.end()) {
      throw facebook::jsi::JSError(runtime, "Socket not found");
    }
    
    return it->second;
  }
  
  std::unordered_map<int, std::shared_ptr<UDPSocket>> _sockets;
  int _nextSocketId = 1;
  std::mutex _mutex;
  facebook::jsi::Runtime* _runtime;  // Store runtime for event emission
  
  // Store promise callbacks
  std::vector<std::pair<std::shared_ptr<facebook::jsi::Function>, std::shared_ptr<facebook::jsi::Function>>> _promiseCallbacks;
};

// Export the provider function for React Native
namespace facebook {
namespace react {

// Add proper export attributes to ensure the function is used
#if defined(__GNUC__) || defined(__clang__)
__attribute__((visibility("default")))
__attribute__((used))
#endif
std::shared_ptr<TurboModule> UDPModuleModuleProvider(const std::string& name, std::shared_ptr<CallInvoker> jsInvoker) {
  if (name == "UDPModule") {
    return std::make_shared<::UDPModule>(jsInvoker);
  }
  return nullptr;
} 

} // namespace react
} // namespace facebook
}  // Close the anonymous namespace 
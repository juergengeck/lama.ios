#include "UDPModuleSpec.h"
#include <React/RCTUtils.h>
#include <Network/Network.h>
#include <memory>
#include <unordered_map>
#include <mutex>

using namespace facebook::react;

namespace {

/**
 * UDP Socket implementation using Network.framework
 */
class UDPSocket {
public:
  UDPSocket(bool debug = false) : _debug(debug) {
    if (_debug) {
      NSLog(@"UDPSocket: Creating new socket");
    }
  }
  
  ~UDPSocket() {
    close();
  }
  
  bool bind(uint16_t port, const std::string& address) {
    // Create UDP options
    nw_parameters_t parameters = nw_parameters_create_udp();
    
    // Set endpoint
    nw_endpoint_t endpoint = nullptr;
    if (address.empty() || address == "0.0.0.0") {
      // Bind to all interfaces
      endpoint = nw_endpoint_create_host(address.c_str(), std::to_string(port).c_str());
    } else {
      endpoint = nw_endpoint_create_host(address.c_str(), std::to_string(port).c_str());
    }
    
    // Create the listener
    _listener = nw_listener_create(parameters);
    
    // Set up the state handler
    nw_listener_set_state_changed_handler(_listener, ^(nw_listener_state_t state, nw_error_t error) {
      if (state == nw_listener_state_ready) {
        if (_debug) {
          NSLog(@"UDPSocket: Listener ready on port %d", port);
        }
        _isListening = true;
        
        // Emit listening event
        if (_onListening) {
          _onListening();
        }
      } else if (state == nw_listener_state_failed) {
        NSString *errorDesc = (__bridge_transfer NSString *)nw_error_copy_description(error);
        if (_debug) {
          NSLog(@"UDPSocket: Listener failed: %@", errorDesc);
        }
        
        // Emit error event
        if (_onError) {
          _onError([errorDesc UTF8String]);
        }
      }
    });
    
    // Set up the connection handler
    nw_listener_set_new_connection_handler(_listener, ^(nw_connection_t connection) {
      // For UDP, we'll receive datagrams through this connection
      nw_connection_set_queue(connection, dispatch_get_main_queue());
      
      nw_connection_set_state_changed_handler(connection, ^(nw_connection_state_t state, nw_error_t error) {
        if (state == nw_connection_state_ready) {
          // Start receiving data
          [self receiveDataOnConnection:connection];
        } else if (state == nw_connection_state_failed) {
          NSString *errorDesc = (__bridge_transfer NSString *)nw_error_copy_description(error);
          if (_debug) {
            NSLog(@"UDPSocket: Connection failed: %@", errorDesc);
          }
          
          // Emit error event
          if (_onError) {
            _onError([errorDesc UTF8String]);
          }
        }
      });
      
      nw_connection_start(connection);
    });
    
    // Start the listener
    nw_listener_set_queue(_listener, dispatch_get_main_queue());
    nw_listener_start(_listener);
    
    return true;
  }
  
  void receiveDataOnConnection(nw_connection_t connection) {
    nw_connection_receive(connection, 1, UINT32_MAX, ^(dispatch_data_t content, nw_content_context_t context, bool is_complete, nw_error_t error) {
      if (error) {
        NSString *errorDesc = (__bridge_transfer NSString *)nw_error_copy_description(error);
        if (_debug) {
          NSLog(@"UDPSocket: Receive error: %@", errorDesc);
        }
        
        // Emit error event
        if (_onError) {
          _onError([errorDesc UTF8String]);
        }
        return;
      }
      
      if (content) {
        // Get remote endpoint info
        nw_endpoint_t remote = nw_connection_copy_endpoint(connection);
        const char *host = nw_endpoint_get_hostname(remote);
        const char *port = nw_endpoint_get_service(remote);
        
        // Convert dispatch_data to NSData
        NSData *data = (NSData *)content;
        
        // Emit message event
        if (_onMessage) {
          _onMessage((const uint8_t *)data.bytes, data.length, host, atoi(port));
        }
        
        nw_release(remote);
      }
      
      // Continue receiving
      if (is_complete) {
        [self receiveDataOnConnection:connection];
      }
    });
  }
  
  bool send(const std::string& data, uint16_t port, const std::string& address) {
    // Create UDP options
    nw_parameters_t parameters = nw_parameters_create_udp();
    
    // Create endpoint
    nw_endpoint_t endpoint = nw_endpoint_create_host(address.c_str(), std::to_string(port).c_str());
    
    // Create connection
    nw_connection_t connection = nw_connection_create(endpoint, parameters);
    nw_connection_set_queue(connection, dispatch_get_main_queue());
    
    // Set up state handler
    nw_connection_set_state_changed_handler(connection, ^(nw_connection_state_t state, nw_error_t error) {
      if (state == nw_connection_state_ready) {
        // Convert data to NSData
        NSData *nsData = [NSData dataWithBytes:data.c_str() length:data.length()];
        
        // Send the data
        nw_connection_send(connection, (__bridge dispatch_data_t)nsData, NW_CONNECTION_DEFAULT_MESSAGE_CONTEXT, true, ^(nw_error_t sendError) {
          if (sendError) {
            NSString *errorDesc = (__bridge_transfer NSString *)nw_error_copy_description(sendError);
            if (_debug) {
              NSLog(@"UDPSocket: Send error: %@", errorDesc);
            }
            
            // Emit error event
            if (_onError) {
              _onError([errorDesc UTF8String]);
            }
          }
          
          // Close the connection after sending
          nw_connection_cancel(connection);
        });
      } else if (state == nw_connection_state_failed) {
        NSString *errorDesc = (__bridge_transfer NSString *)nw_error_copy_description(error);
        if (_debug) {
          NSLog(@"UDPSocket: Connection failed: %@", errorDesc);
        }
        
        // Emit error event
        if (_onError) {
          _onError([errorDesc UTF8String]);
        }
        
        // Clean up
        nw_connection_cancel(connection);
      }
    });
    
    // Start the connection
    nw_connection_start(connection);
    
    return true;
  }
  
  bool addMembership(const std::string& multicastAddress, const std::string& interfaceAddress) {
    // Network.framework handles multicast differently
    // This would require additional implementation
    return false;
  }
  
  bool dropMembership(const std::string& multicastAddress, const std::string& interfaceAddress) {
    // Network.framework handles multicast differently
    // This would require additional implementation
    return false;
  }
  
  bool setBroadcast(bool flag) {
    _broadcastEnabled = flag;
    return true;
  }
  
  void close() {
    if (_listener) {
      nw_listener_cancel(_listener);
      _listener = nullptr;
    }
    
    _isListening = false;
    
    // Emit close event
    if (_onClose) {
      _onClose();
    }
  }
  
  // Event handlers
  std::function<void()> _onListening;
  std::function<void(const std::string&)> _onError;
  std::function<void()> _onClose;
  std::function<void(const uint8_t*, size_t, const char*, int)> _onMessage;
  
private:
  nw_listener_t _listener = nullptr;
  bool _isListening = false;
  bool _broadcastEnabled = false;
  bool _debug = false;
};

} // anonymous namespace

/**
 * UDP Module implementation
 */
class UDPModule : public UDPModuleSpec {
public:
  UDPModule(std::shared_ptr<CallInvoker> jsInvoker) : UDPModuleSpec(jsInvoker) {}
  
  // TurboModule methods
  jsi::Value create(jsi::Runtime& runtime, const jsi::Value& options) override {
    bool debug = false;
    
    // Parse options if provided
    if (options.isObject()) {
      jsi::Object optionsObj = options.asObject(runtime);
      
      if (optionsObj.hasProperty(runtime, "debug")) {
        debug = optionsObj.getProperty(runtime, "debug").asBool();
      }
    }
    
    // Create a new socket
    int socketId = _nextSocketId++;
    _sockets[socketId] = std::make_shared<UDPSocket>(debug);
    
    // Set up event handlers
    auto socket = _sockets[socketId];
    
    socket->_onListening = [this, socketId]() {
      // Emit listening event
      this->emitEvent("listening", socketId);
    };
    
    socket->_onError = [this, socketId](const std::string& error) {
      // Emit error event
      this->emitEvent("error", socketId, error);
    };
    
    socket->_onClose = [this, socketId]() {
      // Emit close event
      this->emitEvent("close", socketId);
    };
    
    socket->_onMessage = [this, socketId](const uint8_t* data, size_t length, const char* host, int port) {
      // Emit message event
      this->emitEvent("message", socketId, data, length, host, port);
    };
    
    return jsi::Value((double)socketId);
  }
  
  jsi::Value bind(jsi::Runtime& runtime, double socketID, double port, const std::string& address) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    bool success = socket->bind((uint16_t)port, address);
    
    return jsi::Value(success);
  }
  
  jsi::Value send(jsi::Runtime& runtime, double socketID, const std::string& data, double port, const std::string& address) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    bool success = socket->send(data, (uint16_t)port, address);
    
    return jsi::Value(success);
  }
  
  jsi::Value close(jsi::Runtime& runtime, double socketID) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    socket->close();
    _sockets.erase(socketId);
    
    return jsi::Value(true);
  }
  
  jsi::Value addMembership(jsi::Runtime& runtime, double socketID, const std::string& multicastAddress, const std::string& interfaceAddress) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    bool success = socket->addMembership(multicastAddress, interfaceAddress);
    
    return jsi::Value(success);
  }
  
  jsi::Value dropMembership(jsi::Runtime& runtime, double socketID, const std::string& multicastAddress, const std::string& interfaceAddress) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    bool success = socket->dropMembership(multicastAddress, interfaceAddress);
    
    return jsi::Value(success);
  }
  
  jsi::Value setBroadcast(jsi::Runtime& runtime, double socketID, bool flag) override {
    int socketId = (int)socketID;
    auto socket = getSocket(socketId);
    
    if (!socket) {
      throw jsi::JSError(runtime, "Socket not found");
    }
    
    bool success = socket->setBroadcast(flag);
    
    return jsi::Value(success);
  }
  
private:
  std::shared_ptr<UDPSocket> getSocket(int socketId) {
    auto it = _sockets.find(socketId);
    if (it != _sockets.end()) {
      return it->second;
    }
    return nullptr;
  }
  
  void emitEvent(const std::string& eventName, int socketId) {
    // Implementation for emitting events to JavaScript
    // This would use the TurboModule event system
  }
  
  void emitEvent(const std::string& eventName, int socketId, const std::string& error) {
    // Implementation for emitting error events
  }
  
  void emitEvent(const std::string& eventName, int socketId, const uint8_t* data, size_t length, const char* host, int port) {
    // Implementation for emitting message events
  }
  
  std::unordered_map<int, std::shared_ptr<UDPSocket>> _sockets;
  int _nextSocketId = 1;
  std::mutex _mutex;
};

// Factory function to create the TurboModule
std::shared_ptr<TurboModule> UDPModuleModuleProvider(const std::string& name, std::shared_ptr<CallInvoker> jsInvoker) {
  if (name == "UDPModule") {
    return std::make_shared<UDPModule>(jsInvoker);
  }
  return nullptr;
} 
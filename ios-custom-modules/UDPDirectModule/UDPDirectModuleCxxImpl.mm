#import "UDPDirectModuleCxxImpl.h"
#import "UDPDirectModule.h"

#import <React/RCTUtils.h>
#import <React/RCTConvert.h>
#import <jsi/jsi.h>
#import <ReactCommon/TurboModuleUtils.h>

using namespace facebook::jsi;
using namespace facebook::react;

namespace facebook {
namespace react {

UDPDirectModuleCxxImpl::UDPDirectModuleCxxImpl(std::shared_ptr<facebook::react::CallInvoker> jsInvoker)
  : NativeUdpModuleCxxSpecJSI(std::move(jsInvoker)) {
  // Get the Objective-C module instance
  objcModule_ = [UDPDirectModule sharedInstance];
  if (!objcModule_) {
    NSLog(@"UDPDirectModuleCxxImpl: Failed to get UDPDirectModule instance");
  }
}

// Helper to convert JSI object to NSDictionary
namespace {
  // Forward declaration
  jsi::Array convertNSArrayToJSIArray(jsi::Runtime& rt, NSArray* array);

  NSDictionary* convertJSIObjectToNSDictionary(jsi::Runtime& rt, const jsi::Object& object) {
    NSMutableDictionary* result = [NSMutableDictionary new];
    jsi::Array propertyNames = object.getPropertyNames(rt);
    size_t size = propertyNames.size(rt);
    for (size_t i = 0; i < size; i++) {
      jsi::String name = propertyNames.getValueAtIndex(rt, i).asString(rt);
      std::string nameStr = name.utf8(rt);
      jsi::Value value = object.getProperty(rt, name);
      if (value.isString()) {
        [result setObject:[NSString stringWithUTF8String:value.asString(rt).utf8(rt).c_str()]
                   forKey:[NSString stringWithUTF8String:nameStr.c_str()]];
      } else if (value.isNumber()) {
        [result setObject:@(value.asNumber())
                   forKey:[NSString stringWithUTF8String:nameStr.c_str()]];
      } else if (value.isBool()) {
        [result setObject:@(value.asBool())
                   forKey:[NSString stringWithUTF8String:nameStr.c_str()]];
      } else if (value.isNull() || value.isUndefined()) {
        [result setObject:[NSNull null]
                   forKey:[NSString stringWithUTF8String:nameStr.c_str()]];
      }
    }
    return result;
  }

  jsi::Object convertNSDictionaryToJSIObject(jsi::Runtime& rt, NSDictionary* dict) {
    jsi::Object result(rt);
    for (NSString* key in dict) {
      id value = dict[key];
      std::string keyStr = [key UTF8String]; // Ensure key is std::string for setProperty
      if ([value isKindOfClass:[NSString class]]) {
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), jsi::String::createFromUtf8(rt, [(NSString*)value UTF8String]));
      } else if ([value isKindOfClass:[NSNumber class]]) {
        NSNumber* number = (NSNumber*)value;
        if (strcmp([number objCType], @encode(BOOL)) == 0) {
          result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), Value([number boolValue]));
        } else {
          result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), Value([number doubleValue]));
        }
      } else if ([value isKindOfClass:[NSArray class]]) { // Handle NSArray
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), convertNSArrayToJSIArray(rt, (NSArray*)value));
      }
      else if ([value isKindOfClass:[NSDictionary class]]) { // Handle nested NSDictionary
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), convertNSDictionaryToJSIObject(rt, (NSDictionary*)value));
      }
       else if ([value isKindOfClass:[NSNull class]]) {
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), Value::null());
      }
    }
    return result;
  }
  
  jsi::Array convertNSArrayToJSIArray(jsi::Runtime& rt, NSArray* array) {
    jsi::Array result(rt, [array count]);
    for (size_t i = 0; i < [array count]; ++i) {
        id value = array[i];
        if ([value isKindOfClass:[NSString class]]) {
            result.setValueAtIndex(rt, i, String::createFromUtf8(rt, [(NSString*)value UTF8String]));
        } else if ([value isKindOfClass:[NSNumber class]]) {
            NSNumber* number = (NSNumber*)value;
            if (strcmp([number objCType], @encode(BOOL)) == 0) {
                result.setValueAtIndex(rt, i, Value([number boolValue]));
            } else {
                result.setValueAtIndex(rt, i, Value([number doubleValue]));
            }
        } else if ([value isKindOfClass:[NSDictionary class]]) {
            result.setValueAtIndex(rt, i, convertNSDictionaryToJSIObject(rt, (NSDictionary*)value));
        } else if ([value isKindOfClass:[NSArray class]]) {
            result.setValueAtIndex(rt, i, convertNSArrayToJSIArray(rt, (NSArray*)value)); // Recursive call
        } else if ([value isKindOfClass:[NSNull class]]) {
            result.setValueAtIndex(rt, i, Value::null());
        } else {
            // For other types, or if you want to be strict, you might log an error or set undefined
            result.setValueAtIndex(rt, i, Value::undefined());
        }
    }
    return result;
  }
}

// Implementations for UDPDirectModuleCxxImpl methods

jsi::Value UDPDirectModuleCxxImpl::createSocket(jsi::Runtime &rt, jsi::Object options) {
  if (!objcModule_) {
    throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, options = std::move(options)](jsi::Runtime &runtime,
                                           const jsi::Value &thisValue,
                                           const jsi::Value *args,
                                           size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Convert options to NSDictionary
        // NSDictionary *optionsDict = convertJSIObjectToNSDictionary(runtime, options);
        
        // Call will be implemented later
        // For now placeholder:
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "createSocket JSI not fully implemented yet"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), port, address = std::move(address)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder for actual ObjC call
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "bind not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::close(jsi::Runtime &rt, jsi::String socketId) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "close not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::closeAllSockets(jsi::Runtime &rt) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "closeAllSockets not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data,
                             double portVal, jsi::String addressVal, std::optional<jsi::Object> options) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), base64Data = std::move(base64Data), 
       portVal, addressVal = std::move(addressVal), 
       options = std::move(options) // TODO: If options are used, convert jsi::Object to NSDictionary or handle appropriately
      ](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "send not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::sendFromArrayBuffer(jsi::Runtime &rt, jsi::String socketId, double bufferId, double offset, double length,
                                                  double portVal, jsi::String addressVal, std::optional<jsi::Object> options) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), bufferId, offset, length, portVal, 
       addressVal = std::move(addressVal), 
       options = std::move(options) // TODO: If options are used, convert jsi::Object to NSDictionary or handle appropriately
      ](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "sendFromArrayBuffer not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

// Buffer Management
jsi::Value UDPDirectModuleCxxImpl::createSharedArrayBuffer(jsi::Runtime &rt, double size) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, size](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "createSharedArrayBuffer not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::releaseSharedArrayBuffer(jsi::Runtime &rt, double bufferId) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, bufferId](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "releaseSharedArrayBuffer not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::getSharedBufferObject(jsi::Runtime &rt, double bufferId) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, bufferId](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "getSharedBufferObject not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

// Network Information
jsi::Array UDPDirectModuleCxxImpl::getLocalIPAddresses(jsi::Runtime &rt) {
  if (objcModule_) {
    NSArray *ips = [objcModule_ getLocalIPAddresses]; // Assuming this ObjC method exists and is synchronous
    return convertNSArrayToJSIArray(rt, ips);
  }
  return jsi::Array(rt, 0);
}

jsi::Value UDPDirectModuleCxxImpl::address(jsi::Runtime &rt, jsi::String socketId) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "address not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}
  
// Socket Options
jsi::Value UDPDirectModuleCxxImpl::setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool flag) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), flag](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "setBroadcast not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), ttl](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "setTTL not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), ttl](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "setMulticastTTL not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), flag](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "setMulticastLoopback not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}
  
// Multicast Operations
jsi::Value UDPDirectModuleCxxImpl::addMembership(jsi::Runtime &rt, jsi::String socketId, 
                                          jsi::String multicastAddress, jsi::String interfaceAddress) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), multicastAddress = std::move(multicastAddress), 
       interfaceAddress = std::move(interfaceAddress)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "addMembership not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

jsi::Value UDPDirectModuleCxxImpl::dropMembership(jsi::Runtime &rt, jsi::String socketId, 
                                           jsi::String multicastAddress, jsi::String interfaceAddress) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId), multicastAddress = std::move(multicastAddress), 
       interfaceAddress = std::move(interfaceAddress)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "dropMembership not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}
  
// Event Handling
jsi::Value UDPDirectModuleCxxImpl::setDataEventHandler(jsi::Runtime &rt, jsi::String socketId) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, socketId = std::move(socketId)](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "setDataEventHandler not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}
  
jsi::Value UDPDirectModuleCxxImpl::forciblyReleasePort(jsi::Runtime &rt, double port) {
  if (!objcModule_) { 
    throw jsi::JSError(rt, "objcModule_ not available");
  }
  
  // Create a promise to return
  auto promiseCtorValue = rt.global().getProperty(rt, "Promise");
  auto promiseCtor = promiseCtorValue.asObject(rt).asFunction(rt);
  
  auto promise = promiseCtor.callAsConstructor(rt, jsi::Function::createFromHostFunction(
      rt,
      jsi::PropNameID::forAscii(rt, "executor"),
      2,  // resolve, reject
      [this, port](
          jsi::Runtime &runtime,
          const jsi::Value &thisValue,
          const jsi::Value *args,
          size_t count) -> jsi::Value {
        jsi::Function resolve = args[0].asObject(runtime).asFunction(runtime);
        jsi::Function reject = args[1].asObject(runtime).asFunction(runtime);
        
        // Placeholder
        reject.call(runtime, jsi::String::createFromUtf8(runtime, "forciblyReleasePort not implemented"));
        
        return jsi::Value::undefined();
      }));
  
  return promise;
}

// Constants method - was likely correct
jsi::Object UDPDirectModuleCxxImpl::getConstants(jsi::Runtime &rt) {
  jsi::Object constants(rt);
  if (objcModule_) {
      constants.setProperty(rt, "VERSION", String::createFromUtf8(rt, "1.0.0")); // Example
      constants.setProperty(rt, "TURBO_ENABLED", Value(true));
  } else {
      constants.setProperty(rt, "VERSION", String::createFromUtf8(rt, "unknown"));
      constants.setProperty(rt, "TURBO_ENABLED", Value(false));
  }
  return constants;
}

// Invalidation method - was likely correct
void UDPDirectModuleCxxImpl::invalidate() {
  if (objcModule_) {
      objcModule_ = nil; 
  }
}

// Event Emitter methods
void UDPDirectModuleCxxImpl::addListener(jsi::Runtime &rt, jsi::String eventName) {
  if (objcModule_) {
    // [objcModule_ addListener:[NSString stringWithUTF8String:eventName.utf8(rt).c_str()]];
    // TODO: Implement addListener
  }
}

void UDPDirectModuleCxxImpl::removeListeners(jsi::Runtime &rt, double count) {
  if (objcModule_) {
    // [objcModule_ removeListenersNative:count]; // Ensure ObjC method exists
  }
}

} // namespace react
} // namespace facebook
 
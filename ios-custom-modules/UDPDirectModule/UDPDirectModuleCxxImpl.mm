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
      if ([value isKindOfClass:[NSString class]]) {
        result.setProperty(rt, String::createFromUtf8(rt, [key UTF8String]), String::createFromUtf8(rt, [(NSString*)value UTF8String]));
      } else if ([value isKindOfClass:[NSNumber class]]) {
        NSNumber* number = (NSNumber*)value;
        if (strcmp([number objCType], @encode(BOOL)) == 0) {
          result.setProperty(rt, String::createFromUtf8(rt, [key UTF8String]), Value([number boolValue]));
        } else {
          result.setProperty(rt, String::createFromUtf8(rt, [key UTF8String]), Value([number doubleValue]));
        }
      } else if ([value isKindOfClass:[NSNull class]]) {
        result.setProperty(rt, String::createFromUtf8(rt, [key UTF8String]), Value::null());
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
        }
        // Add other type conversions if needed
    }
    return result;
  }
}

// Basic implementations that delegate to Objective-C
jsi::Value UDPDirectModuleCxxImpl::createSocket(jsi::Runtime &rt, jsi::Object options) {
  if (!objcModule_) {
    // Return a rejected promise indicating module not available
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
          promise->reject(std::move(errorObject));
        });
  }

  NSDictionary *optionsDict = convertJSIObjectToNSDictionary(rt, options);

  // Wrap the Objective-C promise API into a JSI promise
  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this, optionsDict](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        // Bridge to Objective-C async method
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
          if ([resolvedValue isKindOfClass:[NSDictionary class]]) {
            jsi::Object jsObj = convertNSDictionaryToJSIObject(rtPromise, (NSDictionary *)resolvedValue);
            promise->resolve(std::move(jsObj));
          } else {
            // Fallback to undefined if unexpected type
            promise->resolve(jsi::Value::undefined());
          }
        };

        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          
          std::string messageStr;
          if (message) {
            messageStr = [message UTF8String];
          } else if (error && [error localizedDescription]) {
            messageStr = [[error localizedDescription] UTF8String];
          } else if (code) {
            messageStr = [code UTF8String];
          } else {
            messageStr = "Unknown error";
          }
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));

          if (error && [error userInfo]) {
            errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          }
          promise->reject(std::move(errorObject));
        };

        [objcModule_ createSocket:optionsDict resolve:resolve reject:reject];
      });
}

// The rest of the methods should be implemented similarly, delegating to Objective-C
// This is just a minimal implementation to get things working

// Constants are easier, we can just use the ones from the Objective-C module
jsi::Object UDPDirectModuleCxxImpl::getConstants(jsi::Runtime &rt) {
  jsi::Object constants(rt);
  if (objcModule_) {
      // NSDictionary *objcConstants = @{}; // Placeholder [objcModule_ constantsToExport];
      // For now, use hardcoded as before, assuming getConstants is not from JSI spec but a direct call.
      constants.setProperty(rt, "VERSION", String::createFromUtf8(rt, "1.0.0"));
      constants.setProperty(rt, "TURBO_ENABLED", Value(true));
  } else {
      constants.setProperty(rt, "VERSION", String::createFromUtf8(rt, "unknown"));
      constants.setProperty(rt, "TURBO_ENABLED", Value(false));
  }
  return constants;
}

// Minimal implementations for required methods
void UDPDirectModuleCxxImpl::addListener(jsi::Runtime &rt, jsi::String eventName) {
  if (objcModule_) {
    // [objcModule_ addListener:eventName.utf8(rt)]; // This would need a method in ObjC module
  }
}

void UDPDirectModuleCxxImpl::removeListeners(jsi::Runtime &rt, double count) {
  if (objcModule_) {
    // [objcModule_ removeListeners:count]; // This would need a method in ObjC module
  }
}

// Stub implementations for the remaining methods - adjust return types to jsi::Value where needed
jsi::Value UDPDirectModuleCxxImpl::bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address) {
  if (!objcModule_) {
    // Return a rejected promise indicating module not available
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
          promise->reject(std::move(errorObject));
        });
  }

  std::string socketIdStr = socketId.utf8(rt);
  std::string addressStr = address.utf8(rt);
  NSNumber *socketIdNum = @([socketIdStr intValue]);
  NSString *addressNS = [NSString stringWithUTF8String:addressStr.c_str()];
  NSNumber *portNum = @(port);

  // Wrap the Objective-C promise API into a JSI promise
  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this, socketIdNum, portNum, addressNS](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        // Bridge to Objective-C async method
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
          if ([resolvedValue isKindOfClass:[NSDictionary class]]) {
            jsi::Object jsObj = convertNSDictionaryToJSIObject(rtPromise, (NSDictionary *)resolvedValue);
            promise->resolve(std::move(jsObj));
          } else if ([resolvedValue isKindOfClass:[NSNumber class]]) {
            promise->resolve(jsi::Value([(NSNumber*)resolvedValue doubleValue]));
          } else {
            // Fallback to undefined if unexpected type
            promise->resolve(jsi::Value::undefined());
          }
        };

        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          
          std::string messageStr;
          if (message) {
            messageStr = [message UTF8String];
          } else if (error && [error localizedDescription]) {
            messageStr = [[error localizedDescription] UTF8String];
          } else if (code) {
            messageStr = [code UTF8String];
          } else {
            messageStr = "Unknown error";
          }
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));

          if (error && [error userInfo]) {
            errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          }
          promise->reject(std::move(errorObject));
        };

        [objcModule_ bind:socketIdNum port:portNum address:addressNS resolve:resolve reject:reject];
      });
}

jsi::Value UDPDirectModuleCxxImpl::close(jsi::Runtime &rt, jsi::String socketId) {
  if (!objcModule_) {
    // Return a rejected promise indicating module not available
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
          promise->reject(std::move(errorObject));
        });
  }

  std::string socketIdStr = socketId.utf8(rt);
  NSNumber *socketIdNum = @([socketIdStr intValue]);

  // Wrap the Objective-C promise API into a JSI promise
  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this, socketIdNum](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        // Bridge to Objective-C async method
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
          if ([resolvedValue isKindOfClass:[NSDictionary class]]) {
            jsi::Object jsObj = convertNSDictionaryToJSIObject(rtPromise, (NSDictionary *)resolvedValue);
            promise->resolve(std::move(jsObj));
          } else if ([resolvedValue isKindOfClass:[NSNumber class]]) {
            promise->resolve(jsi::Value([(NSNumber*)resolvedValue doubleValue]));
          } else {
            // Fallback to undefined if unexpected type
            promise->resolve(jsi::Value::undefined());
          }
        };

        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          
          std::string messageStr;
          if (message) {
            messageStr = [message UTF8String];
          } else if (error && [error localizedDescription]) {
            messageStr = [[error localizedDescription] UTF8String];
          } else if (code) {
            messageStr = [code UTF8String];
          } else {
            messageStr = "Unknown error";
          }
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));

          if (error && [error userInfo]) {
            errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          }
          promise->reject(std::move(errorObject));
        };

        [objcModule_ close:socketIdNum resolve:resolve reject:reject];
      });
}

jsi::Value UDPDirectModuleCxxImpl::closeAllSockets(jsi::Runtime &rt) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
      jsi::Object errorObject(rtPromise);
      errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
      errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
      promise->reject(std::move(errorObject));
    });
  }
  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) { promise->resolve(jsi::Value(true)); };
        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
        };
        [objcModule_ closeAllSockets:resolve reject:reject];
      });
}

jsi::Value UDPDirectModuleCxxImpl::send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data, double port, jsi::String address, jsi::Object options) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
          promise->reject(std::move(errorObject));
        });
  }
  std::string sid = socketId.utf8(rt);
  std::string b64 = base64Data.utf8(rt);
  std::string addr = address.utf8(rt);
  NSNumber *sidNum = @([sid intValue]);
  NSString *addrNS = [NSString stringWithUTF8String:addr.c_str()];
  NSString *b64NS = [NSString stringWithUTF8String:b64.c_str()];
  NSDictionary *opts = convertJSIObjectToNSDictionary(rt, options);
  NSNumber *portNum = @(port);
  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, b64NS, portNum, addrNS, opts](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> p){
      RCTPromiseResolveBlock res = ^(id v){ p->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock rej = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String];
          else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          p->reject(std::move(errorObject));
      };
      [objcModule_ send:sidNum base64Data:b64NS port:portNum address:addrNS options:opts resolve:res reject:rej];
  });
}

jsi::Array UDPDirectModuleCxxImpl::getLocalIPAddresses(jsi::Runtime &rt) {
    if (!objcModule_) return jsi::Array(rt, 0); // Return empty array
    // This is a synchronous call in the Spec, assuming ObjC method is also synchronous
    NSArray* objcAddresses = @[]; // Placeholder: [objcModule_ getLocalIPAddresses];
    // TODO: Get actual addresses from objcModule_ and convert
    // For now, returning an empty array to match the jsi::Array return type.
    jsi::Array addressesArray(rt, objcAddresses.count);
    for (size_t i = 0; i < objcAddresses.count; ++i) {
        if ([objcAddresses[i] isKindOfClass:[NSString class]]) {
            addressesArray.setValueAtIndex(rt, i, String::createFromUtf8(rt, [(NSString*)objcAddresses[i] UTF8String]));
        }
    }
    return addressesArray;
}

jsi::Value UDPDirectModuleCxxImpl::address(jsi::Runtime &rt, jsi::String socketId) {
  // Stub: Delegate to objcModule_
  return jsi::Value::undefined();
}

jsi::Value UDPDirectModuleCxxImpl::setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool enable) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
      jsi::Object errorObject(rtPromise);
      errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
      errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
      promise->reject(std::move(errorObject));
    });
  }
  std::string sid = socketId.utf8(rt);
  NSNumber *sidNum = @([sid intValue]);
  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, enable](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> p){
      RCTPromiseResolveBlock res = ^(id v){ p->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock rej = ^(NSString *code, NSString *message, NSError *error) {
        jsi::Object errorObject(rtPromise);
        errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
        std::string messageStr;
        if (message) messageStr = [message UTF8String];
        else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
        else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
        errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
        if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
        p->reject(std::move(errorObject));
      };
      [objcModule_ setBroadcast:sidNum enable:enable resolve:res reject:rej];
  });
}

jsi::Value UDPDirectModuleCxxImpl::setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
      jsi::Object errorObject(rtPromise);
      errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
      errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
      promise->reject(std::move(errorObject));
    });
  }
  std::string socketIdStr = socketId.utf8(rt);
  NSNumber *socketIdNum = @([socketIdStr intValue]);
  NSNumber *ttlNum = @(ttl);

  return facebook::react::createPromiseAsJSIValue(
      rt,
      [this, socketIdNum, ttlNum](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        RCTPromiseResolveBlock resolve = ^(id resolvedValue) { promise->resolve(jsi::Value(true)); };
        RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
        };
        [objcModule_ setTTL:socketIdNum ttl:ttlNum resolve:resolve reject:reject];
      });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        jsi::Object errorObject(rtPromise);
        errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
        errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
        promise->reject(std::move(errorObject));
    });
  }
  std::string sid = socketId.utf8(rt);
  NSNumber *sidNum = @([sid intValue]);
  NSNumber *ttlNum = @(ttl);
  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, ttlNum](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise){
      RCTPromiseResolveBlock resolve = ^(id v){ promise->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
      };
      // Assuming objcModule_ has a method like setMulticastTTL:ttl:resolve:reject:
      // If not, this needs to call the correct ObjC equivalent, possibly via a wrapper if the signature differs.
      // For now, proceeding with the assumption that a compatible ObjC method exists.
      [objcModule_ setMulticastTTL:sidNum ttl:ttlNum resolve:resolve reject:reject];
  });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        jsi::Object errorObject(rtPromise);
        errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
        errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
        promise->reject(std::move(errorObject));
    });
  }
  std::string sid = socketId.utf8(rt);
  NSNumber *sidNum = @([sid intValue]);
  BOOL enable = flag;
  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, enable](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise){
      RCTPromiseResolveBlock resolve = ^(id v){ promise->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
      };
      // Assuming objcModule_ has a method like setMulticastLoopback:enable:resolve:reject:
      [objcModule_ setMulticastLoopback:sidNum enable:enable resolve:resolve reject:reject];
  });
}

jsi::Value UDPDirectModuleCxxImpl::addMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        jsi::Object errorObject(rtPromise);
        errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
        errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
        promise->reject(std::move(errorObject));
    });
  }
  std::string sid = socketId.utf8(rt);
  std::string maddr = multicastAddress.utf8(rt);
  // interfaceAddress is optional or might not be used directly by the ObjC joinMulticastGroup
  // NSString *ifaceNS = interfaceAddress.empty() ? nil : [NSString stringWithUTF8String:interfaceAddress.utf8(rt).c_str()];
  NSNumber *sidNum = @([sid intValue]);
  NSString *maddrNS = [NSString stringWithUTF8String:maddr.c_str()];
  
  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, maddrNS](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise){
      RCTPromiseResolveBlock resolve = ^(id v){ promise->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
      };
      // This should call the ObjC joinMulticastGroup method. The interfaceAddress part might need adjustment
      // depending on how the ObjC method `joinMulticastGroup` handles it (e.g., if it takes an interface param).
      // The ObjC `joinMulticastGroup` only takes (socketId, address, resolve, reject)
      [objcModule_ joinMulticastGroup:sidNum address:maddrNS resolve:resolve reject:reject];
  });
}

jsi::Value UDPDirectModuleCxxImpl::dropMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
  if (!objcModule_) {
    return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
        jsi::Object errorObject(rtPromise);
        errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
        errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
        promise->reject(std::move(errorObject));
    });
  }
  std::string sid = socketId.utf8(rt);
  std::string maddr = multicastAddress.utf8(rt);
  // NSString *ifaceNS = interfaceAddress.empty() ? nil : [NSString stringWithUTF8String:interfaceAddress.utf8(rt).c_str()];
  NSNumber *sidNum = @([sid intValue]);
  NSString *maddrNS = [NSString stringWithUTF8String:maddr.c_str()];

  return facebook::react::createPromiseAsJSIValue(rt, [this, sidNum, maddrNS](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise){
      RCTPromiseResolveBlock resolve = ^(id v){ promise->resolve(jsi::Value(true)); };
      RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
          jsi::Object errorObject(rtPromise);
          errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
          std::string messageStr;
          if (message) messageStr = [message UTF8String];
          else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
          else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
          errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
          if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
          promise->reject(std::move(errorObject));
      };
      // Similarly, this should call the ObjC leaveMulticastGroup method.
      [objcModule_ leaveMulticastGroup:sidNum address:maddrNS resolve:resolve reject:reject];
  });
}

jsi::Value UDPDirectModuleCxxImpl::setDataEventHandler(jsi::Runtime &rt, jsi::String socketId) {
  // Stub: Delegate to objcModule_
  return jsi::Value::undefined();
}

jsi::Value UDPDirectModuleCxxImpl::forciblyReleasePort(jsi::Runtime &rt, double port) {
  // Stub: Delegate to objcModule_
  return jsi::Value::undefined();
}

jsi::Value UDPDirectModuleCxxImpl::joinMulticastGroup(jsi::Runtime &rt, jsi::String socketId, jsi::String address) {
    if (!objcModule_) {
        return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            jsi::Object errorObject(rtPromise);
            errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
            errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
            promise->reject(std::move(errorObject));
        });
    }
    std::string socketIdStr = socketId.utf8(rt);
    NSNumber *socketIdNum = @([socketIdStr intValue]);
    NSString *addressNS = [NSString stringWithUTF8String:address.utf8(rt).c_str()];

    return facebook::react::createPromiseAsJSIValue(
        rt,
        [this, socketIdNum, addressNS](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            RCTPromiseResolveBlock resolve = ^(id resolvedValue) { promise->resolve(jsi::Value(true)); };
            RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
                jsi::Object errorObject(rtPromise);
                errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
                std::string messageStr;
                if (message) messageStr = [message UTF8String];
                else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
                else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
                errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
                if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
                promise->reject(std::move(errorObject));
            };
            [objcModule_ joinMulticastGroup:socketIdNum address:addressNS resolve:resolve reject:reject];
        });
}

jsi::Value UDPDirectModuleCxxImpl::leaveMulticastGroup(jsi::Runtime &rt, jsi::String socketId, jsi::String address) {
     if (!objcModule_) {
        return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            jsi::Object errorObject(rtPromise);
            errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
            errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available"));
            promise->reject(std::move(errorObject));
        });
    }
    std::string socketIdStr = socketId.utf8(rt);
    NSNumber *socketIdNum = @([socketIdStr intValue]);
    NSString *addressNS = [NSString stringWithUTF8String:address.utf8(rt).c_str()];

    return facebook::react::createPromiseAsJSIValue(
        rt,
        [this, socketIdNum, addressNS](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            RCTPromiseResolveBlock resolve = ^(id resolvedValue) { promise->resolve(jsi::Value(true)); };
            RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
                jsi::Object errorObject(rtPromise);
                errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
                std::string messageStr;
                if (message) messageStr = [message UTF8String];
                else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
                else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
                errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
                if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
                promise->reject(std::move(errorObject));
            };
            [objcModule_ leaveMulticastGroup:socketIdNum address:addressNS resolve:resolve reject:reject];
        });
}

// New zero-copy related methods
jsi::Value UDPDirectModuleCxxImpl::createSharedArrayBuffer(jsi::Runtime &rt, double size) {
    if (!objcModule_) {
        return facebook::react::createPromiseAsJSIValue(rt, [](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            jsi::Object errorObject(rtPromise);
            errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "MODULE_UNAVAILABLE"));
            errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "UDPDirectModule Objective-C instance not available for createSharedArrayBuffer"));
            promise->reject(std::move(errorObject));
        });
    }
    NSNumber *sizeNum = @(size);
    return facebook::react::createPromiseAsJSIValue(
        rt,
        [this, sizeNum](jsi::Runtime &rtPromise, std::shared_ptr<facebook::react::Promise> promise) {
            RCTPromiseResolveBlock resolve = ^(id resolvedValue) {
                if ([resolvedValue isKindOfClass:[NSNumber class]]) { // Expecting bufferId (NSNumber)
                    promise->resolve(jsi::Value([(NSNumber*)resolvedValue doubleValue]));
                } else {
                    jsi::Object errorObject(rtPromise);
                    errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, "INVALID_RESOLUTION_TYPE"));
                    errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, "createSharedArrayBuffer ObjC resolved with unexpected type instead of buffer ID (NSNumber)."));
                    promise->reject(std::move(errorObject));
                }
            };
            RCTPromiseRejectBlock reject = ^(NSString *code, NSString *message, NSError *error) {
                jsi::Object errorObject(rtPromise);
                errorObject.setProperty(rtPromise, "code", jsi::String::createFromUtf8(rtPromise, [code UTF8String]));
                std::string messageStr;
                if (message) messageStr = [message UTF8String];
                else if (error && [error localizedDescription]) messageStr = [[error localizedDescription] UTF8String];
                else if (code) messageStr = [code UTF8String]; else messageStr = "Unknown error";
                errorObject.setProperty(rtPromise, "message", jsi::String::createFromUtf8(rtPromise, messageStr));
                if (error && [error userInfo]) errorObject.setProperty(rtPromise, "userInfo", convertNSDictionaryToJSIObject(rtPromise, [error userInfo]));
                promise->reject(std::move(errorObject));
            };
            [objcModule_ createSharedArrayBuffer:sizeNum resolve:resolve reject:reject]; // Correct ObjC call
        });
}

} // namespace react
} // namespace facebook
 
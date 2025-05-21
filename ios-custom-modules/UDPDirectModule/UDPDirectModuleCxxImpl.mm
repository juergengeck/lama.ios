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

namespace {
  // Forward declaration
  jsi::Array convertNSArrayToJSIArray(jsi::Runtime& rt, NSArray* array);
  NSDictionary* convertJSIObjectToNSDictionary(jsi::Runtime& rt, const jsi::Object& object);
  jsi::Object convertNSDictionaryToJSIObject(jsi::Runtime& rt, NSDictionary* dict);

  // Helper function to create a JSI promise and manage its lifecycle
  // Define JSPromise struct for use in createPromise
  struct JSPromise {
      std::shared_ptr<jsi::Function> resolve;
      std::shared_ptr<jsi::Function> reject;
  };

  jsi::Value createPromise(jsi::Runtime &rt, std::function<void(jsi::Runtime &rt, std::shared_ptr<JSPromise>)> executorBody) {
      jsi::Function promiseConstructor = rt.global().getPropertyAsFunction(rt, "Promise");
      return promiseConstructor.callAsConstructor(rt, jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "executor"), 2,
          [executorBody](jsi::Runtime &runtime, const jsi::Value &thisVal, const jsi::Value *args, size_t count) {
              auto resolve = std::make_shared<jsi::Function>(args[0].asObject(runtime).asFunction(runtime));
              auto reject = std::make_shared<jsi::Function>(args[1].asObject(runtime).asFunction(runtime));
              
              auto jsPromise = std::make_shared<JSPromise>(JSPromise{resolve, reject});

              executorBody(runtime, jsPromise);

              return jsi::Value::undefined();
          }
      ));
  }

  // Helper to extract socket ID (as long long) from jsi::Value or jsi::String
  long long getSocketIdFromJSI(jsi::Runtime &rt, const jsi::String &socketIdJsiStr) {
      std::string socketIdStdStr = socketIdJsiStr.utf8(rt);
          try {
              return std::stoll(socketIdStdStr);
          } catch (const std::invalid_argument& ia) {
              throw jsi::JSError(rt, "Invalid socketId string format for stoll: " + socketIdStdStr);
          } catch (const std::out_of_range& oor) {
              throw jsi::JSError(rt, "SocketId string out of range for stoll: " + socketIdStdStr);
          }
  }
  
  // Overload for when socketId might be passed as a jsi::Value (e.g. from older code or generic handlers)
  // However, the generated spec uses specific types (jsi::String or double for IDs generally)
  // This overload might become less necessary as code fully aligns with typed JSI calls.
  long long getSocketIdFromJSI(jsi::Runtime &rt, const jsi::Value &socketIdArg) {
      if (socketIdArg.isString()) {
          return getSocketIdFromJSI(rt, socketIdArg.asString(rt)); // Call the jsi::String version
      } else if (socketIdArg.isNumber()) { 
          double socketIdDouble = socketIdArg.asNumber();
          if (socketIdDouble < 0 || socketIdDouble > static_cast<double>(LLONG_MAX) || floor(socketIdDouble) != socketIdDouble) {
               throw jsi::JSError(rt, "SocketId number out of range or not an integer");
          }
          return static_cast<long long>(socketIdDouble);
      }
      throw jsi::JSError(rt, "socketId must be a string or number");
  }

  // Helper to convert long long to NSNumber*
  NSNumber* longLongToNSNumber(long long val) {
      return [NSNumber numberWithLongLong:val];
  }

  // Helper to convert std::string to NSString*
  NSString* stringToNSString(jsi::Runtime &rt, const std::string& stdStr) {
      return [NSString stringWithUTF8String:stdStr.c_str()];
  }

  // Helper to format reject messages
  std::string formatRejectMessage(NSString *code, NSString *message, NSError *error) {
      std::string errMsg = "Unknown error";
      if (message) {
          errMsg = [message UTF8String];
          if (code) {
              errMsg = std::string([code UTF8String]) + ": " + errMsg;
          }
      } else if (error) {
          errMsg = [[error localizedDescription] UTF8String];
          if (code) { 
               errMsg = std::string([code UTF8String]) + " (NativeError): " + errMsg;
          } else {
              errMsg = "NativeError: " + errMsg;
          }
      } else if (code) {
          errMsg = [code UTF8String];
      }
      return errMsg;
  }

  // Existing convertJSIObjectToNSDictionary, convertNSDictionaryToJSIObject, convertNSArrayToJSIArray follow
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
        // Fallthrough to return undefined might be better depending on how JSError is handled upstream
        // or return createRejectedPromise(rt, "UDPDirectModule Objective-C instance not available");
    }
    // options is already a jsi::Object, no need for: if (count < 1 || !args[0].isObject())
    // and no need for: jsi::Object options = args[0].asObject(rt);

    NSDictionary *optionsDict = convertJSIObjectToNSDictionary(rt, options); // This helper should still work

    return createPromise(rt, [this, &rt, capturedOptionsDict = facebook::react::objc::retain(optionsDict)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            std::string socketIdStr;
            if ([result isKindOfClass:[NSString class]]) {
                socketIdStr = [(NSString*)result UTF8String];
            } else if ([result isKindOfClass:[NSNumber class]]) { // ObjC might return NSNumber
                socketIdStr = [[(NSNumber*)result stringValue] UTF8String];
            } else {
                std::string errMsg = "createSocket ObjC resolved with unexpected type for socketId. Expected NSString or NSNumber.";
                // Ensure jsPromise and runtime are captured for async call
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
                facebook::react::objc::release(capturedOptionsDict);
                return;
            }
            
            // Ensure jsPromise and runtime are captured for async call
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, socketIdStrCapture = socketIdStr] () mutable {
                jsi::Object resultObj(runtime); // Create JSI object {socketId: string} as per TS spec
                resultObj.setProperty(runtime, "socketId", jsi::String::createFromUtf8(runtime, socketIdStrCapture));
                jsPromiseCapture->resolve->call(runtime, std::move(resultObj));
            });
            facebook::react::objc::release(capturedOptionsDict);
        };

        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            // Ensure jsPromise and runtime are captured for async call
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedOptionsDict);
        };
        
        if ([objcModule_ respondsToSelector:@selector(createSocket:resolve:reject:)]) {
            [objcModule_ createSocket:capturedOptionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'createSocket:resolve:reject:' not found.";
            // Ensure jsPromise and runtime are captured for async call
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                 jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedOptionsDict);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address) {
    if (!objcModule_) {
      throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }

    long long socketIdLong = getSocketIdFromJSI(rt, socketId); // getSocketIdFromJSI adapted for jsi::String
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), capturedPortNum = facebook::react::objc::retain(portNum), capturedAddressStr = facebook::react::objc::retain(addressStr)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec for bind: Promise<BindInfoSpec>; BindInfoSpec { address: string; port: number; }
            if ([result isKindOfClass:[NSDictionary class]]) {
                jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, resultObjCapture = std::move(resultObj)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(resultObjCapture));
                });
            } else {
                 std::string errMsg = "bind ObjC resolved with unexpected type. Expected NSDictionary.";
                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
        };

        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
        };

        if ([objcModule_ respondsToSelector:@selector(bind:port:address:resolve:reject:)]) {
            [objcModule_ bind:capturedSocketIdNum port:capturedPortNum address:capturedAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
             std::string errMsg = "Objective-C method 'bind:port:address:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::close(jsi::Runtime &rt, jsi::String socketId) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(close:resolve:reject:)]) {
            [objcModule_ close:capturedSocketIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'close:resolve:reject:' not found.";
             this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::closeAllSockets(jsi::Runtime &rt) {
    if (!objcModule_) { 
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
  
    return createPromise(rt, [this, &rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec: Promise<{ closed: number }>
            if ([result isKindOfClass:[NSDictionary class]]) {
                 jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, resultObjCapture = std::move(resultObj)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(resultObjCapture));
                });
            } else if ([result isKindOfClass:[NSNumber class]]) { // ObjC might just return the count
                jsi::Object resultObj(runtime);
                resultObj.setProperty(runtime, "closed", [(NSNumber*)result doubleValue]);
                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, resultObjCapture = std::move(resultObj)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(resultObjCapture));
                });
            } else {
                std::string errMsg = "closeAllSockets ObjC resolved with unexpected type. Expected NSDictionary or NSNumber.";
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(closeAllSockets:reject:)]) {
            [objcModule_ closeAllSockets:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'closeAllSockets:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data, double port, jsi::String address, std::optional<jsi::Object> options) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }

    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *base64DataStr = stringToNSString(rt, base64Data.utf8(rt));
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));
    NSDictionary *optionsDict = nullptr;
    if (options.has_value()) {
        optionsDict = convertJSIObjectToNSDictionary(rt, options.value());
    }

    return createPromise(rt, [this, &rt, 
                              capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), 
                              capturedBase64DataStr = facebook::react::objc::retain(base64DataStr), 
                              capturedPortNum = facebook::react::objc::retain(portNum), 
                              capturedAddressStr = facebook::react::objc::retain(addressStr), 
                              capturedOptionsDict = facebook::react::objc::retain(optionsDict)]
                              (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBase64DataStr);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBase64DataStr);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        };

        if ([objcModule_ respondsToSelector:@selector(send:base64Data:port:address:options:resolve:reject:)]) {
            [objcModule_ send:capturedSocketIdNum base64Data:capturedBase64DataStr port:capturedPortNum address:capturedAddressStr options:capturedOptionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'send:base64Data:port:address:options:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBase64DataStr);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::sendFromArrayBuffer(jsi::Runtime &rt, jsi::String socketId, double bufferId, double offset, double length, double port, jsi::String address, std::optional<jsi::Object> options) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId]; // Assuming bufferId is passed as number from JS
    NSNumber *offsetNum = [NSNumber numberWithDouble:offset];
    NSNumber *lengthNum = [NSNumber numberWithDouble:length];
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));
    NSDictionary *optionsDict = nullptr;
    if (options.has_value()) {
        optionsDict = convertJSIObjectToNSDictionary(rt, options.value());
    }

    return createPromise(rt, [this, &rt, 
                              capturedSocketIdNum = facebook::react::objc::retain(socketIdNum),
                              capturedBufferIdNum = facebook::react::objc::retain(bufferIdNum),
                              capturedOffsetNum = facebook::react::objc::retain(offsetNum),
                              capturedLengthNum = facebook::react::objc::retain(lengthNum),
                              capturedPortNum = facebook::react::objc::retain(portNum),
                              capturedAddressStr = facebook::react::objc::retain(addressStr),
                              capturedOptionsDict = facebook::react::objc::retain(optionsDict)]
                              (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBufferIdNum);
            facebook::react::objc::release(capturedOffsetNum);
            facebook::react::objc::release(capturedLengthNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBufferIdNum);
            facebook::react::objc::release(capturedOffsetNum);
            facebook::react::objc::release(capturedLengthNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        };

        if ([objcModule_ respondsToSelector:@selector(sendFromArrayBuffer:bufferId:offset:length:port:address:options:resolve:reject:)]) {
            [objcModule_ sendFromArrayBuffer:capturedSocketIdNum bufferId:capturedBufferIdNum offset:capturedOffsetNum length:capturedLengthNum port:capturedPortNum address:capturedAddressStr options:capturedOptionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'sendFromArrayBuffer:bufferId:offset:length:port:address:options:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedBufferIdNum);
            facebook::react::objc::release(capturedOffsetNum);
            facebook::react::objc::release(capturedLengthNum);
            facebook::react::objc::release(capturedPortNum);
            facebook::react::objc::release(capturedAddressStr);
            if (capturedOptionsDict) facebook::react::objc::release(capturedOptionsDict);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::createSharedArrayBuffer(jsi::Runtime &rt, double size) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    NSNumber *sizeNum = [NSNumber numberWithDouble:size];

    return createPromise(rt, [this, &rt, capturedSizeNum = facebook::react::objc::retain(sizeNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec: Promise<number> (returns bufferId)
            if ([result isKindOfClass:[NSNumber class]]) {
                double bufferId = [(NSNumber*)result doubleValue];
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, bufferIdCapture = bufferId] () mutable {
                    jsPromiseCapture->resolve->call(runtime, jsi::Value(bufferIdCapture));
                });
            } else {
                std::string errMsg = "createSharedArrayBuffer ObjC resolved with unexpected type. Expected NSNumber for bufferId.";
                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
            facebook::react::objc::release(capturedSizeNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSizeNum);
        };

        if ([objcModule_ respondsToSelector:@selector(createSharedArrayBuffer:resolve:reject:)]) {
            [objcModule_ createSharedArrayBuffer:capturedSizeNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'createSharedArrayBuffer:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSizeNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::releaseSharedArrayBuffer(jsi::Runtime &rt, double bufferId) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId];

    return createPromise(rt, [this, &rt, capturedBufferIdNum = facebook::react::objc::retain(bufferIdNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedBufferIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedBufferIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(releaseSharedArrayBuffer:resolve:reject:)]) {
            [objcModule_ releaseSharedArrayBuffer:capturedBufferIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'releaseSharedArrayBuffer:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedBufferIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::getSharedBufferObject(jsi::Runtime &rt, double bufferId) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId];

    return createPromise(rt, [this, &rt, capturedBufferIdNum = facebook::react::objc::retain(bufferIdNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec: Promise<SharedArrayBuffer> - This is tricky. 
            // The ObjC layer would typically resolve with a marker or the bufferId itself.
            // The actual SharedArrayBuffer JSI HostObject is usually created by the C++ TurboModule infra (UDPModuleSpec.mm in some setups)
            // For now, let's assume ObjC resolves with something simple like the bufferId or a success bool.
            // If it's supposed to return a host object directly, this part would be more complex.
            // Let's assume it resolves with the bufferId (as NSNumber) if successful and JSI will create the HostObject.
            // THIS IS A POTENTIAL MISMATCH WITH THE `Promise<SharedArrayBuffer>` TS SPEC.
            // A more direct JSI TurboModule might create and return the HostObject here.
            if ([result isKindOfClass:[NSNumber class]]) {
                 double returnedBufferId = [(NSNumber*)result doubleValue];
                 // The promise in JS should resolve with a SharedArrayBuffer, not just the ID.
                 // This C++ layer might not be the place to create the HostObject directly if it's a complex spec.
                 // For now, we pass the ID back, assuming the JS/TurboModule layer handles HostObject creation.
                 // THIS IS A POTENTIAL MISMATCH WITH THE `Promise<SharedArrayBuffer>` TS SPEC.
                 // A more direct JSI TurboModule might create and return the HostObject here.
                 jsi::Object hostObjectPlaceholder(runtime); // Placeholder, ideally should be the actual HostObject for SharedArrayBuffer
                 hostObjectPlaceholder.setProperty(runtime, "bufferId", returnedBufferId); // Expose bufferId for JS to use
                 hostObjectPlaceholder.setProperty(runtime, "__isSharedArrayBufferHostObject__", true); // Mark it

                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, hoCap = std::move(hostObjectPlaceholder)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(hoCap));
                });

    } else {
                std::string errMsg = "getSharedBufferObject ObjC resolved with unexpected type. Expected NSNumber (bufferId).";
                 this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
            facebook::react::objc::release(capturedBufferIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedBufferIdNum);
        };

        // The ObjC method might be named getSharedBufferObject:resolve:reject: 
        // or it might be getDirectBuffer:resolve:reject:
        // UDPDirectModule.h has: getSharedBufferObject:(NSNumber *)bufferId resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
        if ([objcModule_ respondsToSelector:@selector(getSharedBufferObject:resolve:reject:)]) {
            [objcModule_ getSharedBufferObject:capturedBufferIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'getSharedBufferObject:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedBufferIdNum);
        }
    });
}

// Network Information
jsi::Array UDPDirectModuleCxxImpl::getLocalIPAddresses(jsi::Runtime &rt) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    // This is a synchronous method in the TS spec (returns string[])
    // which means the ObjC part should also be synchronous.
    NSArray *ipAddresses = [objcModule_ getLocalIPAddresses];
    if (ipAddresses) {
        return convertNSArrayToJSIArray(rt, ipAddresses);
    }
    return jsi::Array(rt, 0); // Return empty array if ObjC returns nil
}

jsi::Value UDPDirectModuleCxxImpl::address(jsi::Runtime &rt, jsi::String socketId) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec: Promise<{ address: string; port: number; family: string; bound?: boolean }>
            if ([result isKindOfClass:[NSDictionary class]]) {
                jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, resultObjCapture = std::move(resultObj)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(resultObjCapture));
                });
            } else {
                std::string errMsg = "address ObjC resolved with unexpected type. Expected NSDictionary.";
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(address:resolve:reject:)]) {
            [objcModule_ address:capturedSocketIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'address:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

// Socket Options
jsi::Value UDPDirectModuleCxxImpl::setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool flag) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    // BOOL flagVal = flag; // Direct use of bool for BOOL is fine

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), flag](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(setBroadcast:enable:resolve:reject:)]) {
            [objcModule_ setBroadcast:capturedSocketIdNum enable:flag resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setBroadcast:enable:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    // double ttlVal = ttl; // Direct use

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), ttl](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        // UDPDirectModule.h has setTTL:(NSNumber *)socketId ttl:(double)ttl ...
        if ([objcModule_ respondsToSelector:@selector(setTTL:ttl:resolve:reject:)]) {
            [objcModule_ setTTL:capturedSocketIdNum ttl:ttl resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setTTL:ttl:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), ttl](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        
        if ([objcModule_ respondsToSelector:@selector(setMulticastTTL:ttl:resolve:reject:)]) {
            [objcModule_ setMulticastTTL:capturedSocketIdNum ttl:ttl resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setMulticastTTL:ttl:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), flag](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(setMulticastLoopback:flag:resolve:reject:)]) {
            [objcModule_ setMulticastLoopback:capturedSocketIdNum flag:flag resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setMulticastLoopback:flag:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastInterface(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastInterfaceAddress) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *interfaceAddressStr = stringToNSString(rt, multicastInterfaceAddress.utf8(rt));

    return createPromise(rt, [this, &rt, 
                              capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), 
                              capturedInterfaceAddressStr = facebook::react::objc::retain(interfaceAddressStr)]
                              (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined()); // Promise<void>
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedInterfaceAddressStr);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedInterfaceAddressStr);
        };

        if ([objcModule_ respondsToSelector:@selector(setMulticastInterface:interfaceAddress:resolve:reject:)]) {
            [objcModule_ setMulticastInterface:capturedSocketIdNum interfaceAddress:capturedInterfaceAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setMulticastInterface:interfaceAddress:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedInterfaceAddressStr);
        }
    });
}

// Multicast Operations
jsi::Value UDPDirectModuleCxxImpl::addMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *multicastAddressStr = stringToNSString(rt, multicastAddress.utf8(rt));
    NSString *interfaceAddressStr = nil;
    if (interfaceAddress.utf8(rt).length() > 0) { 
        interfaceAddressStr = stringToNSString(rt, interfaceAddress.utf8(rt));
    }

    return createPromise(rt, [this, &rt, 
                            capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), 
                              capturedMulticastAddressStr = facebook::react::objc::retain(multicastAddressStr),
                              capturedInterfaceAddressStr = facebook::react::objc::retain(interfaceAddressStr)]
                              (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined());
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        };
        
        if ([objcModule_ respondsToSelector:@selector(addMembership:multicastAddress:interfaceAddress:resolve:reject:)]) {
            [objcModule_ addMembership:capturedSocketIdNum multicastAddress:capturedMulticastAddressStr interfaceAddress:capturedInterfaceAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'addMembership:multicastAddress:interfaceAddress:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::dropMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *multicastAddressStr = stringToNSString(rt, multicastAddress.utf8(rt));
    NSString *interfaceAddressStr = nil;
    if (interfaceAddress.utf8(rt).length() > 0) {
        interfaceAddressStr = stringToNSString(rt, interfaceAddress.utf8(rt));
    }

    return createPromise(rt, [this, &rt, 
                            capturedSocketIdNum = facebook::react::objc::retain(socketIdNum), 
                              capturedMulticastAddressStr = facebook::react::objc::retain(multicastAddressStr),
                              capturedInterfaceAddressStr = facebook::react::objc::retain(interfaceAddressStr)]
                              (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined());
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        };
        
        if ([objcModule_ respondsToSelector:@selector(dropMembership:multicastAddress:interfaceAddress:resolve:reject:)]) {
            [objcModule_ dropMembership:capturedSocketIdNum multicastAddress:capturedMulticastAddressStr interfaceAddress:capturedInterfaceAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'dropMembership:multicastAddress:interfaceAddress:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
            facebook::react::objc::release(capturedMulticastAddressStr);
            if (capturedInterfaceAddressStr) facebook::react::objc::release(capturedInterfaceAddressStr);
        }
    });
}

// Event Handling
jsi::Value UDPDirectModuleCxxImpl::setDataEventHandler(jsi::Runtime &rt, jsi::String socketId) {
    if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, capturedSocketIdNum = facebook::react::objc::retain(socketIdNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise] () mutable {
                jsPromiseCapture->resolve->call(runtime, jsi::Value::undefined());
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        };

        if ([objcModule_ respondsToSelector:@selector(setDataEventHandler:resolve:reject:)]) {
            [objcModule_ setDataEventHandler:capturedSocketIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setDataEventHandler:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedSocketIdNum);
        }
    });
}

// Optional: For releasing ports if needed
jsi::Value UDPDirectModuleCxxImpl::forciblyReleasePort(jsi::Runtime &rt, double port) {
     if (!objcModule_) {
        throw jsi::JSError(rt, "UDPDirectModule Objective-C instance not available");
    }
    NSNumber *portNum = [NSNumber numberWithDouble:port];

    return createPromise(rt, [this, &rt, capturedPortNum = facebook::react::objc::retain(portNum)](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            if ([result isKindOfClass:[NSDictionary class]]) {
                jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, resultObjCapture = std::move(resultObj)] () mutable {
                    jsPromiseCapture->resolve->call(runtime, std::move(resultObjCapture));
                });
            } else {
                std::string errMsg = "forciblyReleasePort ObjC resolved with unexpected type. Expected NSDictionary.";
                this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                    jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
            facebook::react::objc::release(capturedPortNum);
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedPortNum);
        };

        if ([objcModule_ respondsToSelector:@selector(forciblyReleasePort:resolve:reject:)]) {
            [objcModule_ forciblyReleasePort:capturedPortNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'forciblyReleasePort:resolve:reject:' not found.";
            this->jsInvoker_->invokeAsync([&runtime, jsPromiseCapture = jsPromise, errMsgCapture = errMsg] () mutable {
                jsPromiseCapture->reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
            facebook::react::objc::release(capturedPortNum);
        }
    });
}

// Event Emitter support
void UDPDirectModuleCxxImpl::addListener(jsi::Runtime &rt, jsi::String eventName) {
    if (!objcModule_) {
        NSLog(@"addListener called but objcModule_ is nil");
        return;
    }
    std::string eventNameStdStr = eventName.utf8(rt);
    [objcModule_ addListener:stringToNSString(rt, eventNameStdStr)];
}

void UDPDirectModuleCxxImpl::removeListeners(jsi::Runtime &rt, double count) {
     if (!objcModule_) {
        NSLog(@"removeListeners called but objcModule_ is nil");
        return;
    }
    [objcModule_ removeListeners:[NSNumber numberWithDouble:count]];
}

// Constants
jsi::Object UDPDirectModuleCxxImpl::getConstants(jsi::Runtime &rt) {
    if (!objcModule_) {
        NSLog(@"getConstants called but objcModule_ is nil, returning empty object");
        return jsi::Object(rt);
    }
    NSDictionary *constantsDict = [objcModule_ getConstants];
    if (constantsDict) {
        return convertNSDictionaryToJSIObject(rt, constantsDict);
    }
    NSLog(@"getConstants from ObjC returned nil, returning empty JSI object");
    return jsi::Object(rt);
}


} // namespace react
} // namespace facebook
 
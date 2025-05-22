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

UDPDirectModuleCxxImpl::UDPDirectModuleCxxImpl(std::shared_ptr<facebook::react::CallInvoker> jsInvoker, RCTBridge *bridge)
  : NativeUdpModuleCxxSpecJSI(std::move(jsInvoker)) {
    objcModule_ = [UDPDirectModule sharedInstance];
    if (objcModule_ && bridge) {
        NSLog(@"[UDPDirectModuleCxxImpl] Setting bridge for UDPDirectModule sharedInstance via CxxImpl constructor.");
        [UDPDirectModule setBridgeForSharedInstance:bridge];
    } else if (!objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl] CRITICAL: Failed to get UDPDirectModule sharedInstance!");
    } else if (!bridge) {
        NSLog(@"[UDPDirectModuleCxxImpl] CRITICAL: Bridge is nil during CxxImpl construction!");
    }
}

UDPDirectModuleCxxImpl::UDPDirectModuleCxxImpl(UDPDirectModule* objcModule)
  : NativeUdpModuleCxxSpecJSI(nullptr) { // If CallInvoker is needed, it must be passed or obtained
    objcModule_ = objcModule;
    if (objcModule_ && objcModule_.bridge) {
        NSLog(@"[UDPDirectModuleCxxImpl] Setting bridge via secondary constructor using objcModule.bridge.");
        [UDPDirectModule setBridgeForSharedInstance:objcModule_.bridge];
    } else if (objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl] Warning: objcModule provided to secondary constructor has no bridge.");
    } else {
        NSLog(@"[UDPDirectModuleCxxImpl] Warning: objcModule is nil in secondary constructor.");
    }
}

namespace { // Anonymous namespace for helpers
  // Forward declarations (if needed, but definitions before use is better)
  // jsi::Array convertNSArrayToJSIArray(jsi::Runtime& rt, NSArray* array); 
  // NSDictionary* convertJSIObjectToNSDictionary(jsi::Runtime& rt, const jsi::Object& object);
  // jsi::Object convertNSDictionaryToJSIObject(jsi::Runtime& rt, NSDictionary* dict);

  struct JSPromise {
      std::shared_ptr<jsi::Function> resolve;
      std::shared_ptr<jsi::Function> reject;
  };

  // Templated createPromise to potentially avoid std::function copy issues
  template <typename F_createPromise>
  jsi::Value createPromise(jsi::Runtime &rt, F_createPromise&& executorBodyCallable) { // F_createPromise is a callable
      jsi::Function promiseConstructor = rt.global().getPropertyAsFunction(rt, "Promise");
      return promiseConstructor.callAsConstructor(rt, jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "executor"), 2,
          [body = std::forward<F_createPromise>(executorBodyCallable)](jsi::Runtime &runtime, const jsi::Value &thisVal, const jsi::Value *args, size_t count) mutable {
              auto resolve = std::make_shared<jsi::Function>(args[0].asObject(runtime).asFunction(runtime));
              auto reject = std::make_shared<jsi::Function>(args[1].asObject(runtime).asFunction(runtime));
              auto jsPromise = std::make_shared<JSPromise>(JSPromise{resolve, reject});
              body(runtime, jsPromise); // Invoke the captured callable
              return jsi::Value::undefined();
          }
      ));
  }
  
  // Moved rejectPromiseWithNoModule here, within anonymous namespace and before first use by CXXImpl methods
  void rejectPromiseWithNoModule(jsi::Runtime &rt, std::shared_ptr<JSPromise> jsPromise, const char* methodName) {
    std::string errorMsg = "[UDPDirectModuleCxxImpl::" + std::string(methodName) + "] Objective-C instance (objcModule_) is nil.";
    if (jsPromise && jsPromise->reject) {
        jsPromise->reject->call(rt, jsi::String::createFromUtf8(rt, errorMsg));
    } else {
        throw jsi::JSError(rt, errorMsg);
    }
  }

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
  
  long long getSocketIdFromJSI(jsi::Runtime &rt, const jsi::Value &socketIdArg) {
      if (socketIdArg.isString()) {
          return getSocketIdFromJSI(rt, socketIdArg.asString(rt));
      } else if (socketIdArg.isNumber()) { 
          double socketIdDouble = socketIdArg.asNumber();
          if (socketIdDouble < 0 || socketIdDouble > static_cast<double>(LLONG_MAX) || floor(socketIdDouble) != socketIdDouble) {
               throw jsi::JSError(rt, "SocketId number out of range or not an integer");
          }
          return static_cast<long long>(socketIdDouble);
      }
      throw jsi::JSError(rt, "socketId must be a string or number");
  }

  NSNumber* longLongToNSNumber(long long val) {
      return [NSNumber numberWithLongLong:val];
  }

  NSString* stringToNSString(jsi::Runtime &rt, const std::string& stdStr) {
      return [NSString stringWithUTF8String:stdStr.c_str()];
  }

  // Moved nsstringToString here, within anonymous namespace and before first use by conversion helpers
  std::string nsstringToString(NSString* nsStr) {
      if (!nsStr) return "";
      return [nsStr UTF8String];
  }

  std::string formatRejectMessage(NSString *code, NSString *message, NSError *error) {
      std::string errMsg = "Unknown error";
      if (message) {
          errMsg = nsstringToString(message); // Use helper
          if (code) {
              errMsg = nsstringToString(code) + ": " + errMsg;
          }
      } else if (error) {
          errMsg = nsstringToString([error localizedDescription]);
           NSString *domain = [error domain];
           long errorCode = [error code];
           errMsg += std::string(" (domain: ") + (domain ? nsstringToString(domain) : "nil") + std::string(", code: ") + std::to_string(errorCode) + std::string(")");
          if (code) { 
               errMsg = nsstringToString(code) + " (NativeError): " + errMsg;
          } else {
              errMsg = "NativeError: " + errMsg;
          }
      } else if (code) {
          errMsg = nsstringToString(code);
      }
      return errMsg;
  }

  NSDictionary* convertJSIObjectToNSDictionary(jsi::Runtime& rt, const jsi::Object& object) {
    NSMutableDictionary* result = [NSMutableDictionary new];
    jsi::Array propertyNames = object.getPropertyNames(rt);
    size_t size = propertyNames.size(rt);
    for (size_t i = 0; i < size; i++) {
      jsi::String name = propertyNames.getValueAtIndex(rt, i).asString(rt);
      std::string nameStr = name.utf8(rt);
      NSString* nsKey = stringToNSString(rt, nameStr);
      jsi::Value value = object.getProperty(rt, name);

      if (value.isString()) {
        [result setObject:stringToNSString(rt, value.asString(rt).utf8(rt)) forKey:nsKey];
      } else if (value.isNumber()) {
        [result setObject:@(value.asNumber()) forKey:nsKey];
      } else if (value.isBool()) {
        [result setObject:@(value.asBool()) forKey:nsKey];
      } else if (value.isObject()) {
        [result setObject:convertJSIObjectToNSDictionary(rt, value.asObject(rt)) forKey:nsKey];
      } else if (value.isNull() || value.isUndefined()) {
        [result setObject:[NSNull null] forKey:nsKey];
      }
    }
    return result;
  }

  jsi::Object convertNSDictionaryToJSIObject(jsi::Runtime& rt, NSDictionary* dict) {
    jsi::Object result(rt);
    if (!dict) return result;
    for (NSString* key in dict) {
      id value = dict[key];
      std::string keyStr = nsstringToString(key); // Uses nsstringToString

      if ([value isKindOfClass:[NSString class]]) {
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), jsi::String::createFromUtf8(rt, nsstringToString((NSString*)value)));
      } else if ([value isKindOfClass:[NSNumber class]]) {
        NSNumber* number = (NSNumber*)value;
        if (strcmp([number objCType], @encode(BOOL)) == 0 || number == (id)kCFBooleanTrue || number == (id)kCFBooleanFalse) {
          result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), jsi::Value([number boolValue]));
        } else {
          result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), jsi::Value([number doubleValue]));
        }
      } else if ([value isKindOfClass:[NSArray class]]) {
         NSLog(@"[UDPDirectModuleCxxImpl] Warning: NSArray conversion to JSIArray not fully implemented in convertNSDictionaryToJSIObject yet.");
         // For now, create an empty array or skip, to avoid crashing due to unimplemented convertNSArrayToJSIArray if it were called here.
         // result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), convertNSArrayToJSIArray(rt, (NSArray*)value)); 
      } else if ([value isKindOfClass:[NSDictionary class]]) {
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), convertNSDictionaryToJSIObject(rt, (NSDictionary*)value));
      } else if ([value isKindOfClass:[NSNull class]]) {
        result.setProperty(rt, jsi::String::createFromUtf8(rt, keyStr), jsi::Value::null());
      }
    }
    return result;
  }
  
  jsi::Array convertNSArrayToJSIArray(jsi::Runtime& rt, NSArray* array) {
    if (!array) return jsi::Array(rt, 0);
    jsi::Array result(rt, [array count]);
    for (size_t i = 0; i < [array count]; ++i) {
        id value = array[i];
        if ([value isKindOfClass:[NSString class]]) {
            result.setValueAtIndex(rt, i, jsi::String::createFromUtf8(rt, nsstringToString((NSString*)value))); // Uses nsstringToString
        } else if ([value isKindOfClass:[NSNumber class]]) {
            NSNumber* number = (NSNumber*)value;
             if (strcmp([number objCType], @encode(BOOL)) == 0 || number == (id)kCFBooleanTrue || number == (id)kCFBooleanFalse) {
                result.setValueAtIndex(rt, i, jsi::Value([number boolValue]));
            } else {
                result.setValueAtIndex(rt, i, jsi::Value([number doubleValue]));
            }
        } else if ([value isKindOfClass:[NSDictionary class]]) {
            result.setValueAtIndex(rt, i, convertNSDictionaryToJSIObject(rt, (NSDictionary*)value));
        } else if ([value isKindOfClass:[NSArray class]]) {
            result.setValueAtIndex(rt, i, convertNSArrayToJSIArray(rt, (NSArray*)value));
        } else if ([value isKindOfClass:[NSNull class]]) {
            result.setValueAtIndex(rt, i, jsi::Value::null());
        } else {
            result.setValueAtIndex(rt, i, jsi::Value::undefined());
        }
    }
    return result;
  }

} // end anonymous namespace

// Implementations for UDPDirectModuleCxxImpl methods

jsi::Value UDPDirectModuleCxxImpl::createSocket(jsi::Runtime &rt, jsi::Object options) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "createSocket");
        });
    }
    NSDictionary *optionsDict = convertJSIObjectToNSDictionary(rt, options);

    return createPromise(rt, [this, &rt, optionsDict](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            std::string socketIdStr;
            if ([result isKindOfClass:[NSString class]]) {
                socketIdStr = nsstringToString((NSString*)result);
            } else if ([result isKindOfClass:[NSNumber class]]) {
                socketIdStr = nsstringToString([(NSNumber*)result stringValue]);
            } else {
                std::string errMsg = "createSocket ObjC resolved with unexpected type for socketId. Expected NSString or NSNumber.";
                this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
                return;
            }
            
            // Wrap the jsi::Object in a shared_ptr for capture
            auto resultObj_ptr = std::make_shared<jsi::Object>(runtime);
            resultObj_ptr->setProperty(runtime, "socketId", jsi::String::createFromUtf8(runtime, socketIdStr));

            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedResultObj = resultObj_ptr] () mutable {
                if(capturedResolve && capturedResultObj) capturedResolve->call(runtime, std::move(*capturedResultObj));
            });
        };

        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };
        
        if ([objcModule_ respondsToSelector:@selector(createSocket:resolve:reject:)]) {
            [objcModule_ createSocket:optionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'createSocket:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                 if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::bind(jsi::Runtime &rt, jsi::String socketId, double port, jsi::String address) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "bind");
        });
    }

    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));

    return createPromise(rt, [this, &rt, socketIdNum, portNum, addressStr](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            if ([result isKindOfClass:[NSDictionary class]]) {
                jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                auto sharedResultObj = std::make_shared<jsi::Object>(std::move(resultObj)); // Wrap in shared_ptr

                this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedResult = sharedResultObj] () mutable {
                    if (capturedResolve && capturedResult) { // Check shared_ptrs
                        capturedResolve->call(runtime, std::move(*capturedResult)); // Call with moved object from shared_ptr
                    }
                });
            } else {
                 std::string errMsg = "bind ObjC resolved with unexpected type. Expected NSDictionary.";
                 // For reject, ensure rejectFn (shared_ptr<jsi::Function>) is copied, and errMsg (string) is copied.
                 this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if (capturedReject) {
                        capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                    }
                });
            }
        };

        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            // Ensure rejectFn (shared_ptr<jsi::Function>) is copied, and errMsg (string) is copied.
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if (capturedReject) {
                    capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                }
            });
        };

        if ([objcModule_ respondsToSelector:@selector(bind:port:address:resolve:reject:)]) {
            [objcModule_ bind:socketIdNum port:portNum address:addressStr resolve:resolveBlock reject:rejectBlock];
        } else {
             std::string errMsg = "Objective-C method 'bind:port:address:resolve:reject:' not found on objcModule_.";
             // Ensure rejectFn (shared_ptr<jsi::Function>) is copied, and errMsg (string) is copied.
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if (capturedReject) {
                    capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                }
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::close(jsi::Runtime &rt, jsi::String socketId) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "close");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, socketIdNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(close:resolve:reject:)]) {
            [objcModule_ close:socketIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'close:resolve:reject:' not found on objcModule_.";
             this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::closeAllSockets(jsi::Runtime &rt) {
    if (!objcModule_) { 
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "closeAllSockets");
        });
    }
  
    return createPromise(rt, [this, &rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        // Capture resolve/reject JSI functions directly from jsPromise
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            // TS Spec: Promise<{ closed: number }>
            jsi::Object resultObj(runtime); // Use the 'runtime' captured by the outer C++ lambda
            if ([result isKindOfClass:[NSDictionary class]]) {
                 resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
            } else if ([result isKindOfClass:[NSNumber class]]) { // ObjC might just return the count
                resultObj.setProperty(runtime, "closed", [(NSNumber*)result doubleValue]);
            } else {
                std::string errMsg = "closeAllSockets ObjC resolved with unexpected type. Expected NSDictionary or NSNumber.";
                this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
                return;
            }
            
            auto sharedResultObj = std::make_shared<jsi::Object>(std::move(resultObj));
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedResult = sharedResultObj] () mutable {
                if(capturedResolve && capturedResult) capturedResolve->call(runtime, std::move(*capturedResult));
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(closeAllSockets:reject:)]) {
            [objcModule_ closeAllSockets:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'closeAllSockets:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::send(jsi::Runtime &rt, jsi::String socketId, jsi::String base64Data, double port, jsi::String address, std::optional<jsi::Object> options) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "send");
        });
    }

    NSString *socketIdStr = stringToNSString(rt, socketId.utf8(rt));
    NSString *base64DataStr = stringToNSString(rt, base64Data.utf8(rt));
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));
    NSDictionary *optionsDict = nullptr;
    if (options.has_value()) {
        optionsDict = convertJSIObjectToNSDictionary(rt, options.value());
    }

    return createPromise(rt, [this, &rt, socketIdStr, base64DataStr, portNum, addressStr, optionsDict] (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(send:base64Data:port:address:options:resolve:reject:)]) {
            [objcModule_ send:socketIdStr base64Data:base64DataStr port:portNum address:addressStr options:optionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'send:base64Data:port:address:options:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::sendFromArrayBuffer(jsi::Runtime &rt, jsi::String socketId, double bufferId, double offset, double length, double port, jsi::String address, std::optional<jsi::Object> options) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "sendFromArrayBuffer");
        });
    }
    NSString *socketIdStr = stringToNSString(rt, socketId.utf8(rt));
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId];
    NSNumber *offsetNum = [NSNumber numberWithDouble:offset];
    NSNumber *lengthNum = [NSNumber numberWithDouble:length];
    NSNumber *portNum = [NSNumber numberWithDouble:port];
    NSString *addressStr = stringToNSString(rt, address.utf8(rt));
    NSDictionary *optionsDict = nullptr;
    if (options.has_value()) {
        optionsDict = convertJSIObjectToNSDictionary(rt, options.value());
    }

    return createPromise(rt, [this, &rt, socketIdStr, bufferIdNum, offsetNum, lengthNum, portNum, addressStr, optionsDict] (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(sendFromArrayBuffer:bufferId:offset:length:port:address:options:resolve:reject:)]) {
            [objcModule_ sendFromArrayBuffer:socketIdStr bufferId:bufferIdNum offset:offsetNum length:lengthNum port:portNum address:addressStr options:optionsDict resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'sendFromArrayBuffer:bufferId:offset:length:port:address:options:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::createSharedArrayBuffer(jsi::Runtime &rt, double size) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "createSharedArrayBuffer");
        });
    }
    NSNumber *sizeNum = [NSNumber numberWithDouble:size];

    return createPromise(rt, [this, &rt, sizeNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            if ([result isKindOfClass:[NSNumber class]]) {
                double bufferId = [(NSNumber*)result doubleValue];
                this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, bufferIdCapture = bufferId] () mutable {
                    if(capturedResolve) capturedResolve->call(runtime, jsi::Value(bufferIdCapture));
                });
            } else {
                std::string errMsg = "createSharedArrayBuffer ObjC resolved with unexpected type. Expected NSNumber for bufferId.";
                 this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(createSharedArrayBuffer:resolve:reject:)]) {
            [objcModule_ createSharedArrayBuffer:sizeNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'createSharedArrayBuffer:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::releaseSharedArrayBuffer(jsi::Runtime &rt, double bufferId) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "releaseSharedArrayBuffer");
        });
    }
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId];

    return createPromise(rt, [this, &rt, bufferIdNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(releaseSharedArrayBuffer:resolve:reject:)]) {
            [objcModule_ releaseSharedArrayBuffer:bufferIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'releaseSharedArrayBuffer:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::getSharedBufferObject(jsi::Runtime &rt, double bufferId) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "getSharedBufferObject");
        });
    }
    NSNumber *bufferIdNum = [NSNumber numberWithDouble:bufferId];

    return createPromise(rt, [this, &rt, bufferIdNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            if ([result isKindOfClass:[NSNumber class]]) {
                 double returnedBufferId = [(NSNumber*)result doubleValue];
                 jsi::Object hostObjectPlaceholder(runtime);
                 hostObjectPlaceholder.setProperty(runtime, "bufferId", returnedBufferId);
                 hostObjectPlaceholder.setProperty(runtime, "__isPlaceholderForSharedArrayBuffer__", true);

                 auto sharedPlaceholder = std::make_shared<jsi::Object>(std::move(hostObjectPlaceholder));
                 this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedPlaceholder = sharedPlaceholder] () mutable {
                    if(capturedResolve && capturedPlaceholder) capturedResolve->call(runtime, std::move(*capturedPlaceholder));
                });
            } else if ([result isKindOfClass:NSClassFromString(@"SharedBufferHostObject")]) {
                 std::string errMsg = "getSharedBufferObject received a HostObject directly from ObjC, which is unexpected for this CXX impl. Further work needed.";
                 this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            } else {
                std::string errMsg = "getSharedBufferObject ObjC resolved with unexpected type. Expected NSNumber (bufferId).";
                 this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        // Corrected selector to match UDPDirectModule.h
        if ([objcModule_ respondsToSelector:@selector(getSharedBufferObject:resolve:reject:)]) {
            [objcModule_ getSharedBufferObject:bufferIdNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'getSharedBufferObject:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

// Network Information
jsi::Array UDPDirectModuleCxxImpl::getLocalIPAddresses(jsi::Runtime &rt) {
    if (!objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl::getLocalIPAddresses] UDPDirectModule Objective-C instance not available. Returning empty array.");
        return jsi::Array(rt, 0);
    }
    NSArray *ipAddresses = [objcModule_ getLocalIPAddresses];
    if (ipAddresses) {
        return convertNSArrayToJSIArray(rt, ipAddresses);
    }
    return jsi::Array(rt, 0);
}

jsi::Value UDPDirectModuleCxxImpl::address(jsi::Runtime &rt, jsi::String socketId) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "address (sync wrapper)");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    NSDictionary* addressInfoDict = nil;
    if ([objcModule_ respondsToSelector:@selector(address:)]) {
        addressInfoDict = [objcModule_ address:socketIdNum];
    } else {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;
            std::string errMsg = "Objective-C method 'address:' not found on objcModule_.";
            rejectFn->call(runtime, jsi::String::createFromUtf8(runtime, errMsg));
        });
    }

    return createPromise(rt, [this, &rt, addressInfoDict](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        if (addressInfoDict) {
            jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, addressInfoDict);
            auto sharedResultObj = std::make_shared<jsi::Object>(std::move(resultObj));
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedResult = sharedResultObj] () mutable {
                if(capturedResolve && capturedResult) capturedResolve->call(runtime, std::move(*capturedResult));
            });
        } else {
            std::string errMsg = "Failed to get address info from Objective-C (socket not found or other error).";
             this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

// Socket Options
jsi::Value UDPDirectModuleCxxImpl::setBroadcast(jsi::Runtime &rt, jsi::String socketId, bool flag) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "setBroadcast");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, socketIdNum, flag](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        // Corrected selector: 'enable:' instead of 'flag:'
        // socketIdNum is already NSNumber*, no need for longLongToNSNumber again
        if ([objcModule_ respondsToSelector:@selector(setBroadcast:enable:resolve:reject:)]) {
            [objcModule_ setBroadcast:socketIdNum enable:flag resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setBroadcast:enable:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "setTTL");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, socketIdNum, ttl](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        // socketIdNum is already NSNumber*, ttl is double
        if ([objcModule_ respondsToSelector:@selector(setTTL:ttl:resolve:reject:)]) {
            // Note: ObjC interface for setTTL takes (double) for ttl, not NSNumber*.
            // The setTTL method in UDPDirectModule.h is:
            // - (void)setTTL:(NSNumber *)socketId ttl:(double)ttl resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject;
             [objcModule_ setTTL:socketIdNum ttl:ttl resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setTTL:ttl:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastTTL(jsi::Runtime &rt, jsi::String socketId, double ttl) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "setMulticastTTL");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSNumber *ttlNum = [NSNumber numberWithDouble:ttl]; // Convert double to NSNumber as ObjC expects NSNumber*

    return createPromise(rt, [this, &rt, socketIdNum, ttlNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };
        
        // socketIdNum is NSNumber*, ttlNum is NSNumber*
        if ([objcModule_ respondsToSelector:@selector(setMulticastTTL:ttl:resolve:reject:)]) {
            [objcModule_ setMulticastTTL:socketIdNum ttl:ttlNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setMulticastTTL:ttl:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastLoopback(jsi::Runtime &rt, jsi::String socketId, bool flag) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "setMulticastLoopback");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);

    return createPromise(rt, [this, &rt, socketIdNum, flag](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, resolve = resolveFn] () mutable {
                resolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, reject = rejectFn, errMsgCapture = errMsg] () mutable {
                reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };
        // socketIdNum is already NSNumber*
        if ([objcModule_ respondsToSelector:@selector(setMulticastLoopback:flag:resolve:reject:)]) {
            [objcModule_ setMulticastLoopback:socketIdNum flag:flag resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'setMulticastLoopback:flag:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, reject = rejectFn, errMsgCapture = errMsg] () mutable {
                reject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::setMulticastInterface(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastInterfaceAddress) {
    // This method is not implemented in Objective-C as per UDPDirectModule.h
    return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;
        std::string errMsg = "setMulticastInterface is not implemented in Objective-C for UDPDirectModule.";
        rejectFn->call(runtime, jsi::String::createFromUtf8(runtime, errMsg));
    });
}

// Multicast Operations
jsi::Value UDPDirectModuleCxxImpl::addMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "addMembership");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *multicastAddressStr = stringToNSString(rt, multicastAddress.utf8(rt));
    // NSString *interfaceAddressStr = nil; // interfaceAddress is not used by the ObjC method
    // The jsi::String interfaceAddress parameter is present in the C++ signature due to the spec,
    // but the ObjC `joinMulticastGroup` does not take it.
    // No need to convert or check interfaceAddress.utf8(rt) if it's not used.

    return createPromise(rt, [this, &rt, socketIdNum, multicastAddressStr] (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };
        
        // Corrected selector to joinMulticastGroup:address:resolve:reject:
        // and removed interfaceAddressStr from the call
        if ([objcModule_ respondsToSelector:@selector(joinMulticastGroup:address:resolve:reject:)]) {
            [objcModule_ joinMulticastGroup:socketIdNum address:multicastAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'joinMulticastGroup:address:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

jsi::Value UDPDirectModuleCxxImpl::dropMembership(jsi::Runtime &rt, jsi::String socketId, jsi::String multicastAddress, jsi::String interfaceAddress) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "dropMembership");
        });
    }
    long long socketIdLong = getSocketIdFromJSI(rt, socketId);
    NSNumber *socketIdNum = longLongToNSNumber(socketIdLong);
    NSString *multicastAddressStr = stringToNSString(rt, multicastAddress.utf8(rt));
    // NSString *interfaceAddressStr = nil; // interfaceAddress is not used by the ObjC method

    return createPromise(rt, [this, &rt, socketIdNum, multicastAddressStr] (jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn] () mutable {
                if(capturedResolve) capturedResolve->call(runtime, jsi::Value::undefined());
            });
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };
        
        // Corrected selector to leaveMulticastGroup:address:resolve:reject:
        // and removed interfaceAddressStr from the call
        if ([objcModule_ respondsToSelector:@selector(leaveMulticastGroup:address:resolve:reject:)]) {
            [objcModule_ leaveMulticastGroup:socketIdNum address:multicastAddressStr resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'leaveMulticastGroup:address:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

// Event Handling
jsi::Value UDPDirectModuleCxxImpl::setDataEventHandler(jsi::Runtime &rt, jsi::String socketId) {
    // Not implemented in Objective-C yet
    return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject; // Capture rejectFn
        std::string errMsg = "setDataEventHandler is not implemented in Objective-C for UDPDirectModule.";
        // No jsInvoker needed here as createPromise handles the async call
        rejectFn->call(runtime, jsi::String::createFromUtf8(runtime, errMsg));
    });
}

// Optional: For releasing ports if needed
jsi::Value UDPDirectModuleCxxImpl::forciblyReleasePort(jsi::Runtime &rt, double port) {
    if (!objcModule_) {
        return createPromise(rt, [&rt](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise){
            rejectPromiseWithNoModule(runtime, jsPromise, "forciblyReleasePort");
        });
    }
    NSNumber *portNum = [NSNumber numberWithDouble:port];

    return createPromise(rt, [this, &rt, portNum](jsi::Runtime &runtime, std::shared_ptr<JSPromise> jsPromise) {
        std::shared_ptr<jsi::Function> resolveFn = jsPromise->resolve;
        std::shared_ptr<jsi::Function> rejectFn = jsPromise->reject;

        RCTPromiseResolveBlock resolveBlock = ^(id result) {
            if ([result isKindOfClass:[NSDictionary class]]) {
                jsi::Object resultObj = convertNSDictionaryToJSIObject(runtime, (NSDictionary*)result);
                auto sharedResultObj = std::make_shared<jsi::Object>(std::move(resultObj));
                this->jsInvoker_->invokeAsync([&runtime, capturedResolve = resolveFn, capturedResult = sharedResultObj] () mutable {
                    if(capturedResolve && capturedResult) capturedResolve->call(runtime, std::move(*capturedResult));
                });
            } else {
                std::string errMsg = "forciblyReleasePort ObjC resolved with unexpected type. Expected NSDictionary.";
                this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                    if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
                });
            }
        };
        RCTPromiseRejectBlock rejectBlock = ^(NSString *code, NSString *message, NSError *error) {
            std::string errMsg = formatRejectMessage(code, message, error);
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        };

        if ([objcModule_ respondsToSelector:@selector(forciblyReleasePort:resolve:reject:)]) {
            [objcModule_ forciblyReleasePort:portNum resolve:resolveBlock reject:rejectBlock];
        } else {
            std::string errMsg = "Objective-C method 'forciblyReleasePort:resolve:reject:' not found on objcModule_.";
            this->jsInvoker_->invokeAsync([&runtime, capturedReject = rejectFn, errMsgCapture = errMsg] () mutable {
                if(capturedReject) capturedReject->call(runtime, jsi::String::createFromUtf8(runtime, errMsgCapture));
            });
        }
    });
}

// Event Emitter support
void UDPDirectModuleCxxImpl::addListener(jsi::Runtime &rt, jsi::String eventName) {
    if (!objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl::addListener] objcModule_ is nil. EventName: %@", stringToNSString(rt, eventName.utf8(rt)));
        return;
    }
    std::string eventNameStdStr = eventName.utf8(rt);
    [objcModule_ addListener:stringToNSString(rt, eventNameStdStr)];
}

void UDPDirectModuleCxxImpl::removeListeners(jsi::Runtime &rt, double count) {
     if (!objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl::removeListeners] objcModule_ is nil. Count: %f", count);
        return;
    }
    [objcModule_ removeListeners:count];
}

// Constants
jsi::Object UDPDirectModuleCxxImpl::getConstants(jsi::Runtime &rt) {
    if (!objcModule_) {
        NSLog(@"[UDPDirectModuleCxxImpl::getConstants] objcModule_ is nil, returning empty object");
        return jsi::Object(rt);
    }
    NSDictionary *constantsDict = [objcModule_ constantsToExport];
    if (constantsDict) {
        return convertNSDictionaryToJSIObject(rt, constantsDict);
    }
    NSLog(@"[UDPDirectModuleCxxImpl::getConstants] from ObjC returned nil, returning empty JSI object");
    return jsi::Object(rt);
}

} // namespace react
} // namespace facebook
 
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#endif

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Include our compatibility headers first
#include "UDPDirectModuleCompat.h"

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
 * SharedBufferHostObject.mm - Implementation of the SharedBuffer JSI host object
 * This file implements a JavaScript Interface (JSI) host object that provides
 * direct access to native memory buffers for high-performance data transfer.
 */

// Redundant: UDPModuleCompat.h is included by SharedBufferHostObject.h
// #include "../UDPModule/UDPModuleCompat.h"

#import "SharedBufferHostObject.h"
#import "UDPDirectModule.h"
#import <React/RCTLog.h>

// For jsi::Function::createFromHostFunction and other JSI utilities
#include <jsi/jsi.h>
#include <vector>
#include <string>

using namespace facebook;
using namespace facebook::jsi;

#pragma mark - Helper Functions

/**
 * Convert NSData to a JSI ArrayBuffer
 * 
 * This creates a copy of the data into a new ArrayBuffer in the JavaScript runtime.
 * 
 * @param rt JSI Runtime
 * @param data NSData to convert
 * @return JSI Value containing the ArrayBuffer
 */
static Value convertNSDataToArrayBuffer(Runtime& rt, NSData* _Nullable data) {
    if (!data) {
        return Value::null();
    }
    
    // Create an ArrayBuffer in JS runtime
    Function arrayBufferConstructor = rt.global().getPropertyAsFunction(rt, "ArrayBuffer");
    Object bufferInstance = arrayBufferConstructor.callAsConstructor(
    rt,
    Value(static_cast<double>(data.length))  // keep full precision
).getObject(rt);
    ArrayBuffer arrayBuffer = bufferInstance.getArrayBuffer(rt);
    
    // Copy data into the ArrayBuffer
    memcpy(arrayBuffer.data(rt), data.bytes, data.length);
    
    return bufferInstance; // Return the JS ArrayBuffer object instance
}

/**
 * Convert a JSI buffer object (ArrayBuffer or TypedArray) to NSData
 * 
 * This does not copy the data, but creates an NSData view over the existing buffer.
 * 
 * @param rt JSI Runtime
 * @param jsiBufferObject JSI Object to convert
 * @return NSData or nil if conversion fails
 */
static NSData* _Nullable convertJSIBufferToNSData(Runtime& rt, const Object& jsiBufferObject) {
    // Check if it's an ArrayBuffer directly
    if (jsiBufferObject.isArrayBuffer(rt)) {
        ArrayBuffer arrayBuffer = jsiBufferObject.getArrayBuffer(rt);
        return [NSData dataWithBytesNoCopy:arrayBuffer.data(rt) 
                                    length:arrayBuffer.size(rt) 
                              freeWhenDone:NO]; // No copy if JS manages lifetime
    }

    // Check for TypedArray (e.g., Uint8Array) by looking for a 'buffer' property
    if (jsiBufferObject.hasProperty(rt, "buffer")) {
        Value underlyingBufferValue = jsiBufferObject.getProperty(rt, "buffer");
        if (underlyingBufferValue.isObject() && underlyingBufferValue.asObject(rt).isArrayBuffer(rt)) {
            ArrayBuffer arrayBuffer = underlyingBufferValue.asObject(rt).getArrayBuffer(rt);
            
            // Get byteOffset and byteLength for the view
            size_t byteOffset = 0;
            if (jsiBufferObject.hasProperty(rt, "byteOffset")) {
                Value offsetVal = jsiBufferObject.getProperty(rt, "byteOffset");
                if (offsetVal.isNumber()) {
                    byteOffset = static_cast<size_t>(offsetVal.asNumber());
            }
            }
            
            size_t byteLength = arrayBuffer.size(rt) - byteOffset; // Default to rest of buffer
            if (jsiBufferObject.hasProperty(rt, "byteLength")) {
                Value lengthVal = jsiBufferObject.getProperty(rt, "byteLength");
                if (lengthVal.isNumber()) {
                    byteLength = static_cast<size_t>(lengthVal.asNumber());
                }
            }

            if (byteOffset + byteLength > arrayBuffer.size(rt)) {
                 RCTLogError(@"SharedBufferHostObject: TypedArray view extends beyond underlying ArrayBuffer.");
                 return nil; // Invalid bounds
            }
            
            // Create NSData pointing to the TypedArray's view (no copy)
            return [NSData dataWithBytesNoCopy:static_cast<uint8_t*>(arrayBuffer.data(rt)) + byteOffset 
                                        length:byteLength 
                                  freeWhenDone:NO];
        }
    }
    
    RCTLogError(@"SharedBufferHostObject: convertJSIBufferToNSData expects an ArrayBuffer or a TypedArray view.");
    return nil;
}

#pragma mark - SharedBufferHostObject Implementation

SharedBufferHostObject::SharedBufferHostObject(Runtime& runtime, UDPDirectModuleObjC* _Nullable module, int bufferID)
    : module_(module), bufferID_(bufferID), isReleased_(false) {
    
    // Get initial size
    if (module_) {
        size_ = [[module_ getBufferSizeWithId:@(bufferID_)] unsignedIntegerValue];
    } else {
        size_ = 0;
    }
    
    RCTLogInfo(@"SharedBufferHostObject created for bufferID: %d with size: %zu", bufferID_, size_);
}

SharedBufferHostObject::~SharedBufferHostObject() {
    RCTLogInfo(@"SharedBufferHostObject for bufferID: %d is being destroyed.", bufferID_);
    
    // Only release if not already released and module is available
    if (!isReleased_ && module_) {
        [module_ releaseBufferWithId:@(bufferID_)];
        isReleased_ = true;
    }
}

std::vector<PropNameID> SharedBufferHostObject::getPropertyNames(Runtime& rt) {
    std::vector<PropNameID> result;
    result.push_back(PropNameID::forAscii(rt, "id"));
    result.push_back(PropNameID::forAscii(rt, "size"));
    result.push_back(PropNameID::forAscii(rt, "data"));
    return result;
}

Value SharedBufferHostObject::get(Runtime& rt, const PropNameID& name) {
    std::string propName = name.utf8(rt);

    if (propName == "id") {
        return Value(bufferID_);
    } 
    else if (propName == "size") {
        if (module_) {
            // Get the current size from the module
            size_ = [[module_ getBufferSizeWithId:@(bufferID_)] unsignedIntegerValue];
        }
        return Value(static_cast<double>(size_));
    }
    else if (propName == "data") {
        // Return a function that allows access to the data as an ArrayBuffer
        // Get a weak_ptr to this object to avoid potential use-after-free if JS function outlives host object
        std::weak_ptr<SharedBufferHostObject> weakSelf = weak_from_this();
        
        return Function::createFromHostFunction(
            rt, 
            PropNameID::forAscii(rt, "getData"), 
            0,  // No arguments expected
            [weakSelf](Runtime& rt, const Value& /*thisVal*/, const Value* /*args*/, size_t /*count*/) -> Value {
                // Obtain a strong reference from the weak pointer
                auto strongSelf = weakSelf.lock();
                if (!strongSelf) {
                    // Object has been destroyed, throw an error
                    throw JSError(rt, "SharedBufferHostObject has been destroyed");
                }
                
                if (!strongSelf->module_) {
                    throw JSError(rt, "Buffer module not available");
                }
                
                NSData* data = [strongSelf->module_ getBufferDataWithId:@(strongSelf->bufferID_)];
                if (!data) {
                    throw JSError(rt, "Failed to get buffer data");
                }
                
                // Check if data is too large (>2GB might cause issues with JS ArrayBuffer)
                if (data.length > INT32_MAX) {
                    RCTLogWarn(@"SharedBufferHostObject: Buffer size (%zu bytes) exceeds 2GB limit, may cause truncation", data.length);
                }
                
                // Convert NSData to JS ArrayBuffer and return it
                return convertNSDataToArrayBuffer(rt, data);
            }
        );
    }
    
    return Value::undefined();
}

void SharedBufferHostObject::set(Runtime& rt, const PropNameID& name, const Value& value) {
    std::string propName = name.utf8(rt);
    
    if (propName == "data") {
        if (!module_) {
            throw JSError(rt, "Buffer module not available");
        }
        
        // Setting data directly is not supported
        throw JSError(rt, "Setting buffer data directly is not supported. Use writeToSharedArrayBuffer method instead.");
    }
}

#pragma clang diagnostic pop  // Close the pragma directive opened at the top 
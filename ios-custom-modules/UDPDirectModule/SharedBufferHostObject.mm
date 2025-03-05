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

#include "SharedBufferHostObject.h"
#include <jsi/jsi.h>
#include <React/RCTLog.h>

using namespace facebook::jsi;

// Constructor for creating a new buffer with a specific size
SharedBufferHostObject::SharedBufferHostObject(size_t size) {
  // Initialize the buffer with the requested size
  buffer_.resize(size, 0);
  currentLength_ = 0;
  ownsMemory_ = true;
  externalData_ = nullptr;
  RCTLogInfo(@"SharedBufferHostObject: Created buffer with size %zu", size);
}

// Constructor for wrapping an existing buffer
SharedBufferHostObject::SharedBufferHostObject(void* data, size_t size, size_t capacity) {
  if (data) {
    // Copy the data into our vector
    buffer_.resize(capacity, 0);
    memcpy(buffer_.data(), data, size);
    currentLength_ = size;
    ownsMemory_ = false;
    externalData_ = data;
    RCTLogInfo(@"SharedBufferHostObject: Wrapped external buffer with size %zu, capacity %zu", size, capacity);
  } else {
    // Fallback to creating a new buffer
    buffer_.resize(capacity, 0);
    currentLength_ = 0;
    ownsMemory_ = true;
    externalData_ = nullptr;
    RCTLogInfo(@"SharedBufferHostObject: Created buffer with capacity %zu (null data provided)", capacity);
  }
}

SharedBufferHostObject::~SharedBufferHostObject() {
  if (!isReleased_) {
    RCTLogInfo(@"SharedBufferHostObject: Buffer being destroyed without explicit release");
  }
  
  // Free external memory if we need to explicitly manage it
  if (ownsMemory_ && externalData_ != nullptr) {
    free(externalData_);
    externalData_ = nullptr;
    RCTLogInfo(@"SharedBufferHostObject: Freed external memory in destructor");
  }
}

Value SharedBufferHostObject::get(Runtime& runtime, const PropNameID& name) {
  auto nameStr = name.utf8(runtime);
  
  if (nameStr == "getArrayBuffer") {
    return Function::createFromHostFunction(runtime, name, 0, 
      [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
        if (isReleased_) {
          throw JSError(runtime, "Buffer has been released");
        }
        
        // Create an ArrayBuffer using proper JSI API
        auto arrayBufferCtor = runtime.global().getPropertyAsFunction(runtime, "ArrayBuffer");
        auto arrayBuffer = arrayBufferCtor.callAsConstructor(runtime, (int)buffer_.size()).getObject(runtime);
        
        // Get the underlying buffer and copy our data into it
        auto arrayBufferRef = arrayBuffer.getArrayBuffer(runtime);
        uint8_t* data = arrayBufferRef.data(runtime);
        memcpy(data, buffer_.data(), buffer_.size());
        
        return arrayBuffer;
      });
  } 
  else if (nameStr == "getLength") {
    return Function::createFromHostFunction(runtime, name, 0, 
      [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
        if (isReleased_) {
          throw JSError(runtime, "Buffer has been released");
        }
        return Value(static_cast<double>(currentLength_));
      });
  }
  else if (nameStr == "getCapacity") {
    return Function::createFromHostFunction(runtime, name, 0, 
      [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
        if (isReleased_) {
          throw JSError(runtime, "Buffer has been released");
        }
        return Value(static_cast<double>(buffer_.size()));
      });
  }
  else if (nameStr == "setLength") {
    return Function::createFromHostFunction(runtime, name, 1, 
      [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
        if (isReleased_) {
          throw JSError(runtime, "Buffer has been released");
        }
        if (count < 1 || !args[0].isNumber()) {
          throw JSError(runtime, "setLength requires a number argument");
        }
        
        size_t newLength = static_cast<size_t>(args[0].asNumber());
        if (newLength > buffer_.size()) {
          throw JSError(runtime, "Cannot set length larger than capacity");
        }
        
        currentLength_ = newLength;
        return Value::undefined();
      });
  }
  else if (nameStr == "release") {
    return Function::createFromHostFunction(runtime, name, 0, 
      [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
        isReleased_ = true;
        return Value::undefined();
      });
  }
  
  return Value::undefined();
}

void SharedBufferHostObject::set(Runtime& runtime, const PropNameID& name, const Value& value) {
  // Read-only properties, no setters implemented
}

void SharedBufferHostObject::setLength(size_t length) {
  if (length <= buffer_.size()) {
    currentLength_ = length;
  } else {
    RCTLogWarn(@"SharedBufferHostObject: Attempted to set length %zu beyond buffer size %zu", 
               length, buffer_.size());
  }
} 
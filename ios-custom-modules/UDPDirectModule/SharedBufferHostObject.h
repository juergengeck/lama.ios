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
 * SharedBufferHostObject.h - Header for the SharedBuffer JSI host object
 * This file defines a JavaScript Interface (JSI) host object that provides
 * direct access to native memory buffers for high-performance data transfer.
 */

// SharedBufferHostObject.h
// Implementation of a JSI HostObject for shared memory buffers
// that provides zero-copy access to binary data between native and JavaScript

#pragma once

#ifdef __cplusplus
#include <jsi/jsi.h>
#include <vector>
#include <memory>

// Use explicit namespace references instead of 'using namespace'
// to avoid IntelliSense errors and potential naming conflicts
namespace facebook {
namespace jsi {
class Runtime;
class PropNameID;
class Value;
class HostObject;
}  // namespace jsi
}  // namespace facebook

class SharedBufferHostObject : public facebook::jsi::HostObject {
public:
  // Constructor for creating a new buffer with a specific size
  SharedBufferHostObject(size_t size);
  
  // Constructor for wrapping an existing buffer
  SharedBufferHostObject(void* data, size_t size, size_t capacity);
  
  ~SharedBufferHostObject();
  
  facebook::jsi::Value get(facebook::jsi::Runtime& runtime, const facebook::jsi::PropNameID& name) override;
  void set(facebook::jsi::Runtime& runtime, const facebook::jsi::PropNameID& name, const facebook::jsi::Value& value) override;
  
  uint8_t* data() { return buffer_.data(); }
  size_t size() const { return buffer_.size(); }
  size_t capacity() const { return buffer_.capacity(); }
  
  void setLength(size_t length);
  size_t getLength() const { return currentLength_; }
  bool isReleased() const { return isReleased_; }
  void markAsReleased() { isReleased_ = true; }
  
private:
  std::vector<uint8_t> buffer_;
  size_t currentLength_ = 0;
  bool isReleased_ = false;
  bool ownsMemory_ = true; // Whether this object owns the memory (for the pre-allocated constructor)
  void* externalData_ = nullptr; // Pointer to external data if not using the vector
};
#endif // __cplusplus 
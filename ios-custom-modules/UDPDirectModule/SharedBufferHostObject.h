// SharedBufferHostObject.h
// Implementation of a JSI HostObject for shared memory buffers
// that provides zero-copy access to binary data between native and JavaScript

#pragma once

#ifdef __cplusplus
#include <jsi/jsi.h>
#include <vector>
#include <memory>

using namespace facebook::jsi;

class SharedBufferHostObject : public HostObject {
public:
  // Constructor for creating a new buffer with a specific size
  SharedBufferHostObject(size_t size);
  
  // Constructor for wrapping an existing buffer
  SharedBufferHostObject(void* data, size_t size, size_t capacity);
  
  ~SharedBufferHostObject();
  
  Value get(Runtime& runtime, const PropNameID& name) override;
  void set(Runtime& runtime, const PropNameID& name, const Value& value) override;
  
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
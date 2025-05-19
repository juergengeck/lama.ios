#ifndef ExternalMutableBuffer_h
#define ExternalMutableBuffer_h

#include <jsi/jsi.h>
#include <functional>
#import <Foundation/Foundation.h>

namespace facebook {
namespace react {

class ExternalMutableBuffer : public facebook::jsi::MutableBuffer {
 public:
  ExternalMutableBuffer(
      NSMutableData* data,
      std::function<void()> finalizer)
      : data_(data), finalizer_(std::move(finalizer)) {
    // No retain here. Lifetime of data_ is managed by UDPDirectModule's _buffers dictionary.
    // This C++ class just provides access during the ArrayBuffer's lifetime.
    // The Objective-C data_ pointer is __unsafe_unretained here from C++ perspective,
    // its validity relies on the finalizer being called before data_ is deallocated by UDPDirectModule.
  }

  ~ExternalMutableBuffer() override {
    // When this ExternalMutableBuffer (which is heap-allocated via std::shared_ptr)
    // is destructed, it means the jsi::ArrayBuffer is also being destructed (or vice-versa).
    // Call the finalizer to notify UDPDirectModule that JS is done with this buffer.
    if (finalizer_) {
      finalizer_(); // Call without arguments
    }
    // No release here. UDPDirectModule handles data_ deallocation in jsDidReleaseBufferId
    // based on the bufferId that the finalizer knows about.
    data_ = nil; // Null out to be safe, though instance is dying.
  }

  size_t size() const override {
    if (data_) { // Add nil check for safety
        return [data_ length];
    }
    return 0;
  }

  uint8_t* data() override {
    if (data_) { // Add nil check for safety
        return static_cast<uint8_t*>([data_ mutableBytes]);
    }
    return nullptr;
  }

  // Prevent copy and assign
  ExternalMutableBuffer(const ExternalMutableBuffer&) = delete;
  ExternalMutableBuffer& operator=(const ExternalMutableBuffer&) = delete;

 private:
  NSMutableData* data_; // This is a raw pointer to Objective-C managed memory.
                        // ARC is not in play for this C++ member's lifecycle directly.
  std::function<void()> finalizer_;
};

} // namespace react
} // namespace facebook

#endif /* ExternalMutableBuffer_h */ 
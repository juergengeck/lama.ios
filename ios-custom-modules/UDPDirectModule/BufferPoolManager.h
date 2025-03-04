// BufferPoolManager.h
// Buffer pool management to efficiently reuse memory buffers

#pragma once

#ifdef __cplusplus
#include "SharedBufferHostObject.h"
#include <vector>
#include <mutex>
#include <memory>

class BufferPoolManager {
public:
  // Create a pool with buffers of specified size
  BufferPoolManager(size_t bufferSize = 1500, size_t poolSize = 20);
  ~BufferPoolManager();
  
  // Get a buffer from the pool or create a new one
  std::shared_ptr<SharedBufferHostObject> acquireBuffer(size_t size = 0);
  
  // Return a buffer to the pool for reuse
  void releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer);
  
  // Static access - returns a reference to the singleton instance
  static __attribute__((visibility("default"))) BufferPoolManager& getInstance();
  
private:
  std::vector<std::shared_ptr<SharedBufferHostObject>> pool_;
  std::mutex poolMutex_;
  size_t defaultBufferSize_;
  size_t maxPoolSize_;
  
  static std::unique_ptr<BufferPoolManager> instance_;
};
#endif // __cplusplus 
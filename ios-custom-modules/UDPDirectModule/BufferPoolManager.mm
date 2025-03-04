// BufferPoolManager.cpp
// Implementation of the buffer pool manager

#include "BufferPoolManager.h"
#include <React/RCTLog.h>

// Static instance initialization - ensure it's properly initialized
__attribute__((visibility("default"))) std::unique_ptr<BufferPoolManager> BufferPoolManager::instance_;

BufferPoolManager::BufferPoolManager(size_t bufferSize, size_t poolSize)
  : defaultBufferSize_(bufferSize), maxPoolSize_(poolSize) {
  RCTLogInfo(@"BufferPoolManager: Initializing with buffer size %zu and pool size %zu", 
             bufferSize, poolSize);
}

BufferPoolManager::~BufferPoolManager() {
  std::lock_guard<std::mutex> lock(poolMutex_);
  
  // Clear all buffers in the pool
  pool_.clear();
  RCTLogInfo(@"BufferPoolManager: Destroyed");
}

std::shared_ptr<SharedBufferHostObject> BufferPoolManager::acquireBuffer(size_t size) {
  std::lock_guard<std::mutex> lock(poolMutex_);
  
  // If size is 0, use the default buffer size
  if (size == 0) {
    size = defaultBufferSize_;
  }
  
  // Try to find a suitable buffer in the pool
  for (auto it = pool_.begin(); it != pool_.end(); ++it) {
    auto buffer = *it;
    
    // If the buffer is large enough, use it
    if (buffer->size() >= size) {
      // Remove from pool and return it
      pool_.erase(it);
      RCTLogInfo(@"BufferPoolManager: Reusing buffer of size %zu", buffer->size());
      return buffer;
    }
  }
  
  // No suitable buffer found, create a new one
  auto newBuffer = std::make_shared<SharedBufferHostObject>(size);
  RCTLogInfo(@"BufferPoolManager: Created new buffer of size %zu", size);
  return newBuffer;
}

void BufferPoolManager::releaseBuffer(std::shared_ptr<SharedBufferHostObject> buffer) {
  if (!buffer) {
    return;
  }
  
  std::lock_guard<std::mutex> lock(poolMutex_);
  
  // Mark the buffer as released
  buffer->setLength(0);
  buffer->markAsReleased();
  
  // If pool is not too large, add the buffer back to the pool
  if (pool_.size() < maxPoolSize_) {
    pool_.push_back(buffer);
    RCTLogInfo(@"BufferPoolManager: Returned buffer to pool (size: %zu, pool size: %zu)", 
               buffer->size(), pool_.size());
  } else {
    RCTLogInfo(@"BufferPoolManager: Pool full, discarding buffer of size %zu", buffer->size());
    // Buffer will be destroyed when shared_ptr goes out of scope
  }
}

// Implementation of getInstance() to resolve linker issues
__attribute__((visibility("default"))) BufferPoolManager& BufferPoolManager::getInstance() {
  if (!instance_) {
    // Default buffer size of 1500 bytes (typical MTU size) and pool size of 20
    instance_ = std::make_unique<BufferPoolManager>(1500, 20);
    RCTLogInfo(@"BufferPoolManager: Created singleton instance");
  }
  return *instance_;
} 
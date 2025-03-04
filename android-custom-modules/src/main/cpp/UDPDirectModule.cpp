#include <jni.h>
#include <fbjni/fbjni.h>
#include <jsi/jsi.h>
#include <ReactCommon/CallInvokerHolder.h>
#include <memory>
#include <string>
#include <unordered_map>
#include "UDPDirectModule.h"
#include <android/log.h>

#define TAG "UDPDirectModule-Native"
#define LOGD(...) __android_log_print(ANDROID_LOG_DEBUG, TAG, __VA_ARGS__)
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, TAG, __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, TAG, __VA_ARGS__)

using namespace facebook::jni;
using namespace facebook::jsi;
using namespace facebook::react;

// Forward declarations
class SharedBufferHostObject;
class BufferPoolManager;

// Buffer pool manager for Android
class BufferPoolManager {
public:
    static BufferPoolManager& getInstance() {
        static BufferPoolManager instance;
        return instance;
    }
    
    jobject createBuffer(JNIEnv* env, jint size) {
        // Create a direct ByteBuffer
        jobject buffer = env->NewDirectByteBuffer(new char[size], size);
        return buffer;
    }
    
    void releaseBuffer(JNIEnv* env, jobject buffer) {
        // Get the buffer address and free the memory
        void* addr = env->GetDirectBufferAddress(buffer);
        if (addr) {
            delete[] static_cast<char*>(addr);
        }
    }
    
private:
    BufferPoolManager() {}
    ~BufferPoolManager() {}
};

// JSI host object for direct buffers
class SharedBufferHostObject : public HostObject {
public:
    SharedBufferHostObject(JNIEnv* env, jobject buffer) {
        // Get buffer info
        void* addr = env->GetDirectBufferAddress(buffer);
        jlong capacity = env->GetDirectBufferCapacity(buffer);
        
        // Store buffer reference and info
        buffer_ = env->NewGlobalRef(buffer);
        addr_ = addr;
        capacity_ = capacity;
        length_ = 0;
    }
    
    ~SharedBufferHostObject() {
        JNIEnv* env = jni::Environment::current();
        env->DeleteGlobalRef(buffer_);
    }
    
    Value get(Runtime& runtime, const PropNameID& name) override {
        auto nameStr = name.utf8(runtime);
        
        if (nameStr == "getArrayBuffer") {
            return Function::createFromHostFunction(runtime, name, 0, 
                [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
                    // Create ArrayBuffer from our memory
                    auto buffer = ArrayBuffer(runtime, capacity_);
                    uint8_t* data = buffer.data(runtime);
                    
                    // Copy data from the ByteBuffer to the ArrayBuffer
                    JNIEnv* env = jni::Environment::current();
                    void* src = env->GetDirectBufferAddress(buffer_);
                    memcpy(data, src, capacity_);
                    
                    return buffer;
                });
        }
        else if (nameStr == "getLength") {
            return Function::createFromHostFunction(runtime, name, 0, 
                [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
                    return Value(static_cast<double>(length_));
                });
        }
        else if (nameStr == "getCapacity") {
            return Function::createFromHostFunction(runtime, name, 0, 
                [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
                    return Value(static_cast<double>(capacity_));
                });
        }
        else if (nameStr == "setLength") {
            return Function::createFromHostFunction(runtime, name, 1, 
                [this](Runtime& runtime, const Value& thisValue, const Value* args, size_t count) -> Value {
                    if (count < 1 || !args[0].isNumber()) {
                        throw std::runtime_error("setLength requires a number argument");
                    }
                    
                    size_t newLength = static_cast<size_t>(args[0].getNumber());
                    if (newLength > capacity_) {
                        throw std::runtime_error("Cannot set length larger than capacity");
                    }
                    
                    length_ = newLength;
                    return Value::undefined();
                });
        }
        
        return Value::undefined();
    }
    
    void set(Runtime& runtime, const PropNameID& name, const Value& value) override {
        // Read-only properties
    }
    
    jobject getBuffer() const { return buffer_; }
    void* getAddress() const { return addr_; }
    size_t getCapacity() const { return capacity_; }
    size_t getLength() const { return length_; }
    
private:
    jobject buffer_;
    void* addr_;
    size_t capacity_;
    size_t length_;
};

// C++ implementation of UDPDirectModule
class UDPDirectModuleImpl {
public:
    UDPDirectModuleImpl(Runtime& rt) : runtime_(rt) {}
    
    std::shared_ptr<SharedBufferHostObject> createBuffer(JNIEnv* env, jint size) {
        jobject buffer = BufferPoolManager::getInstance().createBuffer(env, size);
        return std::make_shared<SharedBufferHostObject>(env, buffer);
    }
    
    void releaseBuffer(JNIEnv* env, std::shared_ptr<SharedBufferHostObject> buffer) {
        if (buffer) {
            BufferPoolManager::getInstance().releaseBuffer(env, buffer->getBuffer());
        }
    }
    
private:
    Runtime& runtime_;
    std::unordered_map<int, bool> directSockets_;
};

// JNI implementation
class UDPDirectModuleJni : public facebook::jni::HybridClass<UDPDirectModuleJni> {
public:
    static constexpr auto kJavaDescriptor = "Lone/refinio/lama/direct/UDPDirectModule;";
    
    static facebook::jni::local_ref<jhybriddata> initHybrid(
        facebook::jni::alias_ref<jhybridobject> jThis,
        jlong jsContextNativePointer) {
        
        auto jsCallInvokerHolder = reinterpret_cast<CallInvokerHolder*>(jsContextNativePointer);
        auto jsRuntime = reinterpret_cast<Runtime*>(jsCallInvokerHolder->getJSCallInvoker());
        
        return makeCxxInstance(jThis, *jsRuntime);
    }
    
    static void registerNatives() {
        registerHybrid({
            makeNativeMethod("initHybrid", UDPDirectModuleJni::initHybrid),
            makeNativeMethod("nativeCreateBuffer", UDPDirectModuleJni::nativeCreateBuffer),
            makeNativeMethod("nativeReleaseBuffer", UDPDirectModuleJni::nativeReleaseBuffer),
            makeNativeMethod("nativeSendDirect", UDPDirectModuleJni::nativeSendDirect),
            makeNativeMethod("nativeRegisterDirectSocket", UDPDirectModuleJni::nativeRegisterDirectSocket),
            makeNativeMethod("nativeUnregisterDirectSocket", UDPDirectModuleJni::nativeUnregisterDirectSocket),
        });
    }
    
    UDPDirectModuleJni(
        facebook::jni::alias_ref<jhybridobject> jThis,
        Runtime& rt)
        : javaPart_(jThis), impl_(std::make_shared<UDPDirectModuleImpl>(rt)) {}
    
    jobject nativeCreateBuffer(jint size) {
        JNIEnv* env = jni::Environment::current();
        auto buffer = impl_->createBuffer(env, size);
        
        // Install the buffer in the JSI runtime
        auto& runtime = impl_->runtime_;
        auto bufferObj = Object::createFromHostObject(runtime, buffer);
        
        // Return the ByteBuffer to Java
        return buffer->getBuffer();
    }
    
    void nativeReleaseBuffer(jobject buffer) {
        // Implementation will be added
    }
    
    void nativeSendDirect(jint socketId, jobject buffer, jstring address, jint port) {
        // Implementation will be added
    }
    
    void nativeRegisterDirectSocket(jint socketId) {
        // Implementation will be added
    }
    
    void nativeUnregisterDirectSocket(jint socketId) {
        // Implementation will be added
    }
    
private:
    facebook::jni::alias_ref<jhybridobject> javaPart_;
    std::shared_ptr<UDPDirectModuleImpl> impl_;
};

void UDPDirectModule::initialize(facebook::jsi::Runtime& runtime) {
    LOGI("Initializing UDPDirectModule JSI bindings");
    // This is a stub implementation
    // In a real implementation, we would register JSI functions here
}

jobject UDPDirectModule::createBuffer(JNIEnv* env, jclass clazz, jint size) {
    LOGI("Creating direct buffer of size %d", size);
    // This is a stub implementation
    // In a real implementation, we would allocate a direct ByteBuffer
    return nullptr;
}

void UDPDirectModule::releaseBuffer(JNIEnv* env, jclass clazz, jobject buffer) {
    LOGI("Releasing direct buffer");
    // This is a stub implementation
    // In a real implementation, we would release the ByteBuffer
}

void UDPDirectModule::sendDirect(JNIEnv* env, jclass clazz, jint socketId, jobject buffer, jstring address, jint port) {
    LOGI("Sending direct buffer on socket %d", socketId);
    // This is a stub implementation
    // In a real implementation, we would send the data using a native UDP socket
}

void UDPDirectModule::registerDirectSocket(JNIEnv* env, jclass clazz, jint socketId) {
    LOGI("Registering socket %d for direct messages", socketId);
    // This is a stub implementation
    // In a real implementation, we would register the socket for direct message delivery
}

void UDPDirectModule::unregisterDirectSocket(JNIEnv* env, jclass clazz, jint socketId) {
    LOGI("Unregistering socket %d from direct messages", socketId);
    // This is a stub implementation
    // In a real implementation, we would unregister the socket from direct message delivery
}

// Register the native methods
extern "C" JNIEXPORT jint JNI_OnLoad(JavaVM* vm, void* reserved) {
    LOGI("JNI_OnLoad called for UDPDirectModule");
    return JNI_VERSION_1_6;
} 
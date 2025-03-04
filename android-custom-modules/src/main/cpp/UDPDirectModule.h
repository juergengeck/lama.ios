#pragma once

#include <memory>
#include <jni.h>
#include <fbjni/fbjni.h>
#include <jsi/jsi.h>
#include <ReactCommon/TurboModule.h>

namespace one {
namespace refinio {
namespace lama {

/**
 * C++ implementation of the UDPDirectModule native methods
 */
class UDPDirectModule {
public:
    // Initialize the module
    static void initialize(facebook::jsi::Runtime& runtime);
    
    // Buffer management
    static jobject createBuffer(JNIEnv* env, jclass clazz, jint size);
    static void releaseBuffer(JNIEnv* env, jclass clazz, jobject buffer);
    
    // Direct UDP operations
    static void sendDirect(JNIEnv* env, jclass clazz, jint socketId, jobject buffer, jstring address, jint port);
    
    // Socket registration
    static void registerDirectSocket(JNIEnv* env, jclass clazz, jint socketId);
    static void unregisterDirectSocket(JNIEnv* env, jclass clazz, jint socketId);
};

} // namespace lama
} // namespace refinio
} // namespace one 
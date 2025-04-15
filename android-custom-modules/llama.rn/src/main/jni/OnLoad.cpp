#include <AppModulesJniHelper.h>
#include <fbjni/fbjni.h>
#include <jsi/JSIDynamic.h>
#include <jsi/jsi.h>
#include <ReactCommon/CallInvokerHolder.h>
#include <ReactCommon/LongLivedObject.h>
#include <ReactCommon/TurboModuleUtils.h>

jint JNI_OnLoad(JavaVM *vm, void *) {
  return facebook::jni::initialize(vm, [] {
    facebook::react::LongLivedObjectCollection::get().registerJSIFinalizer(
        [](facebook::jsi::Runtime &runtime) {
          // Custom cleanup if needed
        });
    
    facebook::react::AppModulesJniInitRegistrar::registerClasses();
  });
}

JNIEXPORT jint JNICALL JNI_OnLoad_llamarn(JavaVM *vm, void *) {
  return facebook::jni::initialize(vm, [] {
    // Make sure to initialize any modules needed by llama.rn
  });
} 
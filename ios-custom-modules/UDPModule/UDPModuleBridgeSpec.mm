#import <React/RCTBridgeModule.h>
#import <React-NativeModulesApple/ReactCommon/RCTTurboModule.h>

// Standard C++ headers
#include <string>
#include <memory>
#include <functional>

#import <jsi/jsi.h>
#import "UDPModuleCompat.h"

@class UDPModuleBridge;

/**
 * C++ Spec for UDPModuleBridge.
 */
namespace facebook::react {

/**
 * ObjC++ class for module 'UDPModuleBridge'.
 */
class JSI_EXPORT UDPModuleBridgeTurboModule : public ObjCTurboModule {
 public:
  UDPModuleBridgeTurboModule(const ObjCTurboModule::InitParams &params);
};

} // namespace facebook::react

/**
 * Include the actual implementation file.
 * This is required for the TurboModuleManager to find the module's methods at runtime.
 */
// Remove extern "C" - it's causing incompatible C linkage with C++ types
/**
 * Create a TurboModule for UDPModuleBridge.
 */
std::shared_ptr<facebook::react::TurboModule> UDPModuleBridge_ModuleProvider(
    const facebook::react::ObjCTurboModule::InitParams &params) {
  return std::make_shared<facebook::react::UDPModuleBridgeTurboModule>(params);
}

/**
 * Implement the UDPModuleBridgeTurboModule constructor.
 */
namespace facebook::react {

// Forward declare host functions
static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_createSocket(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count);

static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_bind(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count);

static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_close(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count);

UDPModuleBridgeTurboModule::UDPModuleBridgeTurboModule(const ObjCTurboModule::InitParams &params)
    : ObjCTurboModule(params) {
  // Methods defined in the ObjC class should be registered here.
  methodMap_["createSocket"] = MethodMetadata{0, __hostFunction_UDPModuleBridgeTurboModule_createSocket};
  methodMap_["bind"] = MethodMetadata{3, __hostFunction_UDPModuleBridgeTurboModule_bind};
  methodMap_["close"] = MethodMetadata{1, __hostFunction_UDPModuleBridgeTurboModule_close};
}

// Define stub implementations of host functions - these will delegate to the Objective-C implementation
static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_createSocket(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count) {
  // This is just a stub implementation - the actual call happens through the ObjC layer
  return jsi::Value::undefined();
}

static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_bind(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count) {
  // This is just a stub implementation - the actual call happens through the ObjC layer
  return jsi::Value::undefined();
}

static jsi::Value __hostFunction_UDPModuleBridgeTurboModule_close(
    jsi::Runtime& rt,
    facebook::react::TurboModule& turboModule,
    const jsi::Value* args,
    size_t count) {
  // This is just a stub implementation - the actual call happens through the ObjC layer
  return jsi::Value::undefined();
}

} // namespace facebook::react 
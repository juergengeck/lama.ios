#import "RNLlamaSpecJSI.h"
#import <Foundation/Foundation.h>
#import <React/RCTBridge+Private.h>
#import <ReactCommon/TurboModuleUtils.h>
#import <jsi/jsi.h>

// Forward declaration for ObjC Protocol types
#ifdef __cplusplus
extern "C" {
#endif
#if RCT_NEW_ARCH_ENABLED
@protocol NativeRNLlamaSpec;
@class RNLlama;
#endif
#ifdef __cplusplus
}
#endif

namespace facebook {
namespace react {

static jsi::Value __hostFunction_NativeRNLlamaSpecJSI_test(
    jsi::Runtime &rt,
    TurboModule &turboModule,
    const jsi::Value *args,
    size_t count)
{
  return jsi::String::createFromUtf8(rt, "Hello from llama native!");
}

NativeRNLlamaSpecJSI::NativeRNLlamaSpecJSI(std::shared_ptr<CallInvoker> jsInvoker)
    : TurboModule("RNLlamaSpec", jsInvoker)
{
  methodMap_["test"] = MethodMetadata{0, __hostFunction_NativeRNLlamaSpecJSI_test};
}

// Factory function used by the runtime to create an instance of this TurboModule
__attribute__((visibility("default")))
std::shared_ptr<TurboModule> createRNLlamaTurboModule(const std::shared_ptr<CallInvoker>& jsInvoker)
{
  return std::make_shared<NativeRNLlamaSpecJSI>(jsInvoker);
}

// Fix for registration in the new architecture
#ifdef RCT_NEW_ARCH_ENABLED
Class<NativeRNLlamaSpec> RNLlamaSpecCls(void) {
  return NSClassFromString(@"RNLlama");
}
#endif

} // namespace react
} // namespace facebook 
#pragma once

#include <memory>
#include <string>
#include <ReactCommon/TurboModule.h>
#include <jsi/jsi.h>

namespace facebook {
namespace react {

/**
 * JSI implementation for the RNLlama TurboModule.
 * This class implements the contract defined in NativeRNLlamaSpec.
 */
class JSI_EXPORT NativeRNLlamaSpecJSI : public TurboModule {
public:
  NativeRNLlamaSpecJSI(std::shared_ptr<CallInvoker> jsInvoker);

  virtual ~NativeRNLlamaSpecJSI() = default;
};

// Factory function declaration
std::shared_ptr<TurboModule> createRNLlamaTurboModule(const std::shared_ptr<CallInvoker>& jsInvoker);

} // namespace react
} // namespace facebook 
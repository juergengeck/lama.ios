#pragma once

#include <ReactCommon/TurboModuleBinding.h>

namespace facebook {
namespace react {

/**
 * Register the UDPModule TurboModule.
 */
class UDPModulePackage {
 public:
  UDPModulePackage();
  std::shared_ptr<TurboModule> getModule(const std::string &name, const std::shared_ptr<CallInvoker> &jsInvoker);
};

} // namespace react
} // namespace facebook 
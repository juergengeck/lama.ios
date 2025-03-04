#include "UDPModulePackage.h"
#include "UDPModuleSpec.h"

namespace facebook {
namespace react {

UDPModulePackage::UDPModulePackage() {}

std::shared_ptr<TurboModule> UDPModulePackage::getModule(
    const std::string &name,
    const std::shared_ptr<CallInvoker> &jsInvoker) {
  // Forward to the provider function from UDPModule.mm
  extern std::shared_ptr<TurboModule> UDPModuleModuleProvider(const std::string& name, std::shared_ptr<CallInvoker> jsInvoker);
  return UDPModuleModuleProvider(name, jsInvoker);
}

} // namespace react
} // namespace facebook 
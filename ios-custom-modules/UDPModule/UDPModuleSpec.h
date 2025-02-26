#pragma once

#include <ReactCommon/TurboModule.h>
#include <string>
#include <vector>

namespace facebook {
namespace react {

/**
 * C++ specs for the UDPModule.
 */
class JSI_EXPORT UDPModuleSpec : public TurboModule {
 public:
  virtual jsi::Value create(jsi::Runtime& runtime, const jsi::Value& options) = 0;
  virtual jsi::Value bind(jsi::Runtime& runtime, double socketID, double port, const std::string& address) = 0;
  virtual jsi::Value send(jsi::Runtime& runtime, double socketID, const std::string& data, double port, const std::string& address) = 0;
  virtual jsi::Value close(jsi::Runtime& runtime, double socketID) = 0;
  virtual jsi::Value addMembership(jsi::Runtime& runtime, double socketID, const std::string& multicastAddress, const std::string& interfaceAddress) = 0;
  virtual jsi::Value dropMembership(jsi::Runtime& runtime, double socketID, const std::string& multicastAddress, const std::string& interfaceAddress) = 0;
  virtual jsi::Value setBroadcast(jsi::Runtime& runtime, double socketID, bool flag) = 0;
  virtual jsi::Value getAddress(jsi::Runtime& runtime, double socketID) = 0;
  virtual jsi::Value setTTL(jsi::Runtime& runtime, double socketID, double ttl) = 0;
  virtual jsi::Value setMulticastTTL(jsi::Runtime& runtime, double socketID, double ttl) = 0;
  virtual jsi::Value setMulticastLoopback(jsi::Runtime& runtime, double socketID, bool flag) = 0;

  UDPModuleSpec(std::shared_ptr<CallInvoker> jsInvoker);
};

} // namespace react
} // namespace facebook 
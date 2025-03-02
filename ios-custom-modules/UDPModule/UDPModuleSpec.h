#pragma once

#include <ReactCommon/TurboModule.h>
#include <string>
#include <vector>
#include <jsi/jsi.h>

namespace facebook {
namespace react {

/**
 * C++ specs for the UDPModule.
 * Updated to use Promises for all operations.
 */
class JSI_EXPORT UDPModuleSpec : public TurboModule {
 public:
  virtual jsi::Value createSocket(jsi::Runtime& runtime, const jsi::Value& options, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value bind(jsi::Runtime& runtime, int socketID, int port, const std::string& address, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value send(jsi::Runtime& runtime, int socketID, const std::string& data, int port, const std::string& address, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value close(jsi::Runtime& runtime, int socketID, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value addMembership(jsi::Runtime& runtime, int socketID, const std::string& multicastAddress, const std::string& interfaceAddress, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value dropMembership(jsi::Runtime& runtime, int socketID, const std::string& multicastAddress, const std::string& interfaceAddress, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value setBroadcast(jsi::Runtime& runtime, int socketID, bool flag, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value getAddress(jsi::Runtime& runtime, int socketID, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value setTTL(jsi::Runtime& runtime, int socketID, int ttl, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value setMulticastTTL(jsi::Runtime& runtime, int socketID, int ttl, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value setMulticastLoopback(jsi::Runtime& runtime, int socketID, bool flag, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value setDataEventHandler(jsi::Runtime& runtime, int socketID, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;
  virtual jsi::Value getNetworkInterfaces(jsi::Runtime& runtime) = 0;
  virtual jsi::Value checkNetworkPermissions(jsi::Runtime& runtime, const jsi::Value& resolver, const jsi::Value& rejecter) = 0;

  UDPModuleSpec(std::shared_ptr<CallInvoker> jsInvoker);
};

} // namespace react
} // namespace facebook 
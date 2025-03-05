/**
 * ========================================================================
 * IMPORTANT: iOS CUSTOM MODULES STAGING AREA
 * ========================================================================
 * 
 * This file is part of the ios-custom-modules directory which serves as a 
 * STAGING AREA for Expo prebuild process. 
 * 
 * During the Expo prebuild process, files from this directory will be copied 
 * into the generated iOS project. This allows us to maintain custom native 
 * modules separately from the auto-generated iOS code.
 * 
 * DO NOT modify files directly in the generated iOS project as those changes
 * will be overwritten on subsequent prebuilds. Instead, make changes here
 * and then run the prebuild process again.
 * 
 * ========================================================================
 * 
 * UDPModuleSpec.h - Specification for the UDP native module
 * This file defines the interface for the UDPModule class that's used
 * by React Native's TurboModule system.
 */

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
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
 * UDPModulePackage.h - Package definition for the UDP native module
 * This file defines the UDPModulePackage class for the React Native package system.
 */

#pragma once

#include <ReactCommon/TurboModule.h>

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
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
 * UDPModulePackage.mm - Implementation for the UDPModule package
 * This file implements the UDPModulePackage class for the React Native package system.
 */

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
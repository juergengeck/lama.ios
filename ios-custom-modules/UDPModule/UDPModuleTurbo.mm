/**
 * UDPModuleTurbo.mm
 * 
 * Implementation of UDPModuleTurbo. This file has been simplified to avoid
 * header conflicts with React Native internal structures.
 */

#include <memory>
#include <string>

// Include our minimal header
#import "UDPModuleTurbo.h"
#import "UDPModule.h"
#import "UDPSocketManager.h"

#import <React/RCTLog.h>

using namespace facebook::react;

namespace facebook {
namespace react {

// Updated constructor implementation to match the TurboModule base class requirements
UDPModuleTurbo::UDPModuleTurbo(__unsafe_unretained UDPModule* instance, std::shared_ptr<CallInvoker> jsInvoker)
    : TurboModule("UDPModule", jsInvoker), // Pass the module name to TurboModule constructor
      objcInstance_(instance),
      socketManager_([UDPSocketManager sharedManager]) {
    
    if (!objcInstance_) {
        RCTLogWarn(@"[UDPModuleTurbo] Warning: Objective-C UDPModule instance is nil.");
    } else {
        // Ensure the Objective-C module has the socket manager
        [objcInstance_ setSocketManager:socketManager_];
        // Log successful initialization
        RCTLogInfo(@"[UDPModuleTurbo] TurboModule initialized with Objective-C instance");
    }
}

} // namespace react
} // namespace facebook 
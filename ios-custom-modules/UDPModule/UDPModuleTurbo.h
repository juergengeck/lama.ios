/**
 * UDPModuleTurbo.h
 * 
 * C++ TurboModule implementation for UDP socket functionality
 * 
 * Forward declarations only - no React Native header inclusions
 */

#pragma once

// Include our compatibility header to handle JSI namespace issues
#include "JSICompat.h"

// Include TurboModule header directly 
#include <ReactCommon/TurboModule.h>

// Forward declarations for Objective-C classes
@class UDPModule;
@class UDPSocketManager;

namespace facebook {
namespace react {

/**
 * UDPModuleTurbo - TurboModule implementation for UDP functionality
 */
class UDPModuleTurbo : public TurboModule {
public:
    /**
     * Constructor with parameters required by TurboModule base class
     * 
     * @param instance The Objective-C UDPModule instance that this TurboModule will delegate to.
     *                 This pointer is NOT retained by the TurboModule - ownership remains with
     *                 the React Native bridge. The bridge guarantees this object will remain
     *                 valid for the lifetime of this TurboModule.
     * @param jsInvoker The JavaScript call invoker provided by React Native runtime.
     */
    UDPModuleTurbo(__unsafe_unretained UDPModule* instance, std::shared_ptr<CallInvoker> jsInvoker);

    // Required virtual destructor for polymorphic class
    virtual ~UDPModuleTurbo() = default;

private:
    /**
     * Pointer to the Objective-C UDPModule instance.
     * This is NOT retained - the React Native bridge maintains ownership and guarantees
     * this object will remain valid for the lifetime of this TurboModule.
     * The TurboModule is destroyed before the Objective-C instance.
     */
    __unsafe_unretained UDPModule* objcInstance_;
    
    /**
     * Pointer to the UDPSocketManager singleton.
     * This is NOT retained here as it's a singleton managed by the shared manager system.
     * The singleton guarantees this will remain valid for the app's lifetime.
     */
    __unsafe_unretained UDPSocketManager* socketManager_;
};

// Declare the provider function
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker);

} // namespace react
} // namespace facebook
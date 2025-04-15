#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <ReactCommon/RCTTurboModule.h>
#import <jsi/jsi.h>

#import "RNLlamaSpecJSI.h"

using namespace facebook;

/**
 * This function is used to explicitly load the module during app startup
 * Declaring it with constructor attribute ensures it's called during library load
 */
__attribute__((constructor)) static void OnLoad() {
  NSLog(@"llama.rn module OnLoad called");
}

/**
 * This is the primary module installer function that will be called by the TurboModuleManager
 */
namespace facebook {
namespace react {

/**
 * Forward declaration of the factory function
 */
std::shared_ptr<TurboModule> createRNLlamaTurboModule(const std::shared_ptr<CallInvoker>& jsInvoker);

} // namespace react
} // namespace facebook 
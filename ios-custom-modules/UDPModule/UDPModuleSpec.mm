// C++ system headers must come first before any other includes
#ifndef _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES
#define _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES 1
#endif

// Add support for newer allocator_traits implementation
#ifndef _LIBCPP_HAS_NO_INCOMPLETE_FORMAT
#define _LIBCPP_HAS_NO_INCOMPLETE_FORMAT 1
#endif

#ifndef _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION
#define _LIBCPP_AVAILABILITY_CUSTOM_VECTOR_BOOL_SPECIALIZATION 1
#endif

// Silence warnings about std::allocator members being deprecated in C++17
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"

// Standard C++ headers
#include <functional>
#include <memory>
#include <cassert>
#include <string>

// Include the concrete implementation directly
#include "UDPModuleTurbo.h"

// Import React Native dependencies
#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <jsi/jsi.h>

// Forward declare the UDPModule class
@class UDPModule;

namespace facebook {
namespace react {

// Re-implement the provider function here: a forward declaration is also in UDPModuleRegistry.mm
std::shared_ptr<TurboModule> UDPModule_ModuleProvider(const std::shared_ptr<CallInvoker> &jsInvoker);

} // namespace react
} // namespace facebook

#pragma clang diagnostic pop 
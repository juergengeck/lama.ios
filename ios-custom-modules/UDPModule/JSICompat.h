/**
 * JSICompat.h
 *
 * Compatibility header to handle JSI namespace changes between React Native versions
 * This file provides compatibility typedefs and namespace aliases to ensure
 * consistent JSI type access, regardless of where React Native places these types.
 */

#pragma once

#include <jsi/jsi.h>

// Include React Native's official headers for these types
#include <ReactCommon/CallInvoker.h>
#include <ReactCommon/TurboModule.h>

// The JSI types were originally in the facebook::jsi namespace
// but some React Native codebases or header setups may try to access them
// through facebook::react::jsi
namespace facebook {
  namespace react {
    // If JSI types aren't available in facebook::react::jsi,
    // provide them as aliases to facebook::jsi
    namespace jsi {
      // Only provide these type aliases if they don't already exist
      #ifndef FACEBOOK_REACT_JSI_COMPATIBILITY_DEFINED
      #define FACEBOOK_REACT_JSI_COMPATIBILITY_DEFINED
      
      // Forward the most commonly used JSI types from facebook::jsi
      using Value = facebook::jsi::Value;
      using Runtime = facebook::jsi::Runtime;
      using Object = facebook::jsi::Object;
      using Function = facebook::jsi::Function;
      using Array = facebook::jsi::Array;
      using String = facebook::jsi::String;
      using PropNameID = facebook::jsi::PropNameID;
      using HostObject = facebook::jsi::HostObject;
      using Buffer = facebook::jsi::Buffer;
      
      // Add additional JSI types needed for TurboModules
      using JSError = facebook::jsi::JSError;
      using WeakObject = facebook::jsi::WeakObject;
      using Symbol = facebook::jsi::Symbol;
      using Pointer = facebook::jsi::Pointer;
      using Instrumentation = facebook::jsi::Instrumentation;
      using PreparedJavaScript = facebook::jsi::PreparedJavaScript;
      using Exception = facebook::jsi::JSError; // Alias for backward compatibility
      
      #endif // FACEBOOK_REACT_JSI_COMPATIBILITY_DEFINED
    }
    
    // We don't define TurboModule or CallInvoker classes here
    // Instead, use React Native's versions from the included headers
  }
} 
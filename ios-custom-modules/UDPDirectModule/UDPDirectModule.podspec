require 'json'

Pod::Spec.new do |s|
  s.name         = "UDPDirectModule"
  s.version      = "0.1.0"  # Hardcoded version
  s.summary      = "Direct UDP socket interface with zero-copy buffer support"
  s.description  = <<-DESC
                   Direct UDP socket module providing lower-level access for React Native
                   using TurboModule architecture and JSI for high performance.
                   DESC
  s.homepage     = "https://github.com/juergengeck/lama/tree/main"
  s.license      = "MIT"
  s.author       = { "Your Name" => "your.email@example.com" }
  s.platform     = :ios, "13.0"
  s.source       = { :git => "https://github.com/juergengeck/lama.git", :tag => "v#{s.version}" }
  
  # Include all source files in this directory and subdirectories
  s.source_files = "**/*.{h,m,mm,cpp}"
  s.header_mappings_dir = "." # Preserve directory structure for headers
  
  # Simplified dependencies
  s.dependency "React-Core"
  s.dependency "RCTRequired"
  s.dependency "RCTTypeSafety"
  
  # Add the missing ReactCommon dependency (required for ObjCTurboModuleAdapter.h)
  s.dependency "ReactCommon"
  s.dependency "React-Codegen"
  
  # s.dependency "React-RCTFabric" # Temporarily commented
  # s.dependency "React-jsi"       # Included via React-Core
  # s.dependency "React-jsiexecutor" # Included via React-Core
  # s.dependency "React-callinvoker" # Included via React-Core
  # s.dependency "React-perflogger" # Temporarily commented
  # s.dependency "React-logger" # Temporarily commented
  s.dependency "CocoaAsyncSocket"
  
  # Explicitly add dependencies for headers used by codegen
  # If other similar errors appear for headers like <RCTCxxConvert/RCTCxxConvert.h>
  # or <RCTTurboModule/RCTTurboModule.h>, add them here as well:
  # s.dependency "RCTCxxConvert"
  # s.dependency "RCTTurboModule"
  
  # Force C++17 standard
  s.compiler_flags = '-std=c++17'
  
  # Add C++ compatibility flags and make sure we're using libc++
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'CLANG_CXX_LIBRARY' => 'libc++',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) FOLLY_NO_CONFIG=1 FOLLY_MOBILE=1 FOLLY_USE_LIBCPP=1 RCT_NEW_ARCH_ENABLED=1',
    'OTHER_CPLUSPLUSFLAGS' => '$(inherited) -fexceptions -frtti -std=c++17 -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -stdlib=libc++ -Wno-error=delete-non-abstract-non-virtual-dtor -Wno-error=unused-function',
    'HEADER_SEARCH_PATHS' => [
      '"$(inherited)"',
      # Path to generated C++ JSI spec headers for this module
      '"$(CONFIGURATION_BUILD_DIR)/generated/ios/UDPDirectModuleSpec"',
      '"$(CONFIGURATION_BUILD_DIR)/generated/ios"', # General path for other generated files if needed
      
      # Paths for React Native core libraries
      '"$(PODS_CONFIGURATION_BUILD_DIR)/React-Core/React_Core.framework/Headers"',
      '"$(PODS_CONFIGURATION_BUILD_DIR)/React-NativeModulesApple/React_NativeModulesApple.framework/Headers"',
      
      # ReactCommon paths (for ObjCTurboModuleAdapter.h)
      '"$(PODS_CONFIGURATION_BUILD_DIR)/ReactCommon/ReactCommon.framework/Headers"',
      '"$(PODS_CONFIGURATION_BUILD_DIR)/ReactCommon/ReactCommon.framework/Headers/react/nativemodule/core"',
      
      # Public header search paths for ReactCodegen
      '"$(PODS_ROOT)/Headers/Public/React-Codegen"',
      '"$(PODS_ROOT)/Headers/Public/React-Codegen/UDPDirectModuleSpec"',
      
      # React-jsi
      '"$(PODS_CONFIGURATION_BUILD_DIR)/React-jsi/React_jsi.framework/Headers"',
      
      # Prioritize framework build product paths
      # '"$(PODS_ROOT)/React-Core/Libraries"', // This line caused a syntax error and is not the primary solution for RCTRequired

      # Fallback to PODS_ROOT/Headers/Public if needed, but framework paths are often more reliable
      '"$(PODS_ROOT)/Headers/Public/React-Core"', # For <React/RCTBridgeModule.h>
      '"$(PODS_ROOT)/Headers/Public/ReactCommon"',
      '"$(PODS_ROOT)/Headers/Public/ReactCommon/ReactCommon"',
      '"$(PODS_ROOT)/Headers/Public/React-jsi"',  # For <jsi/jsi.h>
      '"$(PODS_ROOT)/Headers/Public/React-NativeModulesApple"', # Added for React-NativeModulesApple
      '"$(PODS_ROOT)/Headers/Private/React-Core"',
      '"$(PODS_ROOT)/boost"',
      '"$(PODS_ROOT)/boost-for-react-native"',
      '"$(PODS_ROOT)/RCT-Folly"',
      '"$(PODS_ROOT)/DoubleConversion"'
    ],
    'DEFINES_MODULE' => 'YES',
    # Add these flags to fix constructor call error
    'OTHER_CFLAGS' => '$(inherited) -fmodules -fcxx-modules',
    'OTHER_LDFLAGS' => '$(inherited) -stdlib=libc++'
  }
  
  # Enforce user_target_xcconfig to ensure consistent C++ standards
  s.user_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'CLANG_CXX_LIBRARY' => 'libc++'
  }
  
  # Add header search paths
  s.frameworks = "Foundation", "UIKit", "Network"
end 
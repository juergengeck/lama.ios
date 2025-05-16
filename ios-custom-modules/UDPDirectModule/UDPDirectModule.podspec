require 'json'

# Use the workspace root package.json
package_path = File.join(__dir__, '../../package.json')
package = JSON.parse(File.read(package_path))

Pod::Spec.new do |s|
  s.name         = "UDPDirectModule"
  s.version      = "0.1.0"
  s.summary      = "Direct UDP socket implementation for React Native on iOS"
  s.description  = <<-DESC
                   Direct UDP socket module providing lower-level access for React Native
                   using TurboModule architecture and JSI for high performance.
                   DESC
  s.homepage     = "https://github.com/refinio"
  s.license      = "MIT"
  s.author       = { "Refinio" => "hello@refinio.com" }
  s.platform     = :ios, "15.0"
  s.source       = { :git => "https://github.com/refinio/react-native-udp-direct.git", :tag => "#{s.version}" }
  
  # Include all source files in this directory
  s.source_files = "**/*.{h,m,mm}"
  
  s.requires_arc = true
  
  # React Native dependencies - TurboModule focused
  s.dependency "React-Core"
  s.dependency "React-jsi"
  s.dependency "ReactCommon"
  s.dependency "React-NativeModulesApple"
  s.dependency "UDPModule"
  
  # C++ specific settings to fix compilation issues
  s.compiler_flags = '-std=c++20'
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20',
    'CLANG_CXX_LIBRARY' => 'libc++',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES=1 _LIBCPP_HAS_NO_INCOMPLETE_FORMAT=1 RCT_NEW_ARCH_ENABLED=1',
    'OTHER_CPLUSPLUSFLAGS' => '$(inherited) -DDEPRECATED_DISABLE_LAUNCH_PACKAGER=1',
    'HEADER_SEARCH_PATHS' => '$(PODS_ROOT)/boost $(PODS_ROOT)/boost-for-react-native $(PODS_ROOT)/RCT-Folly $(PODS_ROOT)/Headers/Private/React-Core $(PODS_ROOT)/Headers/Public/ReactCommon',
    'OTHER_CFLAGS' => '$(inherited) -DRCT_NEW_ARCH_ENABLED=1'
  }
  
  # This prefix header is important for C++ compatibility
  s.prefix_header_contents = <<-PREFIX_HEADER
#ifdef __cplusplus
#include <vector>
#include <string>
#include <map>
#include <unordered_map>
#include <memory>
#include <functional>
#include <cassert>
#include <iostream>
#endif
  PREFIX_HEADER
end 
require "json"

# Use the workspace root package.json
package = JSON.parse(File.read(File.join(__dir__, "../../package.json")))

Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = "0.1.0"
  s.summary      = "UDP socket implementation for React Native on iOS"
  s.description  = <<-DESC
                   UDP socket module allowing direct UDP socket operations from React Native
                   DESC
  s.homepage     = "https://github.com/refinio"
  s.license      = "MIT"
  s.author       = { "Refinio" => "hello@refinio.com" }
  s.platform     = :ios, "12.0"
  s.source       = { :git => "https://github.com/refinio/react-native-udp.git", :tag => "#{s.version}" }
  s.source_files = "*.{h,m,mm}", "Fix/*.{h,m,mm}"
  s.requires_arc = true
  
  # React Native dependencies
  s.dependency "React-Core"
  s.dependency "React-jsi"
  s.dependency "React-Core/RCTWebSocket"
  s.dependency "ReactCommon"
  
  # C++ specific settings to fix compilation issues
  s.compiler_flags = '-std=c++17'
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'CLANG_CXX_LIBRARY' => 'libc++',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) _LIBCPP_ENABLE_CXX17_REMOVED_FEATURES=1 _LIBCPP_HAS_NO_INCOMPLETE_FORMAT=1',
    'OTHER_CPLUSPLUSFLAGS' => '$(inherited) -DDEPRECATED_DISABLE_LAUNCH_PACKAGER=1',
    'HEADER_SEARCH_PATHS' => '$(PODS_ROOT)/boost $(PODS_ROOT)/boost-for-react-native $(PODS_ROOT)/RCT-Folly $(PODS_ROOT)/Headers/Private/React-Core $(PODS_ROOT)/Headers/Public/ReactCommon'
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
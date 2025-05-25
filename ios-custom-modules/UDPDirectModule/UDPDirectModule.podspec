require 'json'

package_json_path = File.join(__dir__, '..', '..', 'package.json')
version = '0.0.1' # Default version

if File.exist?(package_json_path)
  begin
    package = JSON.parse(File.read(package_json_path))
    if package['version'] && !package['version'].empty?
      version = package['version']
    end
  rescue
    # Fallback to default version if package.json is missing or invalid
  end
end

header_paths_list = [
  "$(inherited)", # Must be first and unquoted
  "\"$(PROJECT_DIR)/build/generated/ios\"", # Path relative to xcodeproj
  "\"$(PODS_ROOT)/Headers/Public/ReactCommon\"",       # For C++ TurboModule.h
  "\"$(PODS_ROOT)/Headers/Public/React-bridging\"",
  "\"$(PODS_ROOT)/Headers/Public/RCTTypeSafety\"",
  "\"$(PODS_ROOT)/Headers/Public/RCTRequired\"",
  "\"$(PODS_ROOT)/Headers/Public/React-NativeModulesApple\"", # For ObjC RCTTurboModule.h
  "\"$(PODS_ROOT)/Headers/Public/FBLazyVector\"",             # For FBLazyVector.h (from Folly)
  # Adding direct node_module paths for robustness, mirroring what post_install often tries to do
  "\"$(PODS_ROOT)/../node_modules/react-native/React\"",
  "\"$(PODS_ROOT)/../node_modules/react-native/ReactApple\"",
  "\"$(PODS_ROOT)/../node_modules/react-native/ReactCommon\"" # Redundant given the Public/ReactCommon above, but kept for safety
]

Pod::Spec.new do |s|
  s.name           = 'UDPDirectModule'
  s.version        = version
  s.summary        = 'UDP Direct Module for React Native.'
  s.description    = 'A TurboModule for direct UDP socket communication in React Native, with C++ implementation for JSI.'
  s.homepage       = 'https://github.com/your-repo/react-native-udp-direct-module' # Replace with your actual homepage
  s.license        = { :type => 'MIT', :file => 'LICENSE' } # Ensure you have a LICENSE file
  s.authors        = { 'Your Name' => 'your.email@example.com' } # Replace with your details
  s.platforms      = { :ios => "13.0" }
  s.source         = { :path => '.' }
  s.source_files   = "UDPDirectModuleCxxImpl.{h,mm}", "UDPModuleTurbo.{h,mm}", "UDPSocketManager.{h,mm}", "UDPErrorCodes.h", "SharedBufferHostObject.{h,mm}"
  s.exclude_files  = "UDPDirectModule.{h,mm}"

  # Core dependencies - React-Core should bring in other necessary React Native pods.
  s.dependency 'React-Core'
  s.dependency 'CocoaAsyncSocket'

  s.pod_target_xcconfig = {
    "USE_HEADERMAP" => "YES",
    "CLANG_CXX_LANGUAGE_STANDARD" => "c++20",
    "CLANG_CXX_LIBRARY" => "libc++",
    'HEADER_SEARCH_PATHS' => header_paths_list.join(' ')
  }

  install_modules_dependencies(s)

  s.requires_arc = true
end 
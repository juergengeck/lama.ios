require 'json'

# Use absolute path to project root
package_path = File.join(File.dirname(__dir__), '..', 'package.json')
package = JSON.parse(File.read(package_path))

Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = "1.0.0" # Use explicit version
  s.summary      = "UDP socket module for React Native"
  s.description  = "A custom native module that provides UDP socket functionality for React Native apps"
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = { :type => "MIT", :file => File.join(File.dirname(__dir__), '..', 'LICENSE') }
  s.author       = { "Refinio" => "info@refinio.com" }
  s.platform     = :ios, "15.1" # Match UDPDirectModule
  s.source       = { :git => "https://github.com/refinio/lama.git", :tag => "v#{s.version}" }
  
  # Be more specific with source files if possible, but keep broad for now
  s.source_files = "*.{h,m,mm,c,cpp}" 
  s.requires_arc = true
  
  # --- Add Dependencies from UDPDirectModule --- 
  s.dependency 'React-Core'
  s.dependency 'React-RCTAppDelegate' # Keep for now, might be needed by underlying code
  s.dependency 'React-RCTNetwork'     # Keep for now
  s.dependency 'React-jsi'
  s.dependency 'ReactCommon/turbomodule/core'
  
  # Include C++ libraries if needed (assuming similar requirements to Direct)
  s.libraries = 'stdc++'
  
  # --- Add Build Config from UDPDirectModule --- 
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'CLANG_CXX_LIBRARY' => 'libc++',
    'OTHER_LDFLAGS' => '-ObjC -all_load',
    'DEFINES_MODULE' => 'YES', # Keep for now, might cause conflict
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) COCOAPODS=1',
    'GCC_SYMBOLS_PRIVATE_EXTERN' => 'NO',
    'CLANG_ENABLE_OBJC_ARC' => 'YES',
    # Using the same potentially fragile header paths for now
    'HEADER_SEARCH_PATHS' => '"$(PODS_ROOT)/Headers/Private/React-Core" "$(PODS_ROOT)/Headers/Public/ReactCommon" "$(PODS_ROOT)/Headers/Public/React-cxxreact" "$(PODS_ROOT)/Headers/Public/React-jsi" "$(PODS_ROOT)/Headers/Public/ReactCommon/react/nativemodule/core" "$(PODS_ROOT)/Headers/Public" "$(PODS_ROOT)/Headers/Private/ReactCommon"'
  }
  
  # Compile with visibility (copied from Direct)
  s.compiler_flags = '-fvisibility=default'
end 
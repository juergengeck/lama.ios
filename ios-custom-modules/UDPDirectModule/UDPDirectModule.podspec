require 'json'

# Use absolute path to project root
package_path = File.join(File.dirname(__dir__), '..', 'package.json')
package = JSON.parse(File.read(package_path))

Pod::Spec.new do |s|
  s.name           = 'UDPDirectModule'
  s.version        = '1.0.0'  # Set explicit version instead of using package['version']
  s.summary        = 'Direct buffer UDP module for high-performance network operations'
  s.description    = 'Direct buffer UDP module for Lama that provides high-performance network operations with minimal copying'
  s.author         = { 'Refinio' => 'info@refinio.com' }
  s.homepage       = 'https://github.com/refinio/lama'
  s.license        = { :type => 'MIT', :file => File.join(File.dirname(__dir__), '..', 'LICENSE') }
  s.platform       = :ios, '12.0'
  
  s.source         = { :git => 'https://github.com/refinio/lama.git', :tag => "v#{s.version}" }
  s.source_files   = ['UDPDirectModule.h', 
                      'UDPDirectModule.mm',
                      'SharedBufferHostObject.h', 
                      'SharedBufferHostObject.mm']
  
  # Dependencies
  s.dependency 'React-Core'
  s.dependency 'React-RCTAppDelegate'
  s.dependency 'React-RCTNetwork'
  s.dependency 'React-jsi'
  s.dependency 'ReactCommon/turbomodule/core'
  
  # Include C++ libraries for handling direct buffers
  s.libraries = 'stdc++'
  
  # Set up C++ standard and compiler flags
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'CLANG_CXX_LIBRARY' => 'libc++',
    'OTHER_LDFLAGS' => '-ObjC -all_load',  # Force load all Objective-C classes and categories
    'DEFINES_MODULE' => 'YES',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) COCOAPODS=1',
    'GCC_SYMBOLS_PRIVATE_EXTERN' => 'NO',  # Make symbols public
    'CLANG_ENABLE_OBJC_ARC' => 'YES',
    'HEADER_SEARCH_PATHS' => '"$(PODS_ROOT)/Headers/Private/React-Core" "$(PODS_ROOT)/Headers/Public/ReactCommon" "$(PODS_ROOT)/Headers/Public/React-cxxreact" "$(PODS_ROOT)/Headers/Public/React-jsi" "$(PODS_ROOT)/Headers/Public/ReactCommon/react/nativemodule/core" "$(PODS_ROOT)/Headers/Public" "$(PODS_ROOT)/Headers/Private/ReactCommon"'
  }
  
  # Compile with visibility to ensure proper symbol exports
  s.compiler_flags = '-fvisibility=default'
end 
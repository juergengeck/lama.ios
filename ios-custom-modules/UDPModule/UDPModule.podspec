require "json"

# Use absolute path to project root
package_path = File.join(File.dirname(__dir__), '..', 'package.json')
package = JSON.parse(File.read(package_path))

Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = "1.0.0"
  s.summary      = "Modern UDP module for React Native"
  s.description  = <<-DESC
                  A modern UDP module for React Native using Network.framework on iOS
                  DESC
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = "MIT"
  s.author       = { "REFINIO GmbH" => "info@refinio.com" }
  s.platforms    = { :ios => "15.0" }
  s.source       = { :git => "https://github.com/refinio/lama.git", :tag => "#{s.version}" }
  s.source_files = "*.{h,m,mm}"
  
  s.dependency "React-Core"
  s.dependency "React-RCTFabric"
  s.dependency "React-Codegen"
  s.dependency "RCT-Folly"
  s.dependency "RCTRequired"
  s.dependency "RCTTypeSafety"
  s.dependency "ReactCommon/turbomodule/core"
  
  # Add header search paths
  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => "\"$(PODS_ROOT)/Headers/Private/React-Core\" \"$(PODS_ROOT)/Headers/Public/ReactCommon\" \"$(PODS_ROOT)/Headers/Public/React-cxxreact\" \"$(PODS_ROOT)/Headers/Public/React-jsi\" \"$(PODS_ROOT)/Headers/Public/ReactCommon/react/nativemodule/core\" \"$(PODS_ROOT)/Headers/Public\" \"$(PODS_ROOT)/Headers/Private/ReactCommon\""
  }
end 
require "json"

package = JSON.parse(File.read(File.join(__dir__, "../package.json")))

Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = package["version"]
  s.summary      = "Modern UDP module for React Native"
  s.description  = <<-DESC
                  A modern UDP module for React Native using Network.framework on iOS
                  DESC
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = "MIT"
  s.author       = { "REFINIO GmbH" => "info@refinio.com" }
  s.platforms    = { :ios => "15.0" }
  s.source       = { :git => "https://github.com/refinio/lama.git", :tag => "#{s.version}" }
  s.source_files = "UDPModule/**/*.{h,m,mm}"
  
  s.dependency "React-Core"
  s.dependency "React-RCTFabric"
  s.dependency "React-Codegen"
  s.dependency "RCT-Folly"
  s.dependency "RCTRequired"
  s.dependency "RCTTypeSafety"
  s.dependency "ReactCommon/turbomodule/core"
end 
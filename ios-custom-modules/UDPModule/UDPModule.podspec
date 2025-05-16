require "json"

# Use the workspace root package.json
package = JSON.parse(File.read(File.join(__dir__, "../../package.json")))

Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = "0.1.0"
  s.summary      = "UDP socket implementation for React Native on iOS"
  s.description  = <<-DESC
                   UDP socket module allowing direct UDP socket operations from React Native.
                   DESC
  s.homepage     = "https://github.com/refinio"
  s.license      = "MIT"
  s.author       = { "Refinio" => "hello@refinio.com" }
  s.platform     = :ios, "15.0"
  s.source       = { :git => "https://github.com/refinio/react-native-udp.git", :tag => "#{s.version}" }
  
  # Source files - include all files in the current directory and subdirectories
  s.source_files = "**/*.{h,m,mm}"
  
  # React Native dependencies
  s.dependency "React-Core"
  
  # Swift compatibility
  s.requires_arc = true
  
  # Header search paths (no relative paths outside the module)
  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => [
      "\"$(PODS_ROOT)/Headers/Public/React-Core\"",
      "\"$(PODS_ROOT)/Headers/Public/React-jsi\"",
      "\"$(PODS_ROOT)/Headers/Public/ReactCommon\"",
      "\"$(PODS_ROOT)/Headers/Public/React-RCTNetwork\""
    ].join(" ")
  }
end 
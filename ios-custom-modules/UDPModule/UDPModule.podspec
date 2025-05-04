Pod::Spec.new do |s|
  s.name         = "UDPModule"
  s.version      = "1.0.0"
  s.summary      = "UDP socket module for React Native"
  s.description  = "A custom native module that provides UDP socket functionality for React Native apps"
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = { :type => "MIT" }
  s.author       = { "Refinio" => "info@refinio.com" }
  s.platform     = :ios, "13.0"
  s.source       = { :git => "https://github.com/refinio/lama.git" }
  s.source_files = "*.{h,m,mm,c,cpp}"
  s.requires_arc = true
  
  s.dependency "React-Core"
end 
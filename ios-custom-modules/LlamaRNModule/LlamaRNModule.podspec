Pod::Spec.new do |s|
  s.name         = 'LlamaRNModule'
  s.version      = '1.0.0'
  s.summary      = 'Custom LlamaRNModule for React Native'
  s.description  = 'A custom implementation of LLama for React Native with Metal support'
  s.homepage     = 'https://github.com/refinio/lama'
  s.license      = { :type => 'MIT' }
  s.author       = { 'Refinio' => 'info@refinio.com' }
  s.platforms    = { :ios => '16.0' }
  s.source       = { :git => '' }
  
  s.source_files = '*.{h,m,mm}'
  s.public_header_files = '*.h'
  
  s.vendored_frameworks = 'rnllama.xcframework'
  s.frameworks = 'Foundation', 'UIKit', 'Metal', 'MetalKit'
  
  s.dependency 'React-Core'
  
  # Disable ARC for the entire module
  s.requires_arc = false
  
  s.xcconfig = {
    'OTHER_CFLAGS' => '$(inherited) -DGGML_USE_METAL',
    'COMPILER_INDEX_STORE_ENABLE' => 'NO'
  }
end 
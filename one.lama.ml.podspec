Pod::Spec.new do |s|
  s.name         = 'one.lama.ml'
  s.version      = '0.1.0'
  s.summary      = 'MLX integration for Lama'
  s.homepage     = 'http://example.com'
  s.license      = { :type => 'MIT' }
  s.authors      = { 'Your Name' => 'your@email.com' }
  s.platform     = :ios, '16.0'
  s.source       = { :git => 'https://github.com/example/one.lama.ml.git', :tag => s.version }
  
  s.source_files = 'ios/OneLamaML/**/*.{h,m,swift}'
  
  # Add MLX as a dependency
  s.dependency 'React-Core'
  s.dependency 'mlx-swift', :git => 'https://github.com/ml-explore/mlx-swift.git', :tag => 'v0.1.0'
  
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_VERSION' => '5.9',
    'OTHER_SWIFT_FLAGS' => '-import-objc-header $(PODS_TARGET_SRCROOT)/ios/OneLamaML/OneLamaML-Bridging-Header.h'
  }
end 
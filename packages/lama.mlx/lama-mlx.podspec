require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# Minimal podspec stub for React Native autolinking
# All native code is added to main app target via withMLX Expo config plugin
# This stub ensures the module is recognized by autolinking without CocoaPods conflicts
Pod::Spec.new do |s|
  s.name         = "lama-mlx"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = "https://github.com/lama-app/lama"
  s.license      = package["license"]
  s.authors      = { "lama.one Team" => "team@lama.one" }

  s.platforms    = { :ios => "15.0" }
  s.source       = { :git => "https://github.com/lama-app/lama.git", :tag => "#{s.version}" }

  # Include Objective-C++ TurboModule adapter for React Native autolinking
  # Swift files added to main target via Expo plugin (for MLX/SPM access)
  s.source_files = "ios/**/*.{h,m,mm}"

  # React Native dependency for autolinking
  s.dependency "React-Core"

  # Minimal config
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'NO'
  }
end

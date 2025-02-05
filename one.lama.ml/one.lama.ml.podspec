require 'json'

# Load React Native dependency helpers
require File.join(File.dirname(`node --print "require.resolve('react-native/package.json')"`), "scripts/react_native_pods")

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name         = package['name']
  s.version      = package['version']
  s.summary      = package['description'] || 'MLX integration for React Native'
  s.homepage     = package['homepage']
  s.license      = package['license']
  s.authors      = package['author']
  s.platforms    = { :ios => "16.0" }
  s.source       = { :git => package['repository']['url'], :tag => "#{s.version}" }

  s.source_files = "ios/**/*.{h,m,mm,swift}"
  s.preserve_paths = "ios/**/*", "vendor/**/*"
  
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'ENABLE_BITCODE' => 'NO',
    'SWIFT_OPTIMIZATION_LEVEL' => '-O',
    'OTHER_LDFLAGS' => '$(inherited) -ObjC',
    'OTHER_CFLAGS' => '-DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1',
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++17',
    'IPHONEOS_DEPLOYMENT_TARGET' => '16.0',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => 'IOS_16_OR_LATER',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) USE_METAL=1',
    'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'i386',
    'VALID_ARCHS' => 'arm64 arm64e',
    'SWIFT_VERSION' => '5.9',
    'HEADER_SEARCH_PATHS' => '$(inherited) "$(PODS_ROOT)/Headers/Public/React-Core" "${PODS_CONFIGURATION_BUILD_DIR}/MLX/MLX.framework/Headers" "${PODS_CONFIGURATION_BUILD_DIR}/MLXNN/MLXNN.framework/Headers"',
    'FRAMEWORK_SEARCH_PATHS' => '$(inherited) "${PODS_CONFIGURATION_BUILD_DIR}/MLX" "${PODS_CONFIGURATION_BUILD_DIR}/MLXNN"'
  }

  s.user_target_xcconfig = {
    'HEADER_SEARCH_PATHS' => '"$(PODS_ROOT)/Headers/Public/React-Core"',
    'EXCLUDED_ARCHS[sdk=iphonesimulator*]' => 'i386',
    'VALID_ARCHS' => 'arm64 arm64e'
  }

  install_modules_dependencies(s)

  s.dependency "React-Core"
  s.dependency "React"
  
  s.swift_version = "5.9"
  s.static_framework = true
  s.module_name = "OneLamaML"

  # Build MLX through SPM
  s.prepare_command = <<-CMD
    cd ios
    if [ ! -d "../vendor/mlx-swift" ]; then
      echo "MLX Swift package not found, cloning..."
      mkdir -p ../vendor
      git clone --depth 1 --branch 0.21.2 https://github.com/ml-explore/mlx-swift.git ../vendor/mlx-swift
    fi
    swift package resolve
  CMD
end 
require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

base_ld_flags = "-framework Accelerate -framework Foundation -framework Metal -framework MetalKit"
base_compiler_flags = "-fno-objc-arc -DLM_GGML_USE_CPU -DLM_GGML_USE_ACCELERATE -Wno-shorten-64-to-32 -DRNLLAMA_BUILD_FROM_SOURCE"

if ENV["RNLLAMA_DISABLE_METAL"] != "1" then
  base_compiler_flags += " -DLM_GGML_USE_METAL -DLM_GGML_METAL_USE_BF16" # -DLM_GGML_METAL_NDEBUG
end

# Use base_optimizer_flags = "" for debug builds
# base_optimizer_flags = ""
base_optimizer_flags = "-O3 -DNDEBUG"

Pod::Spec.new do |s|
  s.name         = "llama.rn"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = package["homepage"]
  s.license      = package["license"]
  s.authors      = package["author"]

  s.platforms    = { :ios => "15.1", :tvos => "15.1" }
  s.source       = { :git => "https://github.com/juergengeck/llama.rn.git", :tag => "#{s.version}" }

  # Explicitly define source files to avoid conflicts
  s.source_files = "./*.{h,m,mm}", "./cpp/**/*.{cpp,c,m,mm}", "./cpp/*.h", "./cpp/amx/*.h"
  s.private_header_files = "./cpp/amx/common.h" # Mark the amx/common.h as private to avoid conflict
  s.resources = "./cpp/**/*.{metallib}"
  s.vendored_frameworks = [] # Explicitly exclude the xcframework

  s.dependency "React-Core"
  s.dependency "React-callinvoker"

  s.compiler_flags = base_compiler_flags
  s.pod_target_xcconfig = {
    "OTHER_LDFLAGS" => base_ld_flags,
    "OTHER_CFLAGS" => base_optimizer_flags,
    "OTHER_CPLUSPLUSFLAGS" => base_optimizer_flags + " -std=c++17",
    "HEADER_SEARCH_PATHS" => "$(PODS_TARGET_SRCROOT)/cpp \"$(PODS_TARGET_SRCROOT)/ReactCommon\" \"$(PODS_TARGET_SRCROOT)\" \"$(PODS_ROOT)/boost\" \"$(PODS_ROOT)/boost-for-react-native\" \"$(PODS_ROOT)/DoubleConversion\" \"$(PODS_ROOT)/Headers/Private/React-Core\" "
  }

  # Don't install the dependencies when we run `pod install` in the old architecture.
  if ENV['RCT_NEW_ARCH_ENABLED'] == '1' then
    install_modules_dependencies(s)
  end
end

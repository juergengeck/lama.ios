#!/bin/bash

# fix-llama-headers.sh
# Script to fix header issues in llama.rn XCFramework after pod install
# This resolves issues with duplicate iOS/tvOS headers and ARC support
# Optimized for Apple Silicon (M1/M2/M3) Macs

echo "Running llama.rn XCFramework header fix script..."

# Set script to exit on any error
set -e

# Identify project paths
PROJECT_ROOT=$(pwd | sed 's/ios.*//g')
LLAMARN_PATH="${PROJECT_ROOT}/node_modules/llama.rn"
XCFRAMEWORK_PATH="${LLAMARN_PATH}/ios/rnllama.xcframework"
INFO_PLIST="${XCFRAMEWORK_PATH}/Info.plist"

echo "Project root: ${PROJECT_ROOT}"
echo "llama.rn path: ${LLAMARN_PATH}"
echo "XCFramework path: ${XCFRAMEWORK_PATH}"

# Detect if running on Apple Silicon
IS_APPLE_SILICON=0
if [ "$(uname -m)" = "arm64" ]; then
  IS_APPLE_SILICON=1
  echo "✓ Detected Apple Silicon Mac (arm64)"
else
  echo "✓ Detected Intel Mac (x86_64)"
fi

# Check if the XCFramework exists
if [ ! -d "${XCFRAMEWORK_PATH}" ]; then
  echo "Error: XCFramework not found at ${XCFRAMEWORK_PATH}"
  exit 1
fi

# Fix 1: Clean up Info.plist to remove tvOS entries
if [ -f "${INFO_PLIST}" ]; then
  echo "Fixing Info.plist..."
  
  # Make a backup of the Info.plist
  cp "${INFO_PLIST}" "${INFO_PLIST}.backup"
  
  # Remove tvOS entries from the plist
  if grep -q -i "tvos" "${INFO_PLIST}" 2>/dev/null; then
    echo "Found tvOS entries in Info.plist, removing them..."
    # Use plutil to convert to XML, grep to exclude tvOS entries, and convert back
    plutil -convert xml1 "${INFO_PLIST}"
    TEMP_PLIST="${INFO_PLIST}.tmp"
    cat "${INFO_PLIST}" | grep -v -i "tvos" > "${TEMP_PLIST}"
    mv "${TEMP_PLIST}" "${INFO_PLIST}"
    plutil -convert binary1 "${INFO_PLIST}"
    echo "✓ Removed tvOS entries from Info.plist"
  else
    echo "✓ No tvOS entries found in Info.plist"
  fi
else
  echo "Warning: Info.plist not found at ${INFO_PLIST}"
fi

# Fix 2: Create symbolic links for incorrectly nested paths
echo "Setting up symbolic links for nested frameworks..."

# iOS device framework path
IOS_FRAMEWORK_PATH="${XCFRAMEWORK_PATH}/ios-arm64/rnllama.framework"
IOS_NESTED_PATH="${XCFRAMEWORK_PATH}/ios-arm64/ios-arm64/rnllama.framework"

# iOS simulator framework path
IOS_SIM_FRAMEWORK_PATH="${XCFRAMEWORK_PATH}/ios-arm64_x86_64-simulator/rnllama.framework"
IOS_SIM_NESTED_PATH="${XCFRAMEWORK_PATH}/ios-arm64_x86_64-simulator/ios-arm64_x86_64-simulator/rnllama.framework"

# Create directory and symlink for iOS device
if [ -d "${IOS_FRAMEWORK_PATH}" ] && [ ! -d "${IOS_NESTED_PATH}" ]; then
  mkdir -p "${XCFRAMEWORK_PATH}/ios-arm64/ios-arm64"
  ln -sf "../rnllama.framework" "${IOS_NESTED_PATH}"
  echo "✓ Created symlink for nested iOS device framework"
fi

# Create directory and symlink for iOS simulator
if [ -d "${IOS_SIM_FRAMEWORK_PATH}" ] && [ ! -d "${IOS_SIM_NESTED_PATH}" ]; then
  mkdir -p "${XCFRAMEWORK_PATH}/ios-arm64_x86_64-simulator/ios-arm64_x86_64-simulator"
  ln -sf "../rnllama.framework" "${IOS_SIM_NESTED_PATH}"
  echo "✓ Created symlink for nested iOS simulator framework"
fi

# Fix 3: Update podspec to fix syntax and ensure proper settings
PODSPEC_PATH="${LLAMARN_PATH}/llama-rn.podspec"
if [ ! -f "${PODSPEC_PATH}" ]; then
  PODSPEC_PATH="${LLAMARN_PATH}/llama.rn.podspec"
fi

if [ -f "${PODSPEC_PATH}" ]; then
  echo "Updating podspec at ${PODSPEC_PATH}..."
  
  # Make a backup of the podspec
  cp "${PODSPEC_PATH}" "${PODSPEC_PATH}.backup"
  
  # Fix the syntax of the podspec file
  TMP_PODSPEC="${PODSPEC_PATH}.tmp"
  
  # Create a new podspec file with correct syntax
  cat > "${TMP_PODSPEC}" << EOF
require 'json'
package = JSON.parse(File.read(File.join(__dir__, '../..' , 'package.json')))
Pod::Spec.new do |s|
  s.name         = "llama-rn"
  s.version      = "0.5.8"
  s.summary      = "React Native wrapper for llama.cpp"
  s.homepage     = "https://github.com/mybigday/llama.rn"
  s.license      = "MIT"
  s.authors      = { "mybigday" => "mybigday@example.com" }
  s.source       = { :git => "https://github.com/mybigday/llama.rn.git", :tag => "v#{s.version}" }
  s.source_files = "ios/*.{h,m,mm}"
  s.dependency 'React-Core'
  s.vendored_frameworks = "ios/rnllama.xcframework"
  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => [
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64/rnllama.framework/Headers",
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64_x86_64-simulator/rnllama.framework/Headers",
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64/rnllama.framework",
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64_x86_64-simulator/rnllama.framework"
    ].join(" "),
    "DEFINES_MODULE" => "YES",
    "CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES" => "YES",
    "OTHER_LDFLAGS" => "-ObjC"
  }
  s.platforms    = { :ios => "13.0" }
  s.requires_arc = true
end
EOF

  # Replace the original podspec with our corrected version
  mv "${TMP_PODSPEC}" "${PODSPEC_PATH}"
  echo "✓ Fixed podspec syntax and updated settings"
else
  echo "Warning: Podspec not found at ${PODSPEC_PATH}"
fi

# Create success marker file so we don't run this script unnecessarily
touch "${XCFRAMEWORK_PATH}/.headers_fixed"

echo "✅ llama.rn XCFramework header fix complete"
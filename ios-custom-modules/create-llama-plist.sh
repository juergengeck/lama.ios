#!/bin/bash

# create-llama-plist.sh
# Script to create a clean Info.plist file for llama.rn XCFramework

echo "Creating clean Info.plist for llama.rn XCFramework..."

# Set script to exit on any error
set -e

# Identify project paths
PROJECT_ROOT=$(pwd)
LLAMARN_PATH="${PROJECT_ROOT}/node_modules/llama.rn"
XCFRAMEWORK_PATH="${LLAMARN_PATH}/ios/rnllama.xcframework"
INFO_PLIST="${XCFRAMEWORK_PATH}/Info.plist"

echo "Project root: ${PROJECT_ROOT}"
echo "llama.rn path: ${LLAMARN_PATH}"
echo "XCFramework path: ${XCFRAMEWORK_PATH}"

# Check if the XCFramework exists
if [ ! -d "${XCFRAMEWORK_PATH}" ]; then
  echo "Error: XCFramework not found at ${XCFRAMEWORK_PATH}"
  exit 1
fi

# Create a backup of the existing Info.plist if it exists
if [ -f "${INFO_PLIST}" ]; then
  echo "Backing up existing Info.plist..."
  cp "${INFO_PLIST}" "${INFO_PLIST}.corrupted.bak"
fi

# Create a new clean iOS-only plist
echo "Creating new iOS-only Info.plist..."

# Check which iOS framework directories exist
IOS_DEVICE_DIR="${XCFRAMEWORK_PATH}/ios-arm64"
IOS_SIMULATOR_DIR="${XCFRAMEWORK_PATH}/ios-arm64_x86_64-simulator"

IOS_DEVICE_EXISTS=0
IOS_SIMULATOR_EXISTS=0

if [ -d "${IOS_DEVICE_DIR}" ]; then
  IOS_DEVICE_EXISTS=1
  echo "Found iOS device framework at ${IOS_DEVICE_DIR}"
fi

if [ -d "${IOS_SIMULATOR_DIR}" ]; then
  IOS_SIMULATOR_EXISTS=1
  echo "Found iOS simulator framework at ${IOS_SIMULATOR_DIR}"
fi

# Create a new plist file with only iOS entries
cat > "${INFO_PLIST}" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>AvailableLibraries</key>
	<array>
EOF

# Add iOS device library if it exists
if [ $IOS_DEVICE_EXISTS -eq 1 ]; then
  cat >> "${INFO_PLIST}" << EOF
		<dict>
			<key>LibraryIdentifier</key>
			<string>ios-arm64</string>
			<key>LibraryPath</key>
			<string>rnllama.framework</string>
			<key>SupportedArchitectures</key>
			<array>
				<string>arm64</string>
			</array>
			<key>SupportedPlatform</key>
			<string>ios</string>
		</dict>
EOF
fi

# Add iOS simulator library if it exists
if [ $IOS_SIMULATOR_EXISTS -eq 1 ]; then
  cat >> "${INFO_PLIST}" << EOF
		<dict>
			<key>LibraryIdentifier</key>
			<string>ios-arm64_x86_64-simulator</string>
			<key>LibraryPath</key>
			<string>rnllama.framework</string>
			<key>SupportedArchitectures</key>
			<array>
				<string>arm64</string>
				<string>x86_64</string>
			</array>
			<key>SupportedPlatform</key>
			<string>ios</string>
			<key>SupportedPlatformVariant</key>
			<string>simulator</string>
		</dict>
EOF
fi

# Add closing tags
cat >> "${INFO_PLIST}" << EOF
	</array>
	<key>CFBundlePackageType</key>
	<string>XFWK</string>
	<key>XCFrameworkFormatVersion</key>
	<string>1.0</string>
</dict>
</plist>
EOF

# Keep the plist in XML format - don't convert to binary
echo "✅ Created clean iOS-only Info.plist in XML format"

# Remove tvOS directories from the XCFramework if they exist
echo "Removing any tvOS directories from XCFramework..."
find "${XCFRAMEWORK_PATH}" -type d -name "*tvos*" -exec rm -rf {} \; 2>/dev/null || true
echo "✓ Removed tvOS directories"

# Update podspec file with iOS-only settings
PODSPEC_PATH="${LLAMARN_PATH}/llama.rn.podspec"
if [ -f "${PODSPEC_PATH}" ]; then
  echo "Updating podspec at ${PODSPEC_PATH}..."
  
  # Make a backup of the podspec
  cp "${PODSPEC_PATH}" "${PODSPEC_PATH}.backup"
  
  # Create an updated podspec file with iOS-only settings
  TMP_PODSPEC="${PODSPEC_PATH}.tmp"
  
  cat > "${TMP_PODSPEC}" << 'EOF'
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
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64_x86_64-simulator/rnllama.framework/Headers"
    ].join(" "),
    "DEFINES_MODULE" => "YES",
    "CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES" => "YES",
    "OTHER_LDFLAGS" => "-ObjC"
  }
  # Disable ARC for this module as it uses manual memory management
  s.compiler_flags = '-fno-objc-arc'
  s.platforms    = { :ios => "13.0" }
  s.requires_arc = false  # Explicitly disable ARC
end
EOF

  # Replace the original podspec with our updated version
  mv "${TMP_PODSPEC}" "${PODSPEC_PATH}"
  echo "✓ Updated podspec with iOS-only settings and disabled ARC"
else
  echo "Warning: Podspec not found at ${PODSPEC_PATH}, checking alternate location..."
  
  # Try alternate podspec filename
  PODSPEC_PATH="${LLAMARN_PATH}/llama-rn.podspec"
  if [ -f "${PODSPEC_PATH}" ]; then
    echo "Found alternate podspec at ${PODSPEC_PATH}, updating..."
    
    # Make a backup of the podspec
    cp "${PODSPEC_PATH}" "${PODSPEC_PATH}.backup"
    
    # Create an updated podspec file with iOS-only settings
    TMP_PODSPEC="${PODSPEC_PATH}.tmp"
    
    cat > "${TMP_PODSPEC}" << 'EOF'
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
      "$(PODS_TARGET_SRCROOT)/ios/rnllama.xcframework/ios-arm64_x86_64-simulator/rnllama.framework/Headers"
    ].join(" "),
    "DEFINES_MODULE" => "YES",
    "CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES" => "YES",
    "OTHER_LDFLAGS" => "-ObjC"
  }
  # Disable ARC for this module as it uses manual memory management
  s.compiler_flags = '-fno-objc-arc'
  s.platforms    = { :ios => "13.0" }
  s.requires_arc = false  # Explicitly disable ARC
end
EOF

    # Replace the original podspec with our updated version
    mv "${TMP_PODSPEC}" "${PODSPEC_PATH}"
    echo "✓ Updated alternate podspec with iOS-only settings and disabled ARC"
  else
    echo "Warning: No podspec found in llama.rn directory"
  fi
fi

echo "⚠️  Important: After running this script, you need to rebuild the app to apply the changes."
echo "Try running these commands in sequence:"
echo "  cd ios"
echo "  pod deintegrate"
echo "  pod install --repo-update"
echo "  cd .."
echo "  npx expo run:ios" 
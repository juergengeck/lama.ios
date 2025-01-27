#!/usr/bin/env bash
# Generate Expo modules configuration before building
set -eo pipefail

# Use node from PATH
NODE_BINARY=$(command -v node)
if [[ -z "$NODE_BINARY" ]]; then
    echo "error: Could not find node in PATH" >&2
    exit 1
fi

echo "Using Node.js at: ${NODE_BINARY}"

# Set paths relative to script location
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$SCRIPT_DIR/.."
IOS_DIR="$PROJECT_ROOT/ios"
PODS_DIR="$IOS_DIR/Pods"

# Ensure required directories exist
if [[ ! -d "$PODS_DIR" ]]; then
    echo "error: Pods directory not found. Run 'pod install' first." >&2
    exit 1
fi

TARGET_FILE="$PODS_DIR/Target Support Files/Pods-lamaone/ExpoModulesProvider.swift"
ENTITLEMENTS_FILE="$IOS_DIR/lamaone/lamaone.entitlements"

echo "Generating Expo modules configuration..."
"$NODE_BINARY" \
  --no-warnings \
  --eval "require(require.resolve('expo-modules-autolinking', { paths: [require.resolve('expo/package.json')] }))(process.argv.slice(1))" \
  generate-modules-provider \
  --target "$TARGET_FILE" \
  --entitlement "$ENTITLEMENTS_FILE" \
  --platform "apple" \
  --packages "expo" "expo-asset" "expo-background-fetch" "expo-camera" "expo-clipboard" "expo-constants" "expo-crypto" "expo-document-picker" "expo-file-system" "expo-font" "expo-haptics" "expo-image-manipulator" "expo-image-picker" "expo-keep-awake" "expo-linear-gradient" "expo-linking" "expo-localization" "expo-router" "expo-screen-orientation" "expo-secure-store" "expo-sharing" "expo-splash-screen" "expo-system-ui"

echo "Successfully generated Expo modules configuration at: $TARGET_FILE" 
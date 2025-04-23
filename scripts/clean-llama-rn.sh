#!/bin/bash

# clean-llama-rn.sh - Cleanup and setup script for llama.rn integration
# This script cleans up the React Native cache and rebuilds the project to ensure llama.rn is properly integrated

set -e # Exit on error

echo "🧹 Cleaning up React Native cache and rebuilding for llama.rn integration..."

# 1. Remove React Native cache
echo "Removing React Native cache..."
rm -rf $TMPDIR/metro-* || true
rm -rf $TMPDIR/react-* || true
rm -rf $TMPDIR/haste-* || true

# 2. Remove Pods
echo "Removing Pods directory..."
rm -rf ios/Pods || true

# 3. Clear derived data
echo "Clearing Xcode derived data..."
rm -rf ~/Library/Developer/Xcode/DerivedData/*-lamaone || true

# 4. Verify llama.rn package
echo "Verifying llama.rn package..."
if [ -d "node_modules/llama.rn" ]; then
  echo "✅ llama.rn package found"
else
  echo "❌ llama.rn package not found. Installing..."
  npm install llama.rn
fi

# 5. Verify llama.rn XCFramework
echo "Verifying llama.rn XCFramework..."
if [ -d "node_modules/llama.rn/ios/rnllama.xcframework" ]; then
  echo "✅ llama.rn XCFramework found"
else
  echo "❌ llama.rn XCFramework not found. Please check npm package."
fi

# 6. Reinstall pods
echo "Reinstalling pods..."
cd ios && pod install && cd ..

echo "🚀 Setup completed!"
echo "Next steps:"
echo "1. Run 'npx expo prebuild'"
echo "2. Run 'npx expo run:ios' to build and run the app" 
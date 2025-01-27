#!/bin/bash

# Exit on error
set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_ROOT="$SCRIPT_DIR/../.."
MODULE_DIR="$PROJECT_ROOT/modules/expo-fullmoon"
BUILD_DIR="$MODULE_DIR/build"

echo "Building expo-fullmoon module..."

# Clean previous build
if [ -d "$BUILD_DIR" ]; then
  rm -rf "$BUILD_DIR"
fi

# Create build directory
mkdir -p "$BUILD_DIR"

# Build TypeScript directly without watch mode
cd "$MODULE_DIR"
npm run build:direct

# Copy package files
cp package.json "$BUILD_DIR/"
cp README.md "$BUILD_DIR/" 2>/dev/null || :
cp LICENSE "$BUILD_DIR/" 2>/dev/null || :

# Copy native files
mkdir -p "$BUILD_DIR/ios"
cp -r ios/* "$BUILD_DIR/ios/"

# Copy source files
mkdir -p "$BUILD_DIR/src"
cp -r src/*.d.ts "$BUILD_DIR/src/" 2>/dev/null || :
cp src/index.ts "$BUILD_DIR/src/"

# Copy headers to the correct location
mkdir -p "$BUILD_DIR/ios/ExpoFullmoon"
cp Sources/ExpoFullmoon.h "$BUILD_DIR/ios/ExpoFullmoon/"
cp Sources/ExpoFullmoonModule.h "$BUILD_DIR/ios/ExpoFullmoon/"

echo "expo-fullmoon module build completed successfully" 
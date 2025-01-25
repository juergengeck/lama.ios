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

# Build TypeScript
cd "$MODULE_DIR"
npm run build

# Copy package files
cp package.json "$BUILD_DIR/"
cp README.md "$BUILD_DIR/" 2>/dev/null || :
cp LICENSE "$BUILD_DIR/" 2>/dev/null || :
cp tsconfig.json "$BUILD_DIR/" 2>/dev/null || :

# Copy native files
mkdir -p "$BUILD_DIR/ios"
cp -r ios/* "$BUILD_DIR/ios/"

echo "expo-fullmoon module build completed successfully" 
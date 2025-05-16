#!/bin/bash

# Script to copy core UDP compatibility headers for React Native 0.79+
# This script is typically called by an Expo plugin (e.g., withUdpCompatibilityFix.js)

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" &> /dev/null && pwd )"
echo "Raw script dir: $SCRIPT_DIR"

# Fix path calculation to ensure we're using the correct project root
if [[ "$SCRIPT_DIR" == *"/ios-custom-modules" ]]; then
  # Direct path to ios-custom-modules - extract project root
  PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
else
# Find project root by looking for a package.json file
# This handles cases where the script is executed from various locations
 PROJECT_DIR=$(cd "$SCRIPT_DIR"; while [[ ! -f "package.json" ]] && [[ "$PWD" != "/" ]]; do cd ..; done; pwd)
  
  if [[ ! -f "$PROJECT_DIR/package.json" ]]; then
    # Fallback if we can't find package.json
    if [[ -d "./ios-custom-modules" ]]; then
      # Assume current directory is project root
      SCRIPT_DIR="$(pwd)/ios-custom-modules"
      PROJECT_DIR="$(pwd)"
    elif [[ "$SCRIPT_DIR" == *"/lama/"* ]]; then
      # Extract lama project root from script dir path
      PROJECT_DIR=$(echo "$SCRIPT_DIR" | sed 's|\(.*lama\).*|\1|')
      SCRIPT_DIR="$PROJECT_DIR/ios-custom-modules"
    else
      echo "Error: Cannot determine project root directory."
      exit 1
    fi
  fi
fi

IOS_DIR="$PROJECT_DIR/ios"
PREFIX_HEADERS_DIR="$IOS_DIR/prefix-headers"

echo "Calculated paths:"
echo "  SCRIPT_DIR: $SCRIPT_DIR"
echo "  PROJECT_DIR: $PROJECT_DIR"
echo "  IOS_DIR: $IOS_DIR"
echo "  PREFIX_HEADERS_DIR: $PREFIX_HEADERS_DIR"

# Create prefix-headers directory if it doesn't exist
echo "Ensuring $PREFIX_HEADERS_DIR exists..."
mkdir -p "$PREFIX_HEADERS_DIR" || {
  echo "Failed to create $PREFIX_HEADERS_DIR"
  exit 1
}

# Source paths for headers
SOURCE_UDP_MODULE_HEADERS_DIR="$SCRIPT_DIR/UDPModule"

# Copy UDPRCTCompat.h to prefix-headers directory
echo "Copying UDPRCTCompat.h from $SOURCE_UDP_MODULE_HEADERS_DIR to $PREFIX_HEADERS_DIR..."
if [ -f "$SOURCE_UDP_MODULE_HEADERS_DIR/UDPRCTCompat.h" ]; then
  cp "$SOURCE_UDP_MODULE_HEADERS_DIR/UDPRCTCompat.h" "$PREFIX_HEADERS_DIR/" || {
    echo "Failed to copy UDPRCTCompat.h to $PREFIX_HEADERS_DIR"
    exit 1
  }
  echo "✅ Copied UDPRCTCompat.h to $PREFIX_HEADERS_DIR"
else
  echo "Error: Source file $SOURCE_UDP_MODULE_HEADERS_DIR/UDPRCTCompat.h not found."
  exit 1
fi

# Create PCH file if it doesn't exist yet
COMMON_COMPAT_PCH="$PREFIX_HEADERS_DIR/CommonCompat-prefix.pch"
if [ ! -f "$COMMON_COMPAT_PCH" ]; then
  echo "Creating CommonCompat-prefix.pch..."
  cat > "$COMMON_COMPAT_PCH" << EOF
// CommonCompat-prefix.pch
// Prefix header for common compatibility requirements.
// Created by setup-udp-core-headers.sh

#ifndef CommonCompat_prefix_pch
#define CommonCompat_prefix_pch

// Import our custom RCT compatibility header to fix RCT_DEPRECATED
#import "UDPRCTCompat.h" 
// This UDPRCTCompat.h should ideally only define UDP_ prefixed macros
// and not interfere with React Native's own RCT_DEPRECATED handling via modules.

// Standard C++ headers (can be useful for C++ modules)
#ifdef __cplusplus
#include <functional>
#include <cassert>
#include <memory>
#include <vector>
#include <string>
#endif

#endif /* CommonCompat_prefix_pch */
EOF
  echo "✅ Created CommonCompat-prefix.pch at $COMMON_COMPAT_PCH"
else
  echo "✅ CommonCompat-prefix.pch already exists at $COMMON_COMPAT_PCH"
fi

echo "✅ Core UDP compatibility headers setup complete (setup-udp-core-headers.sh)"
exit 0 
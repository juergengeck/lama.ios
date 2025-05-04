#!/bin/bash

# Script to fix C++ header imports in the generated iOS project
# This ensures that standard C++ headers are properly included before
# any React Native headers that might use them.

set -e

# Check if iOS directory exists
if [ ! -d "ios" ]; then
  echo "iOS directory not found!"
  exit 1
fi

# Directory containing UDPModule files
UDP_MODULE_DIR="ios/UDPModule"

if [ ! -d "$UDP_MODULE_DIR" ]; then
  echo "UDPModule directory not found at $UDP_MODULE_DIR"
  exit 1
fi

echo "Fixing C++ header imports in UDPModule..."

# Function to ensure a file has C++ standard headers
fix_headers() {
  local file="$1"
  local tmp_file="$file.tmp"
  
  if [ ! -f "$file" ]; then
    echo "File not found: $file"
    return 1
  fi
  
  # Check if file already has our standard headers marker
  if grep -q "// C++ standard headers" "$file"; then
    echo "File already has standard headers: $file"
    return 0
  fi
  
  # Create header block to insert
  local std_headers='// C++ standard headers - added by fix-cpp-headers.sh
#include <string>
#include <memory>
#include <tuple>
#include <vector>
#include <unordered_map>
#include <functional>
#include <utility>
#include <algorithm>
#include <array>
#include <type_traits>
'
  
  # Insert headers after the first comment block or at the beginning
  awk -v headers="$std_headers" '
    BEGIN { added = 0; in_comment = 0; }
    /^\/\*/ { in_comment = 1; print; next; }
    /\*\/$/ && in_comment { in_comment = 0; print; if (!added) { print ""; print headers; added = 1; }; next; }
    !added && !in_comment && NR > 15 { print ""; print headers; added = 1; }
    { print; }
  ' "$file" > "$tmp_file"
  
  # Replace original file with fixed version
  mv "$tmp_file" "$file"
  echo "Fixed headers in $file"
}

# Files to fix
fix_headers "$UDP_MODULE_DIR/UDPModuleTurboModuleProvider.mm"
fix_headers "$UDP_MODULE_DIR/UDPModulePackage.mm"

echo "C++ header fixes completed!" 
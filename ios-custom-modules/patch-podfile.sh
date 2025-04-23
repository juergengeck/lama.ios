#!/bin/bash

# Script to fix the Podfile after prebuild to remove duplicate entries
# and ensure our custom modules use the right paths

# Set up error handling
set -e

PODFILE="ios/Podfile"

if [ ! -f "$PODFILE" ]; then
  echo "Error: Podfile not found at $PODFILE"
  exit 1
fi

# Check if this Podfile has already been patched
if grep -q "# Patched by patch-podfile.sh" "$PODFILE"; then
  echo "Podfile already patched, skipping"
  exit 0
fi

echo "Patching Podfile to remove duplicates and fix paths..."

# Create a backup of the original Podfile
cp "$PODFILE" "${PODFILE}.backup"

# Remove any reference to llama-rn
sed -i '' '/pod ["\x27]llama-rn["\x27]/d' "$PODFILE"
sed -i '' '/Adding extra pod - llama-rn/d' "$PODFILE"

# First, remove all existing module entries to avoid duplicates
# This handles both relative and absolute paths
sed -i '' '/pod ["\x27]UDPDirectModule["\x27]/d' "$PODFILE"
sed -i '' '/pod ["\x27]UDPModule["\x27]/d' "$PODFILE"
sed -i '' '/pod ["\x27]LlamaRNModule["\x27]/d' "$PODFILE"

# Remove comment lines referencing the modules
sed -i '' '/Add the UDPDirectModule/d' "$PODFILE"
sed -i '' '/Add the UDPModule/d' "$PODFILE"
sed -i '' '/Add the LlamaRNModule/d' "$PODFILE"

# Add a marker to indicate this file has been patched
echo "# Patched by patch-podfile.sh" >> "$PODFILE"

echo "Podfile patched successfully" 
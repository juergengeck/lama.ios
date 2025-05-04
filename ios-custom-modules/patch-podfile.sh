#!/bin/bash

# Script to fix the Podfile after prebuild to ensure standard llama.rn is used
# and our custom UDP modules use the right paths

# Set up error handling
set -e

PODFILE="ios/Podfile"

if [ ! -f "$PODFILE" ]; then
  echo "Error: Podfile not found at $PODFILE"
  exit 1
fi

# Check if this Podfile has already been patched
if grep -q "# Patched by patch-podfile.sh for standard llama.rn" "$PODFILE"; then
  echo "Podfile already patched, skipping"
  exit 0
fi

echo "Patching Podfile to switch to standard llama.rn module..."

# Create a backup of the original Podfile
cp "$PODFILE" "${PODFILE}.backup"

# Remove any references to our custom LlamaRNModule
sed -i '' '/pod ["\x27]LlamaRNModule["\x27]/d' "$PODFILE"
sed -i '' '/Add the LlamaRNModule/d' "$PODFILE"

# Remove any code that filters out llama-rn
sed -i '' '/config\[:packages\]\.reject!.*llama\.rn/d' "$PODFILE"
sed -i '' '/installer\.pod_targets\.reject!.*llama-rn/d' "$PODFILE"
sed -i '' '/Filter out llama\.rn/d' "$PODFILE"
sed -i '' '/Remove any llama-rn entries/d' "$PODFILE"

# First, remove all existing UDP module entries to avoid duplicates
# This handles both relative and absolute paths
sed -i '' '/pod ["\x27]UDPDirectModule["\x27]/d' "$PODFILE"
sed -i '' '/pod ["\x27]UDPModule["\x27]/d' "$PODFILE"

# Remove comment lines referencing the modules
sed -i '' '/Add the UDPDirectModule/d' "$PODFILE"
sed -i '' '/Add the UDPModule/d' "$PODFILE"

# Insert custom UDP modules into the target block - after use_frameworks! but before use_react_native!
# Find the line where use_frameworks! appears
USE_FRAMEWORKS_LINE=$(grep -n "use_frameworks!" "$PODFILE" | tail -1 | cut -d':' -f1)

if [ -z "$USE_FRAMEWORKS_LINE" ]; then
  # If no use_frameworks! line found, find the config line instead
  USE_FRAMEWORKS_LINE=$(grep -n "config = use_native_modules" "$PODFILE" | tail -1 | cut -d':' -f1)
  
  if [ -z "$USE_FRAMEWORKS_LINE" ]; then
    echo "Warning: Could not find insertion point for UDP modules"
    # Fall back to adding after the target line
    USE_FRAMEWORKS_LINE=$(grep -n "target 'lamaone' do" "$PODFILE" | cut -d':' -f1)
  fi
fi

# Increment the line number to insert after this line
INSERT_LINE=$((USE_FRAMEWORKS_LINE + 1))

# Split the file at the insertion point
BEFORE=$(head -n "$INSERT_LINE" "$PODFILE")
AFTER=$(tail -n +$((INSERT_LINE + 1)) "$PODFILE")

# Create the new Podfile with the UDP modules in the right place
cat > "$PODFILE" << EOF
$BEFORE

  # Add the UDPDirectModule
  pod 'UDPDirectModule', :path => './UDPDirectModule'

  # Add the UDPModule
  pod 'UDPModule', :path => './UDPModule'
$AFTER
EOF

# Add header fix script to post_install section
# Find the post_install end line
POST_INSTALL_END=$(grep -n "end$" "$PODFILE" | tail -2 | head -1 | cut -d':' -f1)

if [ -n "$POST_INSTALL_END" ]; then
  # Insert before the post_install end
  sed -i '' "${POST_INSTALL_END}i\\
    # Fix llama-rn header issues with a simple bash script\\
    system('PODS_ROOT=\\\\\\"\\#{installer.sandbox.root}\\\\\\" ../scripts/fix-llama-rn-headers.sh')\\
  " "$PODFILE"
fi

# Add a marker to indicate this file has been patched
echo "" >> "$PODFILE"
echo "# Note: llama.rn podspec is already patched by setup-llama-rn.js" >> "$PODFILE"
echo "# to prevent duplicate header issues" >> "$PODFILE"
echo "# Patched by patch-podfile.sh for standard llama.rn" >> "$PODFILE"

# Now apply fixes to ExpoModulesProvider.swift and other files AFTER pod install
# (This will be called by package.json script)
echo "Applying module fixes for UDPModule and Expo modules..."
node "scripts/fix-udp-modules-build.js"

echo "Podfile patched successfully for standard llama.rn usage"

# AppDelegate is now copied by the setup-udp-modules.js script
# We don't need to call any additional scripts here
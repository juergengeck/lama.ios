#!/bin/bash

# This script safely runs prebuild commands, ignoring platform arguments that might be passed by EAS

echo "=== Running safe prebuild script ==="
echo "Arguments received: $@"

# Extract platform if provided
PLATFORM=""
for arg in "$@"; do
  if [[ $arg == "--platform" ]]; then
    PLATFORM_NEXT=true
  elif [[ $PLATFORM_NEXT == true ]]; then
    PLATFORM=$arg
    PLATFORM_NEXT=false
    echo "Platform detected: $PLATFORM"
  fi
done

# Run our setup modules script (platform-agnostic)
echo "Running setup-modules..."
npm run setup-modules

echo "=== Safe prebuild completed ==="
exit 0 
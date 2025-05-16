#!/bin/bash

# Script to clean up duplicate UDP module files between ios/ and ios-custom-modules/
echo "Cleaning up duplicate UDP module files..."

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." >/dev/null 2>&1 && pwd)"
IOS_DIR="$PROJECT_DIR/ios"
CUSTOM_MODULES_DIR="$PROJECT_DIR/ios-custom-modules"

echo "Project directory: $PROJECT_DIR"
echo "iOS directory: $IOS_DIR"
echo "Custom modules directory: $CUSTOM_MODULES_DIR"

# Function to check if a file exists in both directories
check_duplicate() {
  local file="$1"
  local ios_file="$IOS_DIR/UDPModule/$file"
  local custom_file="$CUSTOM_MODULES_DIR/UDPModule/$file"
  
  if [[ -f "$ios_file" && -f "$custom_file" ]]; then
    echo "Found duplicate file: $file"
    return 0
  else
    return 1
  fi
}

# Function to remove iOS version of duplicate file
remove_ios_duplicate() {
  local file="$1"
  local ios_file="$IOS_DIR/UDPModule/$file"
  
  if [[ -f "$ios_file" ]]; then
    echo "Removing duplicate from iOS directory: $file"
    rm "$ios_file"
  fi
}

# Make sure UDPModule directory exists in iOS directory
if [[ ! -d "$IOS_DIR/UDPModule" ]]; then
  echo "UDPModule directory not found in iOS directory, creating it"
  mkdir -p "$IOS_DIR/UDPModule"
fi

# Make sure UDPModule directory exists in custom modules directory
if [[ ! -d "$CUSTOM_MODULES_DIR/UDPModule" ]]; then
  echo "UDPModule directory not found in custom modules directory, something is wrong!"
  exit 1
fi

# Copy our cleaned-up files from ios-custom-modules to ios (including subdirectories)
echo "Copying cleaned-up UDP module files from custom modules to iOS directory..."
find "$CUSTOM_MODULES_DIR/UDPModule" -type f | while read file; do
  # Get relative path from CUSTOM_MODULES_DIR/UDPModule
  rel_path="${file#$CUSTOM_MODULES_DIR/UDPModule/}"
  
  # Check if file is directly in UDPModule dir (no subdirectories)
  if [[ "$rel_path" != */* ]]; then
    # Original behavior for files directly in UDPModule
    if check_duplicate "$rel_path"; then
      remove_ios_duplicate "$rel_path"
    fi
    cp "$file" "$IOS_DIR/UDPModule/"
    echo "Copied $rel_path to iOS directory"
  else
    # Handle files in subdirectories
    target_dir="$IOS_DIR/UDPModule/$(dirname "$rel_path")"
    
    # Create target directory if it doesn't exist
    mkdir -p "$target_dir"
    
    # Copy file to target directory
    cp "$file" "$target_dir/"
    echo "Copied $rel_path to iOS directory"
  fi
done

echo "Cleanup complete!"
exit 0 
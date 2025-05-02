#!/bin/bash

# Simple fix script for EAS builds
set -e

echo "Starting EAS build preparation..."

# Remove workspaces from package.json temporarily for EAS build
echo "Modifying package.json for EAS build..."
cp package.json package.json.bak

# Replace file: dependencies with regular paths
sed -i.bak 's|"@refinio/one.core": "file:packages/one.core",|"@refinio/one.core": "./packages/one.core",|g' package.json
sed -i.bak 's|"@refinio/one.models": "file:packages/one.models",|"@refinio/one.models": "./packages/one.models",|g' package.json

# Also remove workspaces section
sed -i.bak '/"workspaces": \[/,/\],/d' package.json

# Install dependencies with forced resolution
echo "Installing dependencies..."
npm install --force --legacy-peer-deps --no-package-lock

# Run the setup scripts
echo "Setting up llama modules..."
node scripts/setup-llama-rn.js

echo "Setting up UDP modules..."
node scripts/setup-udp-modules.js

echo "Running post-prebuild fixes..."
bash scripts/fix-after-prebuild.sh

echo "EAS build preparation completed!" 
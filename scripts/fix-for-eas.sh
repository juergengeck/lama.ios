#!/bin/bash

# Simple fix script for EAS builds
set -e

echo "Starting EAS build preparation..."

# Create mock packages for @refinio modules
echo "Creating mock packages for Refinio modules..."
mkdir -p node_modules/@refinio/one.core
mkdir -p node_modules/@refinio/one.models

# Create mock index.js files
cat > node_modules/@refinio/one.core/index.js << 'EOL'
// Mock for one.core
export const util = {
  object: {
    createId: () => Math.random().toString(36).substring(7),
    isModel: () => true,
    isInstance: () => true
  }
};

export const recipes = {
  createRecipe: () => ({}),
  executeRecipe: () => ({})
};

export const instance = {
  ONE: {
    getInstance: () => ({})
  }
};
EOL

cat > node_modules/@refinio/one.models/index.js << 'EOL'
// Mock for one.models
export const ProfileModel = {
  constructWithNewProfile: () => ({
    idHash: Math.random().toString(36).substring(7)
  })
};

export const SomeoneModel = {
  constructWithNewSomeone: () => ({
    idHash: Math.random().toString(36).substring(7)
  })
};

export const PersonModel = {
  create: () => ({
    idHash: Math.random().toString(36).substring(7)
  })
};
EOL

# Create package.json files
cat > node_modules/@refinio/one.core/package.json << EOL
{
  "name": "@refinio/one.core",
  "version": "0.3.24",
  "main": "index.js"
}
EOL

cat > node_modules/@refinio/one.models/package.json << EOL
{
  "name": "@refinio/one.models",
  "version": "14.1.0-beta-1",
  "main": "index.js"
}
EOL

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
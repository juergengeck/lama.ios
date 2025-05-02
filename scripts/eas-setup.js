#!/usr/bin/env node

/**
 * This script prepares the workspace for EAS Build
 * It ensures that all local dependencies are properly built and linked
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('Setting up workspace for EAS Build...');

// Define paths
const ROOT_DIR = path.resolve(__dirname, '..');
const ONE_CORE_DIR = path.join(ROOT_DIR, 'packages', 'one.core');
const ONE_MODELS_DIR = path.join(ROOT_DIR, 'packages', 'one.models');

// Check if package directories exist
if (!fs.existsSync(ONE_CORE_DIR)) {
  console.error('Error: one.core directory not found!');
  process.exit(1);
}

if (!fs.existsSync(ONE_MODELS_DIR)) {
  console.error('Error: one.models directory not found!');
  process.exit(1);
}

// Function to run commands and handle errors
function runCommand(command, cwd = ROOT_DIR) {
  try {
    console.log(`Running command: ${command} in ${cwd}`);
    execSync(command, { cwd, stdio: 'inherit' });
  } catch (error) {
    console.error(`Error executing command: ${command}`);
    console.error(error.message);
    process.exit(1);
  }
}

// Build and prepare one.core
console.log('Building @refinio/one.core...');
runCommand('npm install --legacy-peer-deps', ONE_CORE_DIR);
runCommand('npm run build', ONE_CORE_DIR);

// Build and prepare one.models
console.log('Building @refinio/one.models...');
runCommand('npm install --legacy-peer-deps', ONE_MODELS_DIR);
runCommand('npm run build', ONE_MODELS_DIR);

// Run the other setup scripts
console.log('Running Llama.rn setup...');
runCommand('node scripts/setup-llama-rn.js');

console.log('Running UDP modules setup...');
runCommand('node scripts/setup-udp-modules.js');

console.log('Running post-prebuild fix...');
runCommand('bash scripts/fix-after-prebuild.sh');

console.log('EAS workspace setup completed successfully!'); 
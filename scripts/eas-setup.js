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
    // If this is an npm install that failed, try with more permissive flags
    if (command.includes('npm install')) {
      console.log('Retrying with --force flag...');
      try {
        execSync(command + ' --force', { cwd, stdio: 'inherit' });
      } catch (retryError) {
        console.error('Retry with --force failed, trying --ignore-scripts...');
        try {
          execSync(command + ' --force --ignore-scripts', { cwd, stdio: 'inherit' });
        } catch (finalError) {
          console.error('All install attempts failed');
          process.exit(1);
        }
      }
    } else {
      process.exit(1);
    }
  }
}

// Create temp patch files to fix React/React Native version compatibility
const patchReactNativeVersions = () => {
  // Update one.core package.json
  console.log('Patching package.json files to align React Native versions...');
  const oneCorePkgPath = path.join(ONE_CORE_DIR, 'package.json');
  const corePackageJson = JSON.parse(fs.readFileSync(oneCorePkgPath, 'utf8'));
  corePackageJson.dependencies['react'] = '18.3.1';
  corePackageJson.dependencies['react-native'] = '0.76.9';
  fs.writeFileSync(oneCorePkgPath, JSON.stringify(corePackageJson, null, 2));

  // Update one.models package.json
  const oneModelsPkgPath = path.join(ONE_MODELS_DIR, 'package.json');
  const modelsPackageJson = JSON.parse(fs.readFileSync(oneModelsPkgPath, 'utf8'));
  modelsPackageJson.dependencies['react'] = '18.3.1';
  modelsPackageJson.dependencies['react-native'] = '0.76.9';
  fs.writeFileSync(oneModelsPkgPath, JSON.stringify(modelsPackageJson, null, 2));
};

// Clean and prepare environment
console.log('Cleaning environment...');
// runCommand('npm cache clean --force');
patchReactNativeVersions();

// Root install with forced resolution
console.log('Installing dependencies in root project...');
runCommand('npm install --force --legacy-peer-deps');

// Build and prepare one.core
console.log('Building @refinio/one.core...');
runCommand('npm install --force --no-package-lock --legacy-peer-deps', ONE_CORE_DIR);
runCommand('npm run build || true', ONE_CORE_DIR);

// Build and prepare one.models
console.log('Building @refinio/one.models...');
runCommand('npm install --force --no-package-lock --legacy-peer-deps', ONE_MODELS_DIR);
runCommand('npm run build || true', ONE_MODELS_DIR);

// Run the other setup scripts
console.log('Running Llama.rn setup...');
runCommand('node scripts/setup-llama-rn.js');

console.log('Running UDP modules setup...');
runCommand('node scripts/setup-udp-modules.js');

console.log('Running post-prebuild fix...');
runCommand('bash scripts/fix-after-prebuild.sh');

console.log('EAS workspace setup completed successfully!'); 
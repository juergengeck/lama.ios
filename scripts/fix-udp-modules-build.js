/**
 * Script to replace generated iOS files with pre-modified versions
 * from the ios-custom-modules directory.
 *
 * This script runs after the Expo prebuild process to ensure the correct
 * versions of specific native files are used, avoiding manual patching
 * or complex script-based modifications.
 */

const fs = require('fs');
const path = require('path');

// Path constants
const ROOT_DIR = path.resolve(__dirname, '..');
const IOS_DIR = path.join(ROOT_DIR, 'ios');
const SOURCE_DIR = path.join(ROOT_DIR, 'ios-custom-modules');

// Define file mappings: { sourceRelative: targetRelative }
// Adjust source paths if they are different in your ios-custom-modules structure.
const FILE_MAPPINGS = {
  // UDPModule files
  'UDPModule/UDPModuleTurboModuleProvider.mm': path.join('UDPModule', 'UDPModuleTurboModuleProvider.mm'),
  'UDPModule/UDPModuleRegistry.m': path.join('UDPModule', 'UDPModuleRegistry.m'),

  // ExpoModulesProvider - Assuming it's directly in ios-custom-modules for now
  // Note: The target path includes the Pods structure.
  'ExpoModulesProvider.swift': path.join('Pods', 'Target Support Files', 'Pods-lamaone', 'ExpoModulesProvider.swift'),
};

// Function to copy a single file
const copyFile = (sourceRelative, targetRelative) => {
  const sourcePath = path.join(SOURCE_DIR, sourceRelative);
  const targetPath = path.join(IOS_DIR, targetRelative);
  const targetDir = path.dirname(targetPath);

  console.log(`Attempting to copy ${sourceRelative} to ${targetRelative}...`);

  // Check if source file exists
  if (!fs.existsSync(sourcePath)) {
    console.error(`Error: Source file not found at ${sourcePath}`);
    return false;
  }

  try {
    // Ensure target directory exists
    if (!fs.existsSync(targetDir)) {
      console.log(`Creating target directory: ${targetDir}`);
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // Copy the file
    fs.copyFileSync(sourcePath, targetPath);
    console.log(`Successfully copied ${sourcePath} to ${targetPath}`);

    // Optional: Ensure target file is writable (adjust permissions as needed)
    fs.chmodSync(targetPath, '644');
    console.log(`Set permissions for ${targetPath}`);
    return true;

  } catch (error) {
    console.error(`Error copying file from ${sourcePath} to ${targetPath}: ${error.message}`);
    return false;
  }
};

// Main function to copy all defined files
const main = () => {
  console.log('Replacing generated iOS files with versions from ios-custom-modules...');
  let allSucceeded = true;

  for (const [sourceRelative, targetRelative] of Object.entries(FILE_MAPPINGS)) {
    if (!copyFile(sourceRelative, targetRelative)) {
      allSucceeded = false;
      // Decide if you want to stop on the first error or continue
      // break; // Uncomment to stop on first error
    }
  }

  if (allSucceeded) {
    console.log('All files copied successfully.');
  } else {
    console.error('One or more files failed to copy. Please check the logs.');
  }

  return allSucceeded;
};

// Run the script
if (require.main === module) {
  const success = main();
  process.exit(success ? 0 : 1);
}

module.exports = main; 
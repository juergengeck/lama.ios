/**
 * Setup script for custom LlamaRNModule
 * 
 * This script ensures our custom LlamaRNModule is properly set up
 * without depending on the actual llama.rn package
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CUSTOM_MODULE_DIR = path.join(ROOT_DIR, 'ios-custom-modules');
const IOS_DIR = path.join(ROOT_DIR, 'ios');
const MODULE_NAME = 'LlamaRNModule';

// Ensure directory exists
const createDirectory = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`Created directory: ${dir}`);
  }
};

// Copy a directory recursively
const copyDirSync = (src, dest) => {
  createDirectory(dest);
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (let entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

// Ensure a podspec file exists for the module
const ensurePodspecExists = (modulePath, moduleName) => {
  const podspecPath = path.join(modulePath, `${moduleName}.podspec`);
  
  if (!fs.existsSync(podspecPath)) {
    console.warn(`Warning: No podspec found for ${moduleName} at ${podspecPath}`);
    
    // Look for a podspec in the source directory
    const srcPodspecPath = path.join(CUSTOM_MODULE_DIR, moduleName, `${moduleName}.podspec`);
    if (fs.existsSync(srcPodspecPath)) {
      console.log(`Found podspec in source directory, copying to ${podspecPath}`);
      fs.copyFileSync(srcPodspecPath, podspecPath);
    } else {
      console.error(`Error: No podspec found for ${moduleName} in source directory either!`);
    }
  } else {
    console.log(`Found podspec for ${moduleName}`);
  }
};

// Main script
const main = () => {
  try {
    console.log('Setting up custom LlamaRNModule...');
    
    // Check if our custom module exists
    const srcModulePath = path.join(CUSTOM_MODULE_DIR, MODULE_NAME);
    if (!fs.existsSync(srcModulePath)) {
      console.warn(`Warning: ${MODULE_NAME} not found in ${CUSTOM_MODULE_DIR}`);
      console.warn(`Please make sure it exists at: ${srcModulePath}`);
      return false;
    }
    
    console.log(`Found ${MODULE_NAME} at ${srcModulePath}`);

    // Copy module to ios directory if it exists
    if (fs.existsSync(IOS_DIR)) {
      console.log('iOS directory exists, copying LlamaRNModule...');
      
      const destModulePath = path.join(IOS_DIR, MODULE_NAME);
      
      if (fs.existsSync(destModulePath)) {
        console.log(`Removing existing ${MODULE_NAME} in ios directory`);
        try {
          execSync(`rm -rf "${destModulePath}"`);
        } catch (err) {
          console.warn(`Failed to remove ${destModulePath}: ${err.message}`);
        }
      }
      
      console.log(`Copying ${MODULE_NAME} to ios directory`);
      copyDirSync(srcModulePath, destModulePath);
      
      // Ensure podspec exists
      ensurePodspecExists(destModulePath, MODULE_NAME);
      
      console.log(`${MODULE_NAME} copied to ios directory successfully`);
    } else {
      console.log('iOS directory does not exist yet, module will be copied after prebuild');
    }
    
    // Make sure our custom module plugin is in place
    const pluginPath = path.join(ROOT_DIR, 'llama-module-disable-plugin.js');
    if (!fs.existsSync(pluginPath)) {
      console.warn('Warning: llama-module-disable-plugin.js not found!');
    } else {
      console.log('Found custom plugin at: ' + pluginPath);
    }
    
    // Clean up any node_modules/llama.rn references in package.json
    const fixPackageJson = () => {
      const packageJsonPath = path.join(ROOT_DIR, 'package.json');
      if (fs.existsSync(packageJsonPath)) {
        let packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
        
        // Remove llama.rn from dependencies and devDependencies
        if (packageJson.dependencies && packageJson.dependencies['llama.rn']) {
          delete packageJson.dependencies['llama.rn'];
          console.log('Removed llama.rn from dependencies');
        }
        
        if (packageJson.devDependencies && packageJson.devDependencies['llama.rn']) {
          delete packageJson.devDependencies['llama.rn'];
          console.log('Removed llama.rn from devDependencies');
        }
        
        // Save the modified package.json
        fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));
      }
    };
    
    // Try to fix package.json
    fixPackageJson();
    
    console.log('LlamaRNModule setup completed successfully!');
    return true;
  } catch (error) {
    console.error('Error setting up LlamaRNModule:', error);
    return false;
  }
};

// Run the main function
if (require.main === module) {
  const success = main();
  process.exit(success ? 0 : 1);
}

module.exports = main; 
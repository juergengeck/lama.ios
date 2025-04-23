/**
 * Setup script for custom UDP modules
 * 
 * This script copies UDPModule and UDPDirectModule from ios-custom-modules to ios directory
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CUSTOM_MODULE_DIR = path.join(ROOT_DIR, 'ios-custom-modules');
const IOS_DIR = path.join(ROOT_DIR, 'ios');
const UDP_MODULES = ['UDPModule', 'UDPDirectModule'];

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
    console.log('Setting up UDP modules...');
    
    // Check if our custom modules directory exists
    if (!fs.existsSync(CUSTOM_MODULE_DIR)) {
      console.warn(`Warning: Custom modules directory not found at ${CUSTOM_MODULE_DIR}`);
      return false;
    }
    
    // Verify modules exist
    for (const moduleName of UDP_MODULES) {
      const modulePath = path.join(CUSTOM_MODULE_DIR, moduleName);
      if (!fs.existsSync(modulePath)) {
        console.warn(`Warning: ${moduleName} not found in ${CUSTOM_MODULE_DIR}`);
      } else {
        console.log(`Found ${moduleName}`);
      }
    }

    // Copy modules to ios directory if it exists
    if (fs.existsSync(IOS_DIR)) {
      console.log('iOS directory exists, copying UDP modules...');
      
      for (const moduleName of UDP_MODULES) {
        const srcModulePath = path.join(CUSTOM_MODULE_DIR, moduleName);
        const destModulePath = path.join(IOS_DIR, moduleName);
        
        if (fs.existsSync(srcModulePath)) {
          if (fs.existsSync(destModulePath)) {
            console.log(`Removing existing ${moduleName} in ios directory`);
            try {
              execSync(`rm -rf "${destModulePath}"`);
            } catch (err) {
              console.warn(`Failed to remove ${destModulePath}: ${err.message}`);
            }
          }
          
          console.log(`Copying ${moduleName} to ios directory`);
          copyDirSync(srcModulePath, destModulePath);
          
          // Ensure podspec exists
          ensurePodspecExists(destModulePath, moduleName);
        }
      }
      
      console.log('UDP modules copied to ios directory successfully');
    } else {
      console.log('iOS directory does not exist yet, modules will be copied after prebuild');
    }
    
    return true;
  } catch (error) {
    console.error('Error setting up UDP modules:', error);
    return false;
  }
};

// Run the main function
if (require.main === module) {
  const success = main();
  process.exit(success ? 0 : 1);
}

module.exports = main; 
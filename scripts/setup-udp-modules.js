/**
 * Setup script for UDP module integration
 * 
 * This script ensures UDP modules are properly set up for both iOS and Android platforms.
 * It copies the necessary files and configures the build environment.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CUSTOM_MODULES_DIR = path.join(ROOT_DIR, 'ios-custom-modules');
const ANDROID_MODULES_DIR = path.join(ROOT_DIR, 'android-custom-modules');
const IOS_DIR = path.join(ROOT_DIR, 'ios');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');

// List of UDP modules to set up - all in uppercase to maintain consistency
const UDP_MODULES = ['UDPModule', 'QuicModule'];

// Additional iOS files to copy
const ADDITIONAL_IOS_FILES = [];

// Create directory if it doesn't exist
const createDirectory = (dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log(`Created directory: ${dir}`);
  }
};

// Copy file if it doesn't exist or is different
const copyFile = (source, destination) => {
  if (!fs.existsSync(source)) {
    console.error(`Source file does not exist: ${source}`);
    return false;
  }

  createDirectory(path.dirname(destination));

  // Always copy the file - no content comparison
  fs.copyFileSync(source, destination);
  console.log(`Copied ${source} to ${destination}`);
  
  return true;
};

// Copy directory recursively
const copyDirectory = (source, destination) => {
  if (!fs.existsSync(source)) {
    console.error(`Source directory does not exist: ${source}`);
    return false;
  }

  createDirectory(destination);
  
  const items = fs.readdirSync(source);
  
  for (const item of items) {
    const sourcePath = path.join(source, item);
    const destPath = path.join(destination, item);
    
    const stats = fs.statSync(sourcePath);
    
    if (stats.isDirectory()) {
      copyDirectory(sourcePath, destPath);
    } else {
      copyFile(sourcePath, destPath);
    }
  }
  
  return true;
};

// Ensure podspec exists
const ensurePodspecExists = (modulePath, moduleName) => {
  const podspecPath = path.join(modulePath, `${moduleName}.podspec`);
  
  if (!fs.existsSync(podspecPath)) {
    console.log(`Creating podspec for ${moduleName}...`);
    
    const podspecContent = `
Pod::Spec.new do |s|
  s.name         = "${moduleName}"
  s.version      = "1.0.0"
  s.summary      = "Custom UDP module for iOS"
  s.description  = "A custom UDP module for iOS that enables UDP communication"
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = "MIT"
  s.author       = { "Refinio" => "info@refinio.com" }
  s.platform     = :ios, "13.0"
  s.source       = { :git => "https://github.com/refinio/lama.git", :tag => "#{s.version}" }
  s.source_files = "**/*.{h,m,mm,cpp,swift}"
  s.requires_arc = true
end
`;
    
    fs.writeFileSync(podspecPath, podspecContent);
    console.log(`Created podspec at ${podspecPath}`);
  } else {
    console.log(`Podspec for ${moduleName} already exists`);
  }
};

// Main script
const main = () => {
  try {
    console.log('Setting up UDP modules...');
    
    // Check if our custom modules directory exists
    if (!fs.existsSync(CUSTOM_MODULES_DIR)) {
      console.warn(`Warning: Custom modules directory not found at ${CUSTOM_MODULES_DIR}`);
      console.log('Creating directory structure...');
      createDirectory(CUSTOM_MODULES_DIR);
    }
    
    // Verify UDP modules exist in the source directory
    for (const moduleName of UDP_MODULES) {
      const modulePath = path.join(CUSTOM_MODULES_DIR, moduleName);
      
      if (!fs.existsSync(modulePath)) {
        console.warn(`Warning: ${moduleName} not found in ${CUSTOM_MODULES_DIR}. Ensure the directory exists with the correct case.`);
        // Optionally create it, though it won't have content
        // createDirectory(modulePath);
      }
    }

    // Copy modules to ios directory if it exists
    if (fs.existsSync(IOS_DIR)) {
      console.log('iOS directory exists, but module copying is now handled by udp-module-plugin.js during prebuild.');
      // REMOVED iOS module copying logic - handled by plugin
      /*
      for (const moduleName of UDP_MODULES) {
        const srcModulePath = path.join(CUSTOM_MODULES_DIR, moduleName);
        const destModulePath = path.join(IOS_DIR, moduleName);
        
        if (fs.existsSync(srcModulePath)) {
          // Remove existing destination directory before copying
          if (fs.existsSync(destModulePath)) {
            console.log(`Removing existing ${moduleName} in ios directory`);
            try {
              execSync(`rm -rf "${destModulePath}"`);
            } catch (err) {
              console.warn(`Failed to remove ${destModulePath}: ${err.message}`);
            }
          }
          
          console.log(`Copying ${moduleName} to ios directory`);
          copyDirectory(srcModulePath, destModulePath);
          
          // Ensure podspec exists
          ensurePodspecExists(destModulePath, moduleName);
          
          // Modified permissions step (simplified)
          try {
            execSync(`chmod -R u+w "${destModulePath}" 2>/dev/null || true`);
            console.log(`Ensured write permissions for ${moduleName} files`);
          } catch (err) {
            console.warn(`Failed to set permissions for ${destModulePath}: ${err.message}`);
          }
        }
      }
      
      console.log('UDP modules copied to ios directory successfully');
      */
    } else {
      console.log('iOS directory does not exist yet, plugins will handle module setup during prebuild.');
    }

    // Copy additional iOS files if iOS directory exists
    if (fs.existsSync(IOS_DIR)) {
      console.log('Copying additional iOS support files...');
      const appName = 'lamaone'; // Default app name - adjust if needed
      const iosAppDir = path.join(IOS_DIR, appName);
      
      // Create app directory if it doesn't exist yet
      createDirectory(iosAppDir);
      
      // Copy each additional file
      for (const fileName of ADDITIONAL_IOS_FILES) {
        const srcFilePath = path.join(CUSTOM_MODULES_DIR, fileName);
        const destFilePath = path.join(iosAppDir, fileName);
        
        if (fs.existsSync(srcFilePath)) {
          copyFile(srcFilePath, destFilePath);
        } else {
          console.warn(`Warning: Additional file ${fileName} not found at ${srcFilePath}`);
        }
      }
      
      console.log('Additional iOS files copied successfully');
    }

    // Android setup remains unchanged for now
    // ... existing android setup code ...
    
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
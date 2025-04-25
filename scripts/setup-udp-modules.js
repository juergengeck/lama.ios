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

// List of UDP modules to set up
const UDP_MODULES = ['UdpModule', 'QuicModule'];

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

  if (!fs.existsSync(destination) || 
      fs.readFileSync(source, 'utf8') !== fs.readFileSync(destination, 'utf8')) {
    fs.copyFileSync(source, destination);
    console.log(`Copied ${source} to ${destination}`);
  } else {
    console.log(`File ${destination} is up to date`);
  }
  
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
  s.version      = "0.1.0"
  s.summary      = "Custom UDP module for iOS"
  s.description  = "A custom UDP module for iOS that enables UDP communication"
  s.homepage     = "https://github.com/refinio/lama"
  s.license      = "MIT"
  s.author       = { "Refinio" => "info@refinio.com" }
  s.platform     = :ios, "12.0"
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

// Setup iOS modules
const setupiOSModules = () => {
  console.log('Setting up UDP modules for iOS...');
  
  // Create ios-custom-modules directory if it doesn't exist
  createDirectory(CUSTOM_MODULES_DIR);
  
  // Copy UDP modules to iOS directory
  for (const moduleName of UDP_MODULES) {
    const modulePath = path.join(CUSTOM_MODULES_DIR, moduleName);
    if (fs.existsSync(modulePath)) {
      ensurePodspecExists(modulePath, moduleName);
    } else {
      console.warn(`Module directory ${modulePath} not found`);
    }
  }
  
  return true;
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
    
    // Verify modules exist
    for (const moduleName of UDP_MODULES) {
      const modulePath = path.join(CUSTOM_MODULES_DIR, moduleName);
      if (!fs.existsSync(modulePath)) {
        console.warn(`Warning: ${moduleName} not found in ${CUSTOM_MODULES_DIR}`);
        createDirectory(modulePath);
      } else {
        console.log(`Found ${moduleName}`);
      }
    }

    // Copy modules to ios directory if it exists
    if (fs.existsSync(IOS_DIR)) {
      console.log('iOS directory exists, copying UDP modules...');
      
      for (const moduleName of UDP_MODULES) {
        const srcModulePath = path.join(CUSTOM_MODULES_DIR, moduleName);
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
          copyDirectory(srcModulePath, destModulePath);
          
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
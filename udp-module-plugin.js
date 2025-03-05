const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Config plugin to copy UDPModule native files during prebuild
 */
const withUDPModule = (config) => {
  // First handle iOS files
  const withIosUDPModule = withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Source and destination paths for iOS
      const iosSourceDir = path.join(projectRoot, 'ios-custom-modules', 'UDPModule');
      const iosDestDir = path.join(projectRoot, 'ios', 'UDPModule');
      const podspecSource = path.join(projectRoot, 'ios-custom-modules', 'UDPModule.podspec');
      const podspecDest = path.join(projectRoot, 'ios', 'UDPModule.podspec');
      
      // Create destination directory if it doesn't exist
      if (!fs.existsSync(iosDestDir)) {
        fs.mkdirSync(iosDestDir, { recursive: true });
      }
      
      // Copy iOS files
      if (fs.existsSync(iosSourceDir)) {
        copyDirectory(iosSourceDir, iosDestDir);
      }
      
      // Copy podspec file
      if (fs.existsSync(podspecSource)) {
        fs.copyFileSync(podspecSource, podspecDest);
      }
      
      // Update Podfile to include UDPModule
      const podfilePath = path.join(projectRoot, 'ios', 'Podfile');
      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, 'utf8');
        
        // Add UDPModule pod if it doesn't exist
        if (!podfileContent.includes("pod 'UDPModule'")) {
          podfileContent = podfileContent.replace(
            /use_react_native!\(/,
            "  # Add the UDPModule\n  pod 'UDPModule', :path => './UDPModule.podspec'\n\n  use_react_native!("
          );
          fs.writeFileSync(podfilePath, podfileContent);
        }
      }
      
      return config;
    },
  ]);
  
  // Then handle Android files
  return withDangerousMod(withIosUDPModule, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Source and destination paths for Android
      const androidSourceDir = path.join(projectRoot, 'android-custom-modules', 'src', 'main', 'java', 'one', 'refinio', 'lama');
      const androidDestDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'one', 'refinio', 'lama');
      
      // Create destination directory if it doesn't exist
      if (!fs.existsSync(androidDestDir)) {
        fs.mkdirSync(androidDestDir, { recursive: true });
      }
      
      // Copy Android files
      if (fs.existsSync(androidSourceDir)) {
        copyDirectory(androidSourceDir, androidDestDir);
      }
      
      // Update MainApplication.java to register the UDPModule
      const mainAppPath = path.join(androidDestDir, 'MainApplication.kt');
      if (fs.existsSync(mainAppPath)) {
        let mainAppContent = fs.readFileSync(mainAppPath, 'utf8');
        
        // Add UDPModulePackage if it doesn't exist
        if (!mainAppContent.includes('UDPModulePackage()')) {
          mainAppContent = mainAppContent.replace(
            /packages\.add\(new MainReactPackage\(\)\);/,
            'packages.add(new MainReactPackage());\n      packages.add(new UDPModulePackage());'
          );
          fs.writeFileSync(mainAppPath, mainAppContent);
        }
      }
      
      return config;
    },
  ]);
};

/**
 * Helper function to copy a directory recursively
 */
function copyDirectory(source, destination) {
  // Create destination directory if it doesn't exist
  if (!fs.existsSync(destination)) {
    fs.mkdirSync(destination, { recursive: true });
  }
  
  // Get all files in the source directory
  const files = fs.readdirSync(source);
  
  console.log(`Copying files from ${source} to ${destination}`);
  
  // Copy each file to the destination
  for (const file of files) {
    const sourcePath = path.join(source, file);
    const destPath = path.join(destination, file);
    
    // If it's a directory, recursively copy it
    if (fs.statSync(sourcePath).isDirectory()) {
      copyDirectory(sourcePath, destPath);
    } else {
      // Otherwise, copy the file
      console.log(`Copying file: ${sourcePath} -> ${destPath}`);
      fs.copyFileSync(sourcePath, destPath);
    }
  }
}

// Export the function directly instead of an object
module.exports = withUDPModule; 
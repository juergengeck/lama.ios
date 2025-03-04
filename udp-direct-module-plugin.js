const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Config plugin to copy UDPDirectModule native files during prebuild
 */
const withUDPDirectModule = (config) => {
  // First handle iOS files
  const withIosUDPDirectModule = withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Source and destination paths for iOS
      const iosSourceDir = path.join(projectRoot, 'ios-custom-modules', 'UDPDirectModule');
      const iosDestDir = path.join(projectRoot, 'ios', 'UDPDirectModule');
      const podspecSource = path.join(projectRoot, 'ios-custom-modules', 'UDPDirectModule.podspec');
      const podspecDest = path.join(projectRoot, 'ios', 'UDPDirectModule.podspec');
      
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
      
      // Update Podfile to include UDPDirectModule
      const podfilePath = path.join(projectRoot, 'ios', 'Podfile');
      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, 'utf8');
        
        // Add UDPDirectModule pod if it doesn't exist
        if (!podfileContent.includes("pod 'UDPDirectModule'")) {
          podfileContent = podfileContent.replace(
            /use_react_native!\(/,
            "  # Add the UDPDirectModule\n  pod 'UDPDirectModule', :path => './UDPDirectModule.podspec'\n\n  use_react_native!("
          );
          fs.writeFileSync(podfilePath, podfileContent);
        }
      }
      
      return config;
    },
  ]);
  
  // Then handle Android files
  return withDangerousMod(withIosUDPDirectModule, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Source and destination paths for Android
      const androidSourceDir = path.join(projectRoot, 'android-custom-modules', 'src', 'main', 'java', 'one', 'refinio', 'lama', 'direct');
      const androidDestDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'one', 'refinio', 'lama', 'direct');
      
      // Source and destination paths for C++ files
      const cppSourceDir = path.join(projectRoot, 'android-custom-modules', 'src', 'main', 'cpp');
      const cppDestDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'cpp');
      
      // Create destination directories if they don't exist
      if (!fs.existsSync(androidDestDir)) {
        fs.mkdirSync(androidDestDir, { recursive: true });
      }
      
      if (!fs.existsSync(cppDestDir)) {
        fs.mkdirSync(cppDestDir, { recursive: true });
      }
      
      // Copy Android Java files
      if (fs.existsSync(androidSourceDir)) {
        copyDirectory(androidSourceDir, androidDestDir);
      }
      
      // Copy C++ files
      if (fs.existsSync(cppSourceDir)) {
        copyDirectory(cppSourceDir, cppDestDir);
      }
      
      // Update CMakeLists.txt to include UDPDirectModule
      const cmakeListsPath = path.join(cppDestDir, 'CMakeLists.txt');
      if (fs.existsSync(cmakeListsPath)) {
        let cmakeContent = fs.readFileSync(cmakeListsPath, 'utf8');
        
        // Add UDPDirectModule.cpp to the source files if it doesn't exist
        if (!cmakeContent.includes('UDPDirectModule.cpp')) {
          cmakeContent = cmakeContent.replace(
            /add_library\([^)]+\)/,
            (match) => match.replace(')', ' UDPDirectModule.cpp)')
          );
          fs.writeFileSync(cmakeListsPath, cmakeContent);
        }
      }
      
      // Update MainApplication.java to register the UDPDirectModulePackage
      const mainAppPath = path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'one', 'refinio', 'lama', 'MainApplication.kt');
      if (fs.existsSync(mainAppPath)) {
        let mainAppContent = fs.readFileSync(mainAppPath, 'utf8');
        
        // Add import for UDPDirectModulePackage if it doesn't exist
        if (!mainAppContent.includes('import one.refinio.lama.direct.UDPDirectModulePackage')) {
          mainAppContent = mainAppContent.replace(
            /import one\.refinio\.lama\.[^;]+;/,
            '$&\nimport one.refinio.lama.direct.UDPDirectModulePackage;'
          );
        }
        
        // Add UDPDirectModulePackage if it doesn't exist
        if (!mainAppContent.includes('UDPDirectModulePackage()')) {
          mainAppContent = mainAppContent.replace(
            /packages\.add\(new UDPModulePackage\(\)\);/,
            '$&\n      packages.add(new UDPDirectModulePackage());'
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
  
  // Copy each file to the destination
  for (const file of files) {
    const sourcePath = path.join(source, file);
    const destPath = path.join(destination, file);
    
    // If it's a directory, recursively copy it
    if (fs.statSync(sourcePath).isDirectory()) {
      copyDirectory(sourcePath, destPath);
    } else {
      // Otherwise, copy the file
      fs.copyFileSync(sourcePath, destPath);
    }
  }
}

// Export the function directly instead of an object
module.exports = withUDPDirectModule; 
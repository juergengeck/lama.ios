const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Expo Config Plugin to install llama.rn module
 */
const withLlamaModule = (config) => {
  // Copy iOS files and update Podfile
  config = withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Copy iOS files
      const iosSourceDir = path.join(projectRoot, 'ios-custom-modules', 'llama.rn');
      const iosDestDir = path.join(projectRoot, 'ios', 'llama.rn');
      
      // Ensure destination directory exists
      if (!fs.existsSync(iosDestDir)) {
        fs.mkdirSync(iosDestDir, { recursive: true });
      }
      
      // Copy all files from source to destination
      if (fs.existsSync(iosSourceDir)) {
        copyDirectory(iosSourceDir, iosDestDir, ['RNLlama.xcodeproj']);
        console.log('✅ Copied iOS files from ios-custom-modules/llama.rn');
      }
      
      // Copy UDPModule
      const udpSourceDir = path.join(projectRoot, 'ios-custom-modules', 'UDPModule');
      const udpDestDir = path.join(projectRoot, 'ios', 'UDPModule');
      
      if (fs.existsSync(udpSourceDir)) {
        if (!fs.existsSync(udpDestDir)) {
          fs.mkdirSync(udpDestDir, { recursive: true });
        }
        copyDirectory(udpSourceDir, udpDestDir, []);
        console.log('✅ Copied iOS files from ios-custom-modules/UDPModule');
      }
      
      // Copy UDPDirectModule
      const udpDirectSourceDir = path.join(projectRoot, 'ios-custom-modules', 'UDPDirectModule');
      const udpDirectDestDir = path.join(projectRoot, 'ios', 'UDPDirectModule');
      
      if (fs.existsSync(udpDirectSourceDir)) {
        if (!fs.existsSync(udpDirectDestDir)) {
          fs.mkdirSync(udpDirectDestDir, { recursive: true });
        }
        copyDirectory(udpDirectSourceDir, udpDirectDestDir, []);
        console.log('✅ Copied iOS files from ios-custom-modules/UDPDirectModule');
      }
      
      // Update Podfile
      const podfilePath = path.join(projectRoot, 'ios', 'Podfile');
      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, 'utf8');
        
        // Add llama.rn pod entry
        if (!podfileContent.includes("pod 'llama.rn'")) {
          podfileContent = podfileContent.replace(
            "use_react_native!(",
            "  # Add the llama.rn module\n  pod 'llama.rn', :path => './llama.rn'\n\n  # Add the UDPDirectModule\n  pod 'UDPDirectModule', :path => './UDPDirectModule'\n\n  # Add the UDPModule\n  pod 'UDPModule', :path => './UDPModule'\n\n  use_react_native!("
          );
          fs.writeFileSync(podfilePath, podfileContent);
          console.log('✅ Added native modules to Podfile');
        }
      }
      
      return config;
    }
  ]);
  
  // Update Android configuration
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      
      // Copy Android files
      const androidSourceDir = path.join(projectRoot, 'android-custom-modules', 'llama.rn');
      const androidDestDir = path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'com', 'rnllama');
      
      if (fs.existsSync(androidSourceDir)) {
        if (!fs.existsSync(androidDestDir)) {
          fs.mkdirSync(androidDestDir, { recursive: true });
        }
        copyDirectory(androidSourceDir, androidDestDir, []);
        console.log('✅ Copied Android files from android-custom-modules/llama.rn');
      }
      
      // Update settings.gradle
      const settingsGradlePath = path.join(projectRoot, 'android', 'settings.gradle');
      if (fs.existsSync(settingsGradlePath)) {
        let settingsContent = fs.readFileSync(settingsGradlePath, 'utf8');
        
        if (!settingsContent.includes("':llama_rn'")) {
          const includeStatement = "include ':llama_rn'\nproject(':llama_rn').projectDir = new File(rootProject.projectDir, '../android-custom-modules/llama.rn')";
          settingsContent += `\n\n// Include the llama.rn module\n${includeStatement}\n`;
          fs.writeFileSync(settingsGradlePath, settingsContent);
          console.log('✅ Added llama.rn module to settings.gradle');
        }
      }
      
      // Update app/build.gradle
      const appBuildGradlePath = path.join(projectRoot, 'android', 'app', 'build.gradle');
      if (fs.existsSync(appBuildGradlePath)) {
        let buildGradleContent = fs.readFileSync(appBuildGradlePath, 'utf8');
        
        if (!buildGradleContent.includes("implementation project(':llama_rn')")) {
          buildGradleContent = buildGradleContent.replace(
            "dependencies {",
            "dependencies {\n    // Add llama.rn module\n    implementation project(':llama_rn')"
          );
          fs.writeFileSync(appBuildGradlePath, buildGradleContent);
          console.log('✅ Added llama.rn module to app/build.gradle');
        }
      }
      
      // Update MainApplication.kt
      const mainAppPath = path.join(projectRoot, 'android', 'app', 'src', 'main', 'java', 'one', 'refinio', 'lama', 'MainApplication.kt');
      if (fs.existsSync(mainAppPath)) {
        let mainAppContent = fs.readFileSync(mainAppPath, 'utf8');
        if (!mainAppContent.includes('RNLlamaPackage()')) {
          mainAppContent = mainAppContent.replace(
            /packages\.add\(new MainReactPackage\(\)\);/,
            'packages.add(new MainReactPackage());\n      packages.add(new RNLlamaPackage());'
          );
          fs.writeFileSync(mainAppPath, mainAppContent);
          console.log('✅ Added RNLlamaPackage to MainApplication.kt');
        }
      }
      
      return config;
    }
  ]);
  
  return config;
};

/**
 * Helper function to copy a directory recursively
 * @param {string} source - Source directory
 * @param {string} destination - Destination directory
 * @param {string[]} excludeList - List of files/directories to exclude
 */
function copyDirectory(source, destination, excludeList = []) {
  const files = fs.readdirSync(source);
  
  for (const file of files) {
    // Skip excluded files/directories
    if (excludeList.includes(file)) {
      console.log(`✅ Skipping excluded file/directory: ${file}`);
      continue;
    }
    
    const sourcePath = path.join(source, file);
    const destPath = path.join(destination, file);
    
    if (fs.statSync(sourcePath).isDirectory()) {
      if (!fs.existsSync(destPath)) {
        fs.mkdirSync(destPath, { recursive: true });
      }
      copyDirectory(sourcePath, destPath, excludeList);
    } else {
      fs.copyFileSync(sourcePath, destPath);
    }
  }
}

module.exports = withLlamaModule; 
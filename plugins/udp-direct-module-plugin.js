/**
 * Expo config plugin for UDPDirectModule
 * 
 * This plugin handles the integration of the UDPDirectModule with the React Native app.
 * It copies the UDPDirectModule from ios-custom-modules/UDPDirectModule to the iOS project
 * and sets it up as a local pod.
 */

const fs = require('fs');
const path = require('path');
const { withDangerousMod, withAppDelegate, withPodfile } = require('@expo/config-plugins');

// Module configuration
const MODULE_NAME = 'UDPDirectModule';
const SOURCE_DIR_RELATIVE_TO_PROJECT_ROOT = path.join('ios-custom-modules', MODULE_NAME);
const DEST_DIR_RELATIVE_TO_IOS_DIR = MODULE_NAME; // Place it in ios/UDPDirectModule

/**
 * Helper function to recursively copy a directory
 */
const copyDirRecursive = (srcDir, destDir) => {
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      console.log(`[UDPDirectModule] Copied ${srcPath} to ${destPath}`);
    }
  }
};

/**
 * Copy the UDPDirectModule source files to the iOS project
 */
const withUDPDirectModuleIOSSources = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const sourceDir = path.join(projectRoot, SOURCE_DIR_RELATIVE_TO_PROJECT_ROOT);
      const destDir = path.join(projectRoot, 'ios', DEST_DIR_RELATIVE_TO_IOS_DIR);

      console.log(`[UDPDirectModule] Source directory: ${sourceDir}`);
      console.log(`[UDPDirectModule] Destination directory: ${destDir}`);

      if (!fs.existsSync(sourceDir)) {
        console.warn(`[UDPDirectModule] Source directory ${sourceDir} not found. Skipping file copy.`);
        return config;
      }

      // Create destination directory if it doesn't exist
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      // Copy all module files including subdirectories
      const filesToCopy = fs.readdirSync(sourceDir, { withFileTypes: true });
      for (const entry of filesToCopy) {
        const srcFile = path.join(sourceDir, entry.name);
        
        if (entry.isDirectory()) {
          // Handle subdirectories recursively
          const destSubDir = path.join(destDir, entry.name);
          copyDirRecursive(srcFile, destSubDir);
          console.log(`[UDPDirectModule] Copied directory ${entry.name} recursively`);
        } else {
          const destFile = path.join(destDir, entry.name);
          fs.copyFileSync(srcFile, destFile);
          console.log(`[UDPDirectModule] Copied ${entry.name} to ${destFile}`);
        }
      }

      return config;
    }
  ]);
};

/**
 * Add UDPDirectModule to the Podfile
 */
const withUDPDirectModulePod = (config) => {
  return withPodfile(config, (podfileConfig) => {
    const podName = 'UDPDirectModule';
    const podPath = `./${DEST_DIR_RELATIVE_TO_IOS_DIR}`; // Relative to Podfile (ios/)
    const podLine = `  pod '${podName}', :path => '${podPath}' # Added by UDPDirectModule plugin`;

    // Add pod entry only if it doesn't already exist
    if (!podfileConfig.modResults.contents.includes(`pod '${podName}'`)) {
      // Find the target block (e.g., target 'lamaone' do)
      const targetRegex = new RegExp(`target '(${podfileConfig.modRequest.projectName}|lamaone)' do`, 'm');
      const match = podfileConfig.modResults.contents.match(targetRegex);
      
      if (match) {
        const targetBlockStart = match.index + match[0].length;
        podfileConfig.modResults.contents = 
          podfileConfig.modResults.contents.substring(0, targetBlockStart) +
          `\n${podLine}` +
          podfileConfig.modResults.contents.substring(targetBlockStart);
        console.log(`[UDPDirectModule] Added pod to Podfile: ${podLine}`);
      } else {
        console.warn(`[UDPDirectModule] Could not find main target in Podfile to add ${podName}.`);
      }
    } else {
      console.log(`[UDPDirectModule] ${podName} pod already exists in Podfile.`);
    }

    return podfileConfig;
  });
};

/**
 * Update AppDelegate to register UDPDirectModule with JSI/TurboModules
 */
const withUDPDirectModuleRegistration = (config) => {
  return withAppDelegate(config, (appDelegateConfig) => {
    const appDelegateContent = appDelegateConfig.modResults.contents;
    const isSwift = appDelegateContent.includes('class AppDelegate');

    if (isSwift) {
      // Only add registration code if not already present
      if (!appDelegateContent.includes('// Register UDPDirectModule')) {
        const registrationCode = `
    // Register UDPDirectModule with JSI
    if let moduleClass = NSClassFromString("UDPDirectModule") {
      if moduleClass.responds(to: NSSelectorFromString("registerWithBridge:")) && 
         ReactNativeHost.shared.reactInstanceManager.bridge != nil {
        moduleClass.perform(NSSelectorFromString("registerWithBridge:"), 
                           with: ReactNativeHost.shared.reactInstanceManager.bridge)
      }
    }
`;
        
        // Find position to insert the code - before the return super.application call
        const didFinishLaunchingWithOptionsStart = appDelegateContent.indexOf('didFinishLaunchingWithOptions');
        const returnSuperApplicationCall = appDelegateContent.indexOf('return super.application', didFinishLaunchingWithOptionsStart);

        if (returnSuperApplicationCall !== -1) {
          const insertionPoint = appDelegateContent.lastIndexOf('\n', returnSuperApplicationCall) + 1;
          
          appDelegateConfig.modResults.contents = 
            appDelegateContent.substring(0, insertionPoint) +
            registrationCode +
            appDelegateContent.substring(insertionPoint);
          
          console.log(`[UDPDirectModule] Added registration code to Swift AppDelegate.`);
        } else {
          console.warn(`[UDPDirectModule] Could not find insertion point in AppDelegate.swift.`);
        }
      } else {
        console.log(`[UDPDirectModule] Module registration already present in AppDelegate.swift.`);
      }
    } else {
      console.warn('[UDPDirectModule] AppDelegate is not Swift. Manual registration may be required.');
    }

    return appDelegateConfig;
  });
};

/**
 * Main plugin function that Expo will call
 */
module.exports = (config) => {
  console.log('[UDPDirectModule] Configuring UDPDirectModule for iOS');
  config = withUDPDirectModuleIOSSources(config);
  config = withUDPDirectModulePod(config);
  config = withUDPDirectModuleRegistration(config);
  return config;
}; 
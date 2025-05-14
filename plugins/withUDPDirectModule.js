/**
 * Expo config plugin for UDPDirect module
 * 
 * This plugin copies the UDPDirectModule from ios-custom-modules/UDPDirectModule to ios
 * as part of the Expo prebuild process, and sets it up as a local pod.
 * 
 * Usage in app.config.js:
 * ```
 * plugins: [
 *   require('./plugins').withUDPDirectModule
 * ]
 * ```
 */

const fs = require('fs');
const path = require('path');
const { withDangerousMod, withPodfile } = require('@expo/config-plugins');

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
      console.log(`[${MODULE_NAME}] Copying directory ${entry.name} recursively`);
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      console.log(`[${MODULE_NAME}] Copied ${entry.name} to ${destPath}`);
    }
  }
};

/**
 * Main plugin function that copies the UDPDirectModule from ios-custom-modules to ios
 */
const withUDPDirectModuleIOSSources = (config) => {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const iosDir = config.modRequest.platformProjectRoot;
      const projectRoot = config.modRequest.projectRoot;

      const sourceDir = path.join(projectRoot, SOURCE_DIR_RELATIVE_TO_PROJECT_ROOT);
      const destDir = path.join(iosDir, DEST_DIR_RELATIVE_TO_IOS_DIR);

      // Check if source directory exists
      if (!fs.existsSync(sourceDir)) {
        console.error(`[${MODULE_NAME}] Source directory ${sourceDir} does not exist`);
        return config;
      }

      console.log(`[${MODULE_NAME}] Source directory: ${sourceDir}`);
      console.log(`[${MODULE_NAME}] Destination directory: ${destDir}`);

      // Create destination directory if it doesn't exist
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      // Copy all files from source to destination
      const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
      for (const entry of entries) {
        const srcPath = path.join(sourceDir, entry.name);
        const destPath = path.join(destDir, entry.name);
        
        if (entry.isDirectory()) {
          copyDirRecursive(srcPath, destPath);
        } else {
          fs.copyFileSync(srcPath, destPath);
          console.log(`[${MODULE_NAME}] Copied ${entry.name} to ${destPath}`);
        }
      }
      
      return config;
    },
  ]);
};

/**
 * Add the UDPDirectModule to the Podfile
 */
const withUDPDirectModulePod = (config) => {
  return withPodfile(config, (config) => {
    const podFile = config.modResults.contents;

    // Check if pod is already there
    if (podFile.includes(`pod '${MODULE_NAME}'`)) {
      return config;
    }
    
    // Add pod to Podfile
    const podLine = `  pod '${MODULE_NAME}', :path => './${MODULE_NAME}' # Added by ${MODULE_NAME} plugin`;
    
    // Update the Podfile contents
    config.modResults.contents = podFile.replace(
      /target ['"](\w+)['"] do/g,
      `target '$1' do\n${podLine}`
    );
    
    console.log(`[${MODULE_NAME}] Added pod to Podfile: ${podLine}`);
    
    return config;
  });
};

/**
 * Update AppDelegate to properly register the UDPDirectModule
 */
const withUDPDirectModuleAppDelegate = (config) => {
  return withDangerousMod(config, [
    'ios',
    (config) => {
      const projectRoot = config.modRequest.projectRoot;
      const iosDir = config.modRequest.platformProjectRoot;
      const swiftAppDelegatePath = path.join(iosDir, 'lamaone', 'AppDelegate.swift');
      
      // Only handle Swift AppDelegate for now
      if (fs.existsSync(swiftAppDelegatePath)) {
        let appDelegateContent = fs.readFileSync(swiftAppDelegatePath, 'utf8');
        
        // Add registration code if it doesn't exist
        if (!appDelegateContent.includes('UDPDirectModuleRegister.register()')) {
          // Check Swift import first
          if (!appDelegateContent.includes('import UDPDirectModule')) {
            appDelegateContent = appDelegateContent.replace(
              /import.*$/m,
              '$&\nimport UDPDirectModule'
            );
          }
          
          // Add the registration code to extraModules
          if (appDelegateContent.includes('extraModules.append(')) {
            appDelegateContent = appDelegateContent.replace(
              /(extraModules\.append\(.*\))/,
              '$1\n        extraModules.append(UDPDirectModuleRegister.register())'
            );
            
            fs.writeFileSync(swiftAppDelegatePath, appDelegateContent);
            console.log(`[${MODULE_NAME}] Added registration code to Swift AppDelegate.`);
          }
        }
      } else {
        console.warn(`[${MODULE_NAME}] Swift AppDelegate not found at ${swiftAppDelegatePath}. Manual registration may be needed.`);
    }
      
      return config;
    },
  ]);
};

/**
 * Main plugin that combines all the modifications
 */
const withUDPDirectModule = (config) => {
  console.log(`[${MODULE_NAME}] Configuring UDPDirectModule for iOS`);
  config = withUDPDirectModuleIOSSources(config);
  config = withUDPDirectModulePod(config);
  config = withUDPDirectModuleAppDelegate(config);
  return config;
};

module.exports = withUDPDirectModule; 
/**
 * Expo config plugin for UDP module
 * 
 * This plugin copies the UDP module from ios-custom-modules/UDPModule to ios
 * as part of the Expo prebuild process, and sets it up as a local pod.
 * 
 * Usage in app.config.js:
 * ```
 * plugins: [
 *   require('./plugins').withUDPModule
 * ]
 * ```
 */

const fs = require('fs');
const path = require('path');
const { withDangerousMod, withAppDelegate, withPodfile, withXcodeProject } = require('@expo/config-plugins');

// Only the UDPModule is managed by this plugin
const MODULE_NAME = 'UDPModule';
const SOURCE_DIR_RELATIVE_TO_PROJECT_ROOT = path.join('ios-custom-modules', MODULE_NAME);
const DEST_DIR_RELATIVE_TO_IOS_DIR = MODULE_NAME; // Place it in ios/UDPModule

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
      console.log(`[${MODULE_NAME}] Copied ${srcPath} to ${destPath}`);
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

/**
 * Main plugin function that copies the UDPModule from ios-custom-modules to ios
 */
const withUDPModuleIOSSources = (config) => {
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

      // Check if Fix directory exists and copy it
      const fixSourceDir = path.join(sourceDir, 'Fix');
      if (fs.existsSync(fixSourceDir)) {
        const fixDestDir = path.join(destDir, 'Fix');
        if (!fs.existsSync(fixDestDir)) {
          fs.mkdirSync(fixDestDir, { recursive: true });
        }
        
        // Copy each file in the Fix directory individually so we can log them
        const fixFiles = fs.readdirSync(fixSourceDir);
        for (const file of fixFiles) {
          const fixSourceFile = path.join(fixSourceDir, file);
          const fixDestFile = path.join(fixDestDir, file);
          fs.copyFileSync(fixSourceFile, fixDestFile);
          console.log(`[${MODULE_NAME}] Copied ${fixSourceFile} to ${fixDestFile}`);
        }
        
        console.log(`[${MODULE_NAME}] Copied directory Fix recursively`);
      }

      // Copy all files from source to destination
      const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === 'Fix') {
          console.log(`[${MODULE_NAME}] Skipping 'Fix' directory in main loop as it's handled separately.`);
          continue; // Skip Fix directory, already copied
        }
        
        const srcPath = path.join(sourceDir, entry.name);
        const destPath = path.join(destDir, entry.name);

        if (entry.name === 'RCTModuleProviderProtocol.h') {
          console.log(`[${MODULE_NAME}] DEBUG: Processing ${entry.name}.`);
          console.log(`[${MODULE_NAME}] DEBUG: Source path: ${srcPath}`);
          console.log(`[${MODULE_NAME}] DEBUG: Destination path: ${destPath}`);
          try {
            console.log(`[${MODULE_NAME}] DEBUG: Attempting to copy ${entry.name}...`);
            fs.copyFileSync(srcPath, destPath);
            console.log(`[${MODULE_NAME}] DEBUG: SUCCESSFULLY copied ${entry.name} to ${destPath}`);
            // You could add a read-back check here if needed:
            // const content = fs.readFileSync(destPath, 'utf-8');
            // console.log(`[${MODULE_NAME}] DEBUG: Snippet of copied ${entry.name}: ${content.substring(0, 70)}...`);
          } catch (e) {
            console.error(`[${MODULE_NAME}] DEBUG: ERROR copying ${entry.name}:`, e);
          }
        } else if (entry.isDirectory()) {
          // console.log(`[${MODULE_NAME}] Copying directory ${entry.name} recursively`); // Original log
          copyDirRecursive(srcPath, destPath);
        } else {
          // console.log(`[${MODULE_NAME}] Copied ${entry.name} to ${destPath}`); // Original log
          fs.copyFileSync(srcPath, destPath);
           console.log(`[${MODULE_NAME}] Copied file (non-debug path) ${entry.name} to ${destPath}`);
        }
      }
      
      return config;
    },
  ]);
};

/**
 * Add the UDPModule to the Podfile
 */
const withUDPModulePod = (config) => {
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
 * Update AppDelegate to properly register the UDPModule
 */
const withUDPModuleAppDelegate = (config) => {
  return withAppDelegate(config, (config) => {
    const appDelegate = config.modResults.contents;

    // Check if we're dealing with Swift or Objective-C
    if (appDelegate.includes('import SwiftUI') || appDelegate.includes('import UIKit')) {
      // Swift AppDelegate
      if (!appDelegate.includes('UDPModule')) {
        const importStatement = `import UDPModule`;
      const registrationCode = `
        // Register UDPModule with React Native
        extraModules.append(UDPModuleRegister.register()) 
        `;
        
        // Add the import statement at the top of the file
        let modifiedAppDelegate = appDelegate;
        if (!modifiedAppDelegate.includes(importStatement)) {
          modifiedAppDelegate = modifiedAppDelegate.replace(
            /(import (UIKit|SwiftUI|React|ExpoModulesCore).+\n)/,
            `$1import UDPModule\n`
          );
        }
        
        // Add the registration code
        if (!modifiedAppDelegate.includes('UDPModuleRegister.register()')) {
          // For ExpoAppDelegate style
          if (modifiedAppDelegate.includes('extraModules.append(')) {
            modifiedAppDelegate = modifiedAppDelegate.replace(
              /(extraModules\.append\(.*\))/g,
              `$1\n        // Register UDPModule with React Native\n        extraModules.append(UDPModuleRegister.register())`
            );
          }
          // For AppDelegate style
          else if (modifiedAppDelegate.includes('getExtraModules() ->')) {
            modifiedAppDelegate = modifiedAppDelegate.replace(
              /(getExtraModules\(\) -> \[RCTBridgeModule\][\s\S]*?\[)([\s\S]*?)(\])/,
              `$1$2,\n      // Register UDPModule with React Native\n      UDPModuleRegister.register()\n$3`
            );
          }
        }
        
        config.modResults.contents = modifiedAppDelegate;
        console.log(`[${MODULE_NAME}] Added registration code to Swift AppDelegate.`);
      }
    } else {
      // Objective-C AppDelegate
      if (!appDelegate.includes('#import "UDPModuleRegistry.h"')) {
        // Find the bridge setup and add our module to it
        const importStatement = `#import "UDPModuleRegistry.h"`;
        
        // Add the import near the top
        let modifiedAppDelegate = appDelegate;
        if (!modifiedAppDelegate.includes(importStatement)) {
          modifiedAppDelegate = modifiedAppDelegate.replace(
            /#import <React\/RCTBridgeDelegate\.h>/,
            `#import <React/RCTBridgeDelegate.h>\n${importStatement}`
          );
        }
        
        // Add initialization code for the module
        if (!modifiedAppDelegate.includes('[UDPModuleRegistry registerModules]')) {
          const didFinishLaunchingMethod = modifiedAppDelegate.match(/- \(BOOL\)application:.*didFinishLaunchingWithOptions:.*?\{[\s\S]*?\}/);
          if (didFinishLaunchingMethod) {
            const originalMethod = didFinishLaunchingMethod[0];
            const modifiedMethod = originalMethod.replace(
              /(\[RCTBridgeModule startBridge\]|\[ReactNative initializeCore\]|RCTBridge\s+\*bridge\s+=|return YES;)/,
              `  // Initialize UDPModule\n  [UDPModuleRegistry registerModules];\n\n  $1`
            );
            modifiedAppDelegate = modifiedAppDelegate.replace(originalMethod, modifiedMethod);
          }
        }
        
        config.modResults.contents = modifiedAppDelegate;
        console.log(`[${MODULE_NAME}] Added UDPModule import to bridging header`);
      }
    }

    return config;
  });
};

/**
 * Main plugin that combines all the modifications
 */
const withUDPModule = (config) => {
  console.log(`[${MODULE_NAME}] Configuring UDP module for iOS`);
  config = withUDPModuleIOSSources(config);
  config = withUDPModulePod(config);
  config = withUDPModuleAppDelegate(config);
  return config;
};

module.exports = withUDPModule; 
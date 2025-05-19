/**
 * Expo config plugin for UDPDirectModule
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
const { withDangerousMod, withAppDelegate, withPodfile, withInfoPlist } = require('@expo/config-plugins');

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
 * Update AppDelegate to register UDPDirectModule
 * 
 * Note: With RCT_EXPORT_MODULE added to UDPDirectModuleTurboProvider in UDPModuleTurbo.mm,
 * this explicit registration in AppDelegate is technically redundant, as React Native will
 * automatically register the module. However, we keep it for backward compatibility and as
 * a fallback mechanism in case the auto-registration fails for any reason.
 */
const withUDPDirectModuleRegistration = (config) => {
  return withAppDelegate(config, (appDelegateConfig) => {
    const appDelegate = appDelegateConfig.modResults.contents;

    // Check if module import already exists
    if (!appDelegate.includes('#import "UDPDirectModuleRegister.h"') && 
        !appDelegate.includes('@import UDPDirectModule;')) {
      
      // Find the import section and add our import
      const importRegex = /#import.*$/m;
      const importMatch = appDelegate.match(importRegex);
      
      if (importMatch) {
        // Add import to existing imports
        appDelegateConfig.modResults.contents = appDelegate.replace(
          importRegex,
          `${importMatch[0]}\n#import "UDPDirectModuleRegister.h"`
        );
        
        console.log('[UDPDirectModule] Added import to AppDelegate');
      }
    }
    
    // Look for didFinishLaunchingWithOptions and add module registration
    if (!appDelegate.includes('[UDPDirectModuleRegister registerWithBridge:') && 
        appDelegate.includes('didFinishLaunchingWithOptions')) {
      
      // Find the RCTBridge initialization
      const bridgeRegex = /RCTBridge\s+\*bridge\s*=\s*\[\[RCTBridge\s+alloc\]\s+initWithDelegate/;
      const bridgeMatch = appDelegate.match(bridgeRegex);
      
      if (bridgeMatch) {
        // Add our registration after bridge initialization
        const regex = /(\s*)(\[bridge setJSModuleRegistry)/;
        const match = appDelegate.match(regex);
        
        if (match) {
          const indent = match[1];
          appDelegateConfig.modResults.contents = appDelegate.replace(
            regex,
            `${indent}// Register UDPDirectModule (redundant with RCT_EXPORT_MODULE but kept for backward compatibility)\n${indent}[UDPDirectModuleRegister registerWithBridge:bridge];\n${indent}${match[2]}`
          );
          
          console.log('[UDPDirectModule] Added module registration to AppDelegate');
        }
      }
    }
    
    console.log(`[UDPDirectModule] UDPDirectModule is registered via React Native TurboModule system`);
    
    return appDelegateConfig;
  });
};

/**
 * Add network permissions to Info.plist
 */
const withUDPNetworkPermissions = (config) => {
  return withInfoPlist(config, (config) => {
    // Add local network usage description
    if (!config.modResults.NSLocalNetworkUsageDescription) {
      config.modResults.NSLocalNetworkUsageDescription = 
        'This app needs access to the local network for discovery and UDP communication';
      console.log('[UDPDirectModule] Added NSLocalNetworkUsageDescription to Info.plist');
    }
    
    // Add Bonjour services - needed for local network discovery
    if (!config.modResults.NSBonjourServices) {
      config.modResults.NSBonjourServices = ['_udp._tcp'];
      console.log('[UDPDirectModule] Added NSBonjourServices to Info.plist');
    } else if (!config.modResults.NSBonjourServices.includes('_udp._tcp')) {
      config.modResults.NSBonjourServices.push('_udp._tcp');
      console.log('[UDPDirectModule] Added _udp._tcp to NSBonjourServices in Info.plist');
    }
    
    // Enable network client capability
    if (!config.modResults.UIRequiresPersistentWiFi) {
      config.modResults.UIRequiresPersistentWiFi = true;
      console.log('[UDPDirectModule] Added UIRequiresPersistentWiFi to Info.plist');
    }
    
    // Allow arbitrary loads for development
    if (!config.modResults.NSAppTransportSecurity) {
      config.modResults.NSAppTransportSecurity = {
        NSAllowsArbitraryLoads: true
      };
      console.log('[UDPDirectModule] Added NSAppTransportSecurity settings to Info.plist');
    } else if (!config.modResults.NSAppTransportSecurity.NSAllowsArbitraryLoads) {
      config.modResults.NSAppTransportSecurity.NSAllowsArbitraryLoads = true;
      console.log('[UDPDirectModule] Added NSAllowsArbitraryLoads to NSAppTransportSecurity in Info.plist');
    }
    
    return config;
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
  config = withUDPNetworkPermissions(config);
  return config;
}; 
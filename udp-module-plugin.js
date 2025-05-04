/**
 * Expo config plugin for UDP module
 * 
 * This plugin copies the UDP module from ios-custom-modules to ios
 * as part of the Expo prebuild process.
 * 
 * Usage in app.config.js:
 * ```
 * plugins: [
 *   './udp-module-plugin.js'
 * ]
 * ```
 */

const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('@expo/config-plugins');

// Only the UDPModule is managed by this plugin
const MODULE_NAME = 'UDPModule';

/**
 * Copy the UDPModule from ios-custom-modules to the ios project directory.
 * Use simple, reliable fs.cpSync for copying.
 */
const withUDPModuleIOS = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      try {
        const projectRoot = config.modRequest.projectRoot;
        const sourceDir = path.join(projectRoot, 'ios-custom-modules', MODULE_NAME);
        const destDir = path.join(projectRoot, 'ios', MODULE_NAME);
        
        console.log(`\n=== UDP Module Setup ===`);
        console.log(`Source: ${sourceDir}`);
        console.log(`Destination: ${destDir}`);
        
        // 1. Check if source exists
        if (!fs.existsSync(sourceDir)) {
          throw new Error(`Source directory not found: ${sourceDir}`);
        }
        
        // 2. Safely remove destination if it exists
        if (fs.existsSync(destDir)) {
          console.log(`Removing existing destination directory...`);
          fs.rmSync(destDir, { recursive: true, force: true });
        }
        
        // 3. Create parent directory if needed
        const parentDir = path.dirname(destDir);
        if (!fs.existsSync(parentDir)) {
          fs.mkdirSync(parentDir, { recursive: true });
        }
        
        // 4. Simple, reliable copy - NO MODIFICATIONS
        console.log(`Copying module files...`);
        fs.cpSync(sourceDir, destDir, { recursive: true });
        
        // 5. Verify important files were copied correctly
        const criticalFiles = ['UDPModule.h', 'UDPModule.mm', 'UDPModuleRegistry.m', 'UDPModuleTurboModuleProvider.mm'];
        for (const file of criticalFiles) {
          const destFile = path.join(destDir, file);
          if (!fs.existsSync(destFile)) {
            console.error(`ERROR: Failed to copy ${file}`);
            throw new Error(`Failed to copy critical file: ${file}`);
          } else {
            const stats = fs.statSync(destFile);
            if (stats.size === 0) {
              console.error(`ERROR: File ${file} was copied but is empty`);
              throw new Error(`Critical file is empty: ${file}`);
            } else {
              console.log(`✅ ${file} copied successfully (${stats.size} bytes)`);
            }
          }
        }
        
        console.log(`✅ UDP Module Setup Complete`);
        return config;
      } catch (error) {
        console.error(`\n❌ UDP Module Setup Failed: ${error.message}`);
        console.error(error);
        // Don't fail the build - just log the error
        return config;
      }
    },
  ]);
};

/**
 * Main config plugin function - simplified to just do the core module copy
 */
module.exports = (config) => {
  return withUDPModuleIOS(config);
}; 
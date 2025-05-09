/**
 * Setup script for local UDP module integration
 * 
 * This script ensures the local UDP modules are properly configured and linked
 * to the native code in ios-custom-modules and android-custom-modules by
 * copying the source files into the respective module directories.
 */

const fs = require('fs-extra'); // Using fs-extra for easier recursive copying
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const IOS_CUSTOM_MODULES_DIR = path.join(ROOT_DIR, 'ios-custom-modules');
const ANDROID_CUSTOM_MODULES_DIR = path.join(ROOT_DIR, 'android-custom-modules');

const UDP_MODULE_DIR = path.join(ROOT_DIR, 'udp-module');
const UDP_DIRECT_MODULE_DIR = path.join(ROOT_DIR, 'udp-direct-module');

const IOS_PROJECT_DIR = path.join(ROOT_DIR, 'ios');

// Helper function to copy native source files
const copyNativeSources = (moduleName, modulePath, customIosSubDir, androidPackagePath) => {
  console.log(`Copying native sources for ${moduleName}...`);

  // iOS sources
  const iosSource = path.join(IOS_CUSTOM_MODULES_DIR, customIosSubDir);
  const iosDest = path.join(modulePath, 'ios');
  if (fs.existsSync(iosSource)) {
    fs.ensureDirSync(iosDest);
    fs.copySync(iosSource, iosDest, { overwrite: true });
    console.log(`Copied iOS sources from ${iosSource} to ${iosDest}`);
  } else {
    console.warn(`Warning: iOS source directory not found for ${moduleName} at ${iosSource}`);
  }

  // Android sources
  const androidSourceDir = path.join(ANDROID_CUSTOM_MODULES_DIR, 'src', 'main', 'java', ...androidPackagePath.split('/'));
  const androidDestDir = path.join(modulePath, 'android', 'src', 'main', 'java', ...androidPackagePath.split('/'));
  
  if (fs.existsSync(androidSourceDir)) {
    fs.ensureDirSync(androidDestDir);
    // Copy all .kt or .java files from the source to destination
    fs.readdirSync(androidSourceDir).forEach(file => {
      if (file.endsWith('.kt') || file.endsWith('.java')) {
        fs.copySync(path.join(androidSourceDir, file), path.join(androidDestDir, file), { overwrite: true });
        console.log(`Copied Android source ${file} to ${androidDestDir}`);
      }
    });
  } else {
    console.warn(`Warning: Android source directory not found for ${moduleName} at ${androidSourceDir}`);
  }
  
  // Copy AndroidManifest.xml to the module's android/src/main directory
  const androidManifestSource = path.join(ANDROID_CUSTOM_MODULES_DIR, 'src', 'main', 'AndroidManifest.xml');
  const androidManifestDest = path.join(modulePath, 'android', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(androidManifestSource)) {
    fs.copySync(androidManifestSource, androidManifestDest, { overwrite: true });
    console.log(`Copied AndroidManifest.xml for ${moduleName} to ${androidManifestDest}`);
  } else {
      console.warn(`Warning: AndroidManifest.xml not found for ${moduleName} at ${androidManifestSource} - this module might not have one or it needs to be created.`);
  }
};

// Main script
const main = async () => {
  try {
    console.log('Setting up local UDP modules...');

    // Ensure custom modules directories exist
    if (!fs.existsSync(IOS_CUSTOM_MODULES_DIR) || !fs.existsSync(ANDROID_CUSTOM_MODULES_DIR)) {
      console.error('Error: Custom iOS or Android modules directory not found. Please ensure these exist.');
      return false;
    }

    // Setup UDPModule
    const udpModuleAndroidPackage = 'one/refinio/lama';
    fs.ensureDirSync(path.join(UDP_MODULE_DIR, 'ios'));
    fs.ensureDirSync(path.join(UDP_MODULE_DIR, 'android', 'src', 'main', 'java', ...udpModuleAndroidPackage.split('/')));
    copyNativeSources('UDPModule', UDP_MODULE_DIR, 'UDPModule', udpModuleAndroidPackage);

    // Setup UDPDirectModule
    const udpDirectModuleAndroidPackage = 'one/refinio/lama/direct';
    fs.ensureDirSync(path.join(UDP_DIRECT_MODULE_DIR, 'ios'));
    fs.ensureDirSync(path.join(UDP_DIRECT_MODULE_DIR, 'android', 'src', 'main', 'java', ...udpDirectModuleAndroidPackage.split('/')));
    copyNativeSources('UDPDirectModule', UDP_DIRECT_MODULE_DIR, 'UDPDirectModule', udpDirectModuleAndroidPackage);

    // If iOS directory exists, run pod install
    if (fs.existsSync(IOS_PROJECT_DIR)) {
      console.log('Running pod install to update iOS dependencies...');
      try {
        execSync('cd ios && pod install', { stdio: 'inherit' });
        console.log('Pod install completed successfully');
      } catch (error) {
        console.error('Error running pod install:', error);
        // Do not exit, as the rest of the setup might be useful for Android
      }
    } else {
      console.log('iOS project directory does not exist yet. Run prebuild to generate it.');
    }

    console.log('Local UDP modules setup completed successfully.');
    return true;
  } catch (error) {
    console.error('Error setting up local UDP modules:', error);
    return false;
  }
};

// Run the main function
if (require.main === module) {
  main().then(success => {
    process.exit(success ? 0 : 1);
  });
}

module.exports = main; 
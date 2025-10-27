const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/**
 * Fix Expo configure script to not use login shell (which breaks in Xcode sandbox)
 *
 * The issue: Expo generates a build phase script that uses `bash -l -c` to run
 * expo-configure-project.sh. The -l flag loads the user's shell profile, which
 * may include Homebrew that tries to access /bin/ps - not allowed in Xcode's sandbox.
 *
 * Additionally, pod-installed files may have extended attributes (quarantine flags)
 * that prevent them from being read in the sandbox.
 *
 * The fix:
 * 1. Change `bash -l -c` to `bash -c` in the Xcode project file
 * 2. Remove extended attributes from the expo-configure-project.sh script
 */
const withExpoConfigureFix = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectPath = path.join(
        config.modRequest.platformProjectRoot,
        config.modRequest.projectName + '.xcodeproj',
        'project.pbxproj'
      );

      // Fix 1: Change bash -l -c to bash -c
      if (fs.existsSync(projectPath)) {
        let projectFile = fs.readFileSync(projectPath, 'utf8');
        const before = projectFile;
        projectFile = projectFile.replace(/bash -l -c/g, 'bash -c');

        if (projectFile !== before) {
          fs.writeFileSync(projectPath, projectFile, 'utf8');
          console.log('[withExpoConfigureFix] Fixed Expo configure script to not use login shell');
        }
      }

      // Fix 2: Remove extended attributes from expo-configure-project.sh
      const expoConfigureScriptPath = path.join(
        config.modRequest.platformProjectRoot,
        'Pods/Target Support Files/Pods-' + config.modRequest.projectName,
        'expo-configure-project.sh'
      );

      if (fs.existsSync(expoConfigureScriptPath)) {
        try {
          execSync(`xattr -cr "${expoConfigureScriptPath}"`, { stdio: 'ignore' });
          console.log('[withExpoConfigureFix] Removed extended attributes from expo-configure-project.sh');
        } catch (error) {
          // Ignore errors - attributes may not exist
        }
      }

      return config;
    },
  ]);
};

module.exports = withExpoConfigureFix;

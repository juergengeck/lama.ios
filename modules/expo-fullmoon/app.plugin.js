const { ConfigPlugin, createRunOncePlugin, withDangerousMod } = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');
const fs = require('fs');
const path = require('path');

// This plugin will run before the build process and generate the necessary configuration
const withExpoFullmoon = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const projectRoot = config.modRequest.platformProjectRoot;
      const podfilePath = path.join(projectRoot, 'Podfile');
      
      // Ensure the ExpoFullmoon module is properly configured in Podfile
      if (fs.existsSync(podfilePath)) {
        const podfileContent = fs.readFileSync(podfilePath, 'utf8');
        if (!podfileContent.includes('pod \'ExpoFullmoon\'')) {
          const newContent = podfileContent.replace(
            /target 'lamaone' do/,
            `target 'lamaone' do\n  pod 'ExpoFullmoon', :path => '../modules/expo-fullmoon'`
          );
          fs.writeFileSync(podfilePath, newContent);
        }
      }

      // Generate the modules provider file
      const targetFile = path.join(projectRoot, 'Pods/Target Support Files/Pods-lamaone/ExpoModulesProvider.swift');
      const entitlementsFile = path.join(projectRoot, 'lamaone/lamaone.entitlements');
      
      // Use node directly to generate the configuration
      const nodePath = process.env.NODE_BINARY || 'node';
      require('child_process').execSync(
        `${nodePath} --no-warnings --eval "require(require.resolve('expo-modules-autolinking', { paths: [require.resolve('expo/package.json')] }))(process.argv.slice(1))" generate-modules-provider --target "${targetFile}" --entitlement "${entitlementsFile}" --platform "apple"`,
        { stdio: 'inherit' }
      );

      return config;
    },
  ]);
};

module.exports = createRunOncePlugin(withExpoFullmoon, 'expo-fullmoon', '1.0.0'); 
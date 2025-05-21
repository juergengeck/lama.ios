const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const UDPModuleTargetName = 'UDPModule';
const UDPDirectModuleTargetName = 'UDPDirectModule';
const LlamaRnTargetName = 'llama-rn'; // Add llama-rn target name

// Additional header paths needed for native modules with the new architecture
const requiredHeaderSearchPaths = [
  '\"$(PODS_ROOT)/Headers/Public/ReactCommon\"',       // Basic ReactCommon headers
  '\"$(PODS_ROOT)/Headers/Public/React-jsi\"',         // JSI headers
  '\"$(PODS_ROOT)/Headers/Public/React-Core\"',        // React Core headers
  '\"$(PODS_ROOT)/../../node_modules/react-native/ReactCommon\"', // ReactCommon from node_modules
  '\"$(PODS_ROOT)/../../node_modules/react-native/ReactCommon/jsi\"', // JSI from node_modules
  '\"$(PODS_ROOT)/../../node_modules/react-native/ReactCommon/react/nativemodule/core\"' // TurboModule core
];

// Unique marker for our addition to avoid adding it multiple times
const headerPatchMarker = '# Add header search paths for UDP and Llama modules (withUdpHeaderPaths)';

const UDP_HEADER_PLUGIN_NAME = "with-udp-header-paths";

/**
 * This plugin adds proper header search paths for UDP modules
 * to ensure compatibility with React Native's new architecture.
 */
const withUdpHeaderPaths = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      console.log("🔧 Applying UDP TurboModule header paths for iOS...");
      
      // Now, let's modify the app.json to make sure our plugins are applied correctly
      const appJsonPath = path.join(config.modRequest.projectRoot, 'app.json');
      if (fs.existsSync(appJsonPath)) {
        try {
          const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
          
          // Ensure expo.plugins section exists
          if (!appJson.expo) appJson.expo = {};
          if (!appJson.expo.plugins) appJson.expo.plugins = [];
          
          // Check if our plugins are already present
          const hasUdpHeaderPaths = appJson.expo.plugins.some(plugin => 
            typeof plugin === 'string' ? plugin === "./plugins/withUdpHeaderPaths" : 
            (plugin[0] === "./plugins/withUdpHeaderPaths" || plugin.name === "withUdpHeaderPaths"));
          
          if (!hasUdpHeaderPaths) {
            // Add our plugin
            appJson.expo.plugins.push("./plugins/withUdpHeaderPaths");
            
            // Write the updated app.json
            fs.writeFileSync(appJsonPath, JSON.stringify(appJson, null, 2));
            console.log("✅ Added withUdpHeaderPaths plugin to app.json");
          } else {
            console.log("✅ withUdpHeaderPaths plugin already in app.json");
          }
        } catch (error) {
          console.error("❌ Error modifying app.json:", error);
        }
      }

      // We've commented out direct Podfile modifications since they would be overwritten
      // Instead, we've updated the UDPDirectModule.podspec with comprehensive header paths
      console.log("✅ Using UDPDirectModule.podspec header search paths instead of Podfile modifications");
      console.log("🔍 Make sure that ios-custom-modules/UDPDirectModule/UDPDirectModule.podspec has the necessary header paths");
      
      return config;
    },
  ]);
};

module.exports = withUdpHeaderPaths; 
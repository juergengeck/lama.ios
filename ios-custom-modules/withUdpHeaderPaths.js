const { createRunOncePlugin, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const UDP_HEADER_PLUGIN_NAME = "with-udp-header-paths";

const withUdpHeaderPaths = (config) => {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      console.log("🔧 Applying UDP TurboModule header paths for iOS...");
      // const platformProjectRoot = config.modRequest.platformProjectRoot;
      // const podfilePath = path.join(platformProjectRoot, 'Podfile');
      
      // if (fs.existsSync(podfilePath)) {
      //   let podfileContent = fs.readFileSync(podfilePath, 'utf8');
      //   const hookMarker = "# UDP TurboModule Header Paths (managed by withUdpHeaderPaths)";
        
      //   if (!podfileContent.includes(hookMarker)) {
      //     // Add appropriate header search paths for UDPDirectModule
      //     const udpHeadersHook = `
      // ${hookMarker}
      // pre_install do |installer|
      //   # Add React Native TurboModule header paths for UDPDirectModule
      //   Pod::Spec.new do |spec|
      //     spec.name = 'UDPDirectModule'
      //     spec.header_mappings_dir = './'
      //     # React Native 0.79 TurboModule compliant header search paths
      //     spec.compiler_flags = [
      //       '-DRCT_NEW_ARCH_ENABLED=1',
      //       '-DRN_FABRIC_ENABLED'
      //     ].join(' ')
      //     spec.pod_target_xcconfig = {
      //       'HEADER_SEARCH_PATHS' => [
      //         '\"$(PODS_ROOT)/boost\"',
      //         '\"$(PODS_ROOT)/Headers/Private/React-Core\"',
      //         '\"$(PODS_ROOT)/Headers/Public/React-Codegen\"',
      //         '\"$(PODS_ROOT)/Headers/Public/ReactCommon\"',
      //         '\"$(PODS_ROOT)/Headers/Public/React-RCTFabric\"',
      //         '\"$(PODS_ROOT)/DoubleConversion\"',
      //         '\"$(PODS_ROOT)/Headers/Public/React-graphics\"'
      //       ].join(' '),
      //       'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20'
      //     }
      //   end
      // end
      // `;
          
      //   // Check if there's already a pre_install hook
      //   if (podfileContent.includes("pre_install do |installer|")) {
      //     // Find the end of the pre_install block
      //     const preInstallMatch = podfileContent.match(/pre_install\\s+do\\s+\|installer\|(.*?)end/s);
      //     if (preInstallMatch) {
      //       // Insert our hook's content right before the end of the existing pre_install
      //       const existingBlock = preInstallMatch[0];
      //       const insertPoint = existingBlock.lastIndexOf("end");
      //       const modifiedBlock = existingBlock.slice(0, insertPoint) + "\\n  # Added by UDP Header Paths Fix\\n  Pod::Spec.new do |spec|\\n    spec.name = 'UDPDirectModule'\\n    spec.header_mappings_dir = './'\\n    # React Native 0.79 TurboModule compliant header search paths\\n    spec.compiler_flags = [\\n      '-DRCT_NEW_ARCH_ENABLED=1',\\n      '-DRN_FABRIC_ENABLED'\\n    ].join(' ')\\n    spec.pod_target_xcconfig = {\\n      'HEADER_SEARCH_PATHS' => [\\n        '\\\"$(PODS_ROOT)/boost\\\"',\\n        '\\\"$(PODS_ROOT)/Headers/Private/React-Core\\\"',\\n        '\\\"$(PODS_ROOT)/Headers/Public/React-Codegen\\\"',\\n        '\\\"$(PODS_ROOT)/Headers/Public/ReactCommon\\\"',\\n        '\\\"$(PODS_ROOT)/Headers/Public/React-RCTFabric\\\"',\\n        '\\\"$(PODS_ROOT)/DoubleConversion\\\"',\\n        '\\\"$(PODS_ROOT)/Headers/Public/React-graphics\\\"'\\n      ].join(' '),\\n      'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20'\\n    }\\n  end\\n\\n  " + existingBlock.slice(insertPoint);
              
      //       podfileContent = podfileContent.replace(existingBlock, modifiedBlock);
      //     } else {
      //       // Just append our hook
      //       podfileContent = udpHeadersHook + "\\n" + podfileContent;
      //     }
      //   } else {
      //     // No existing pre_install, add ours
      //     podfileContent = udpHeadersHook + "\\n" + podfileContent;
      //   }
          
      //   fs.writeFileSync(podfilePath, podfileContent);
      //   console.log("✅ Added/Modified UDP TurboModule header paths in Podfile");
      // } else {
      //   console.log("ℹ️ UDP TurboModule header paths already present in Podfile (or Podfile not found).");
      // }
      console.log("ℹ️ Podfile modification for UDP Header Paths is currently BYPASSED in withUdpHeaderPaths.js. Ensure UDPDirectModule.podspec has correct paths.");
      
      // Add package.json update to include module export in codegenConfig
      const packageJsonPath = path.join(config.modRequest.projectRoot, 'package.json');
      if (fs.existsSync(packageJsonPath)) {
        const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
        
        // Check if we need to update codegenConfig
        if (!packageJson.codegenConfig) {
          packageJson.codegenConfig = {
            name: "AppSpecs",
            type: "modules",
            jsSrcsDir: "specs"
          };
        }
        
        // Add iOS module provider if missing
        if (!packageJson.codegenConfig.ios) {
          packageJson.codegenConfig.ios = {
            modulesProvider: {}
          };
        } else if (!packageJson.codegenConfig.ios.modulesProvider) {
          packageJson.codegenConfig.ios.modulesProvider = {};
        }
        
        // Add UDPDirectModuleTurboProvider
        if (!packageJson.codegenConfig.ios.modulesProvider.UDPDirectModule) {
          packageJson.codegenConfig.ios.modulesProvider.UDPDirectModule = "UDPDirectModuleTurboProvider";
          // Write back the updated package.json
          fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));
          console.log("✅ Added UDPDirectModule to codegenConfig in package.json");
        } else {
          console.log("ℹ️ UDPDirectModule already present in codegenConfig.");
        }
      }
      
      console.log("✅ UDP TurboModule Header Paths applied successfully.");
      return config;
    },
  ]);
};

module.exports = createRunOncePlugin(withUdpHeaderPaths, UDP_HEADER_PLUGIN_NAME, "1.0.0"); 
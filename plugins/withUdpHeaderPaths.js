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

/**
 * This plugin adds proper header search paths for UDP modules
 * to ensure compatibility with React Native's new architecture.
 */
const withUdpHeaderPaths = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      try {
        console.log('🔍 Setting up UDP module header search paths');
        
        const iosDir = path.join(config.modRequest.platformProjectRoot);
        const podfilePath = path.join(iosDir, 'Podfile');
        
        if (fs.existsSync(podfilePath)) {
          let podfileContent = fs.readFileSync(podfilePath, 'utf8');
          
          // Check if we already added UDP header paths
          if (!podfileContent.includes('# UDP Module-specific header paths')) {
            console.log('✏️ Adding UDP module header search paths to Podfile');
            
            // Add UDP header paths configuration
            podfileContent = podfileContent.replace(
              /post_install do \|installer\|/,
              `post_install do |installer|
    # UDP Module-specific header paths
    installer.pods_project.targets.each do |target|
      if ['UDPModule', 'UDPDirectModule'].include?(target.name)
        target.build_configurations.each do |config|
          # Add UDP module headers
          udp_header_paths = config.build_settings['HEADER_SEARCH_PATHS'] || '$(inherited)'
          if udp_header_paths.is_a?(String)
            udp_header_paths = udp_header_paths.split(' ')
          end
          
          # Add specific paths needed for UDP modules
          paths_to_add = [
            '"$(PODS_ROOT)/Headers/Public/React-RCTNetwork"',
            '"$(PODS_ROOT)/Headers/Public/React-TurboModule"',
            '"$(PODS_ROOT)/Headers/Public/RCTTypeSafety"',
            '"$(PODS_ROOT)/Headers/Public/React-jsi"',
            '"$(PODS_ROOT)/Headers/Public/ReactCommon"',
            '"$(PODS_ROOT)/Headers/Public/RCTDeprecation"'
          ]
          
          paths_to_add.each do |path|
            udp_header_paths << path unless udp_header_paths.include?(path)
          end
          
          config.build_settings['HEADER_SEARCH_PATHS'] = udp_header_paths
          
          # Also ensure proper preprocessor macro for TurboModule
          if !config.build_settings['GCC_PREPROCESSOR_DEFINITIONS']
            config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = ['$(inherited)']
          end
          
          unless config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'].include?('RCT_NEW_ARCH_ENABLED=1')
            config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] << 'RCT_NEW_ARCH_ENABLED=1'
          end
        end
      end
    end`
            );
            
            fs.writeFileSync(podfilePath, podfileContent);
            console.log('✅ Successfully added UDP module header paths to Podfile');
          } else {
            console.log('✅ UDP module header paths already present in Podfile');
          }
        } else {
          console.log('❌ Could not find Podfile to patch');
        }
      } catch (error) {
        console.error('❌ Error applying UDP header paths fix:', error);
      }
      
      return config;
    },
  ]);
};

module.exports = withUdpHeaderPaths; 
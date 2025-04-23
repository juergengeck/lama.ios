const { withPlugins, withDangerousMod, createRunOncePlugin } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

// Track if we've already processed the Podfile
let podfileProcessed = false;

/**
 * Plugin to completely disable llama.rn in favor of our custom LlamaRNModule
 */
const withLlamaRnDisabled = (config) => {
  // First apply our iOS modifications
  return withPlugins(config, [
    // iOS module setup with Podfile modifications
    (config) => {
      return withDangerousMod(config, [
        'ios',
        async (config) => {
          // Skip if we've already processed the Podfile
          if (podfileProcessed) {
            return config;
          }
          
          console.log('🦙 Disabling llama.rn auto-linking plugin...');
          
          // Get the path to the generated Podfile
          const iosProjectRoot = path.join(config.modRequest.platformProjectRoot);
          const podfilePath = path.join(iosProjectRoot, 'Podfile');
          
          // Check if the Podfile exists (it should after prebuild)
          if (!fs.existsSync(podfilePath)) {
            console.warn('⚠️ Podfile not found, skipping llama.rn disabling');
            return config;
          }
          
          try {
            // Read the current Podfile content
            let podfileContent = fs.readFileSync(podfilePath, 'utf8');
            
            // Remove any auto-linked llama-rn
            podfileContent = podfileContent.replace(/\s*pod ['"]llama-rn['"].*$/gm, '');
            podfileContent = podfileContent.replace(/\s*# Add the llama-rn pod.*$/gm, '');
            
            // Add reject filter for llama.rn in the config
            if (!podfileContent.includes('reject! { |pkg| pkg[:name] == "llama.rn" }')) {
              podfileContent = podfileContent.replace(
                /config = use_native_modules!/,
                `# Filter out llama.rn from auto-linking
if defined?(config) && config[:packages]
  config[:packages].reject! { |pkg| pkg[:name] == "llama.rn" }
end

config = use_native_modules!`
              );
            }
            
            // REMOVE any custom module entries added directly to the Podfile
            // Since they'll be added by expo-build-properties instead
            podfileContent = podfileContent.replace(
              /\s*# Add our custom modules\s*pod ["']LlamaRNModule["'].*\s*pod ["']UDPModule["'].*\s*pod ["']UDPDirectModule["'].*$/gm,
              ''
            );
            
            // Add pre_install hook to reject any llama-rn that might be added by other plugins
            if (!podfileContent.includes('pre_install do |installer|')) {
              podfileContent = podfileContent.replace(
                /post_install do \|installer\|/,
                `pre_install do |installer|
  # Remove any llama-rn entries
  installer.pod_targets.reject! { |target| target.name == 'llama-rn' }
end

post_install do |installer|`
              );
            }
            
            // Write the modified content back to the Podfile
            fs.writeFileSync(podfilePath, podfileContent);
            console.log('🦙 Successfully removed llama.rn from Podfile');
            
            // Mark as processed to avoid redundant operations
            podfileProcessed = true;
          } catch (error) {
            console.error('❌ Error modifying Podfile:', error);
          }
          
          return config;
        },
      ]);
    }
  ]);
};

// Make this a run-once plugin so it doesn't keep applying over and over
module.exports = createRunOncePlugin(
  withLlamaRnDisabled,
  'llama-module-disable-plugin',
  '1.0.0'
); 
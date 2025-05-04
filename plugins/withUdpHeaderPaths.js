const { withPodfileProperties, withDangerousMod } = require('@expo/config-plugins');

const UDPModulePodName = 'UDPModule';
const UDPDirectModulePodName = 'UDPDirectModule';

// Path needed for React Native C++ headers (TurboModules)
const requiredHeaderSearchPath = '\"$(PODS_ROOT)/Headers/Public/ReactCommon\"'; // Escaped quotes for Podfile string

// Unique marker for our addition to avoid adding it multiple times
const headerPatchMarker = '# Add header search paths for UDP modules (withUdpHeaderPaths)';

const withUdpHeaderPaths = (config) => {
  // Using withDangerousMod to modify the Podfile text, specifically the post_install hook
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const { projectRoot } = config.modRequest;
      const podfilePath = path.join(projectRoot, 'ios', 'Podfile');
      let podfileContent = fs.readFileSync(podfilePath, 'utf8');

      console.log(`[withUdpHeaderPaths] Modifying Podfile post_install hook for UDP header paths...`);

      // Check if the patch is already applied
      if (podfileContent.includes(headerPatchMarker)) {
        console.log(`[withUdpHeaderPaths] Header path fix already present in Podfile post_install.`);
        return config;
      }

      // Prepare the code snippet to inject into the post_install hook
      const postInstallSnippet = `
    ${headerPatchMarker}
    installer.pods_project.targets.each do |target|
      if ['${UDPModulePodName}', '${UDPDirectModulePodName}'].include?(target.name)
        puts "[withUdpHeaderPaths] Modifying build settings for target: #{target.name}"
        target.build_configurations.each do |config|
          header_search_paths = config.build_settings['HEADER_SEARCH_PATHS'] || '$(inherited)'
          if header_search_paths.is_a?(String)
            header_search_paths = header_search_paths.split(' ')
          elsif header_search_paths.nil?
             header_search_paths = [] # Initialize if nil
          end
          # Ensure inherited is present if not already
          unless header_search_paths.include?('$(inherited)')
             header_search_paths.unshift('$(inherited)')
          end
          # Add our required path if missing
          unless header_search_paths.include?('${requiredHeaderSearchPath}')
            header_search_paths << '${requiredHeaderSearchPath}'
            config.build_settings['HEADER_SEARCH_PATHS'] = header_search_paths
            puts "[withUdpHeaderPaths]   Updated HEADER_SEARCH_PATHS for config: #{config.name}"
          else 
             puts "[withUdpHeaderPaths]   HEADER_SEARCH_PATHS already includes required path for config: #{config.name}"
          end
        end
      end
    end
`;

      // Find the post_install hook
      const postInstallMatch = podfileContent.match(/^(\s*)post_install do \|installer\|/m);

      if (postInstallMatch) {
        const indent = postInstallMatch[1] || '  '; // Default indent if none captured
        // Find the end of the existing react_native_post_install block or the start of the next block
        const reactNativePostInstallEndMatch = podfileContent.indexOf('react_native_post_install(', postInstallMatch.index);
        let insertPos = -1;
        if (reactNativePostInstallEndMatch !== -1) {
             // Find the closing parenthesis of the react_native_post_install call
             let parenCount = 0;
             let searchIndex = reactNativePostInstallEndMatch + 'react_native_post_install('.length;
             for (; searchIndex < podfileContent.length; searchIndex++) {
                 if (podfileContent[searchIndex] === '(') parenCount++;
                 if (podfileContent[searchIndex] === ')') parenCount--;
                 if (parenCount < 0) break; // Found the closing paren
             }
             insertPos = podfileContent.indexOf('\n', searchIndex) + 1; // Insert on the next line
        } else {
            // If react_native_post_install is not found, insert just after the hook declaration
             insertPos = podfileContent.indexOf('\n', postInstallMatch.index) + 1;
        }

        if (insertPos > 0) {
             // Indent the snippet correctly
            const indentedSnippet = postInstallSnippet.split('\n').map(line => indent + line).join('\n');
             podfileContent = 
                podfileContent.slice(0, insertPos) + 
                indentedSnippet +
                podfileContent.slice(insertPos);

            fs.writeFileSync(podfilePath, podfileContent);
             console.log(`[withUdpHeaderPaths] Successfully added header path fix to Podfile post_install hook.`);
        } else {
             console.warn('[withUdpHeaderPaths] Could not determine insertion point within post_install hook.');
        }

      } else {
        console.warn('[withUdpHeaderPaths] Could not find post_install hook in Podfile.');
      }

      return config;
    },
  ]);
};

// Need fs and path for file operations
const fs = require('fs');
const path = require('path');

module.exports = withUdpHeaderPaths; 
/**
 * Expo config plugin to fix Podfile framework issues
 */
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Updates the Podfile post_install section to ensure frameworks are found
 */
const withPodfileFixForFrameworkIssues = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      console.log('Adding framework fixes to Podfile...');
      
      const projectRoot = config.modRequest.projectRoot;
      const iosDir = path.join(projectRoot, 'ios');
      const podfilePath = path.join(iosDir, 'Podfile');
      
      if (!fs.existsSync(podfilePath)) {
        console.warn('Podfile not found');
        return config;
      }
      
      let podfileContent = fs.readFileSync(podfilePath, 'utf8');
      
      // Add framework search paths to the post_install hook if they don't already exist
      if (!podfileContent.includes('FRAMEWORK_SEARCH_PATHS')) {
        const postInstallMatch = podfileContent.match(/post_install\s+do\s+\|installer\|/);
        
        if (postInstallMatch) {
          // Find the next occurrence of "end" after post_install
          const postInstallPos = postInstallMatch.index;
          const postInstallEndMatch = podfileContent.substring(postInstallPos).match(/^(\s*)end(\s*)$/m);
          
          if (postInstallEndMatch) {
            const insertPos = postInstallPos + postInstallEndMatch.index;
            
            // Insert framework search paths fix before the post_install end
            const frameworkFix = `
    # Fix framework search paths
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        # Add framework search paths for Expo modules
        config.build_settings['FRAMEWORK_SEARCH_PATHS'] ||= ['$(inherited)']
        config.build_settings['FRAMEWORK_SEARCH_PATHS'] << '"$(PODS_CONFIGURATION_BUILD_DIR)/ExpoModulesCore"'
        config.build_settings['FRAMEWORK_SEARCH_PATHS'] << '"$(PODS_CONFIGURATION_BUILD_DIR)/Expo"'
        
        # Make sure header search paths include ExpoModulesCore
        config.build_settings['HEADER_SEARCH_PATHS'] ||= ['$(inherited)']
        config.build_settings['HEADER_SEARCH_PATHS'] << '"$(PODS_CONFIGURATION_BUILD_DIR)/ExpoModulesCore/Swift Compatibility Header"'
      end
    end
`;
            
            podfileContent = 
              podfileContent.slice(0, insertPos) + 
              frameworkFix +
              podfileContent.slice(insertPos);
            
            // Write updated Podfile
            fs.writeFileSync(podfilePath, podfileContent);
            console.log('Added framework search paths fix to Podfile');
          } else {
            console.warn('Could not find post_install end tag');
          }
        } else {
          console.warn('Could not find post_install hook in Podfile');
        }
      } else {
        console.log('Framework search paths fix already exists in Podfile');
      }
      
      return config;
    },
  ]);
};

module.exports = withPodfileFixForFrameworkIssues; 
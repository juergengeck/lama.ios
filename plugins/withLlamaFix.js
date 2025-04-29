const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const child_process = require('child_process');

/**
 * This plugin fixes llama.rn-related build issues by:
 * 1. Adding necessary header search paths for React components
 * 2. Fixing duplicate header issues in the Pods project
 */
const withLlamaFix = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      try {
        console.log('🔄 Setting up llama.rn fixes');
        
        // Create a Podfile.patch file that applies the fix
        const iosDir = path.join(config.modRequest.platformProjectRoot);
        const podfilePath = path.join(iosDir, 'Podfile');
        
        // Add a post_install hook to the Podfile if it doesn't already have our fix
        if (fs.existsSync(podfilePath)) {
          let podfileContent = fs.readFileSync(podfilePath, 'utf8');
          
          // Only add the fix if it's not already there
          if (!podfileContent.includes('# Fix llama.rn header issues')) {
            console.log('✏️ Adding llama.rn fix to Podfile');
            
            // Add our fix to the post_install block
            podfileContent = podfileContent.replace(
              /post_install do \|installer\|/,
              `post_install do |installer|
    # Fix llama.rn header issues
    installer.pods_project.targets.each do |target|
      if target.name == 'llama-rn'
        target.build_configurations.each do |config|
          # Fix header search paths for React
          header_search_paths = config.build_settings['HEADER_SEARCH_PATHS'] || '$(inherited)'
          if header_search_paths.is_a?(String)
            header_search_paths = header_search_paths.split(' ')
          end
          react_paths = [
            '"$(PODS_ROOT)/Headers/Public/React-Core"',
            '"$(PODS_ROOT)/Headers/Public/React"',
            '"$(PODS_ROOT)/Headers/Public/React-RCTEventEmitter"',
            '"$(PODS_ROOT)/Headers/Public/React-cxxreact"',
            '"$(PODS_ROOT)/Headers/Public/React-jsi"'
          ]
          react_paths.each do |path|
            header_search_paths << path unless header_search_paths.include?(path)
          end
          config.build_settings['HEADER_SEARCH_PATHS'] = header_search_paths
          
          # Fix duplicate header issues by making the output directories unique
          if config.build_settings['COPY_HEADERS_RUN_UNIFDEF'] == 'NO'
            config.build_settings['COPY_HEADERS_RUN_UNIFDEF'] = 'YES'
          end
        end
        
        # Fix duplicate header files in build phases
        target.build_phases.each do |phase|
          next unless phase.respond_to?(:files) && phase.files
          
          # Group by filename to remove duplicates
          file_by_name = {}
          phase.files.each do |file|
            next unless file.respond_to?(:file_ref) && file.file_ref
            filename = file.file_ref.display_name
            file_by_name[filename] ||= file
          end
          
          # Clear and re-add files if duplicates were found
          if phase.files.count > file_by_name.count
            kept_files = file_by_name.values
            phase.files.clear
            kept_files.each do |file|
              phase.add_file_reference(file.file_ref)
            end
          end
        end
      end
    end`
            );
            
            fs.writeFileSync(podfilePath, podfileContent);
            console.log('✅ Successfully added llama.rn fixes to Podfile');
          } else {
            console.log('✅ llama.rn fixes already present in Podfile');
          }
        } else {
          console.log('❌ Could not find Podfile to patch');
        }
      } catch (error) {
        console.error('❌ Error applying llama.rn fixes:', error);
      }
      
      return config;
    },
  ]);
};

module.exports = withLlamaFix; 
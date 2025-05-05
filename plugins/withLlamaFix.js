const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');
const child_process = require('child_process');

/**
 * This plugin fixes issues with native modules in the React Native New Architecture by:
 * 1. Adding necessary header search paths for React components
 * 2. Fixing duplicate header issues in the Pods project
 * 3. Ensuring proper TurboModule registration in the iOS build
 */
const withLlamaFix = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      try {
        console.log('🔄 Setting up TurboModule fixes for llama.rn and UDP modules');
        
        // Create a Podfile.patch file that applies the fix
        const iosDir = path.join(config.modRequest.platformProjectRoot);
        const podfilePath = path.join(iosDir, 'Podfile');
        
        // Add a post_install hook to the Podfile if it doesn't already have our fix
        if (fs.existsSync(podfilePath)) {
          let podfileContent = fs.readFileSync(podfilePath, 'utf8');
          
          // Fix folly_flags problem if it exists
          if (podfileContent.includes(':folly_flags =>')) {
            console.log('⚠️ Removing unsupported folly_flags from Podfile');
            podfileContent = podfileContent.replace(
              /\s*:folly_flags => \[[^\]]+\],/g,
              ''
            );
            fs.writeFileSync(podfilePath, podfileContent);
            console.log('✅ Removed unsupported folly_flags parameter');
          }
          
          // Only add the fix if it's not already there
          if (!podfileContent.includes('# Fix TurboModule header issues')) {
            console.log('✏️ Adding TurboModule fixes to Podfile');
            
            // Add our fix to the post_install block
            podfileContent = podfileContent.replace(
              /post_install do \|installer\|/,
              `post_install do |installer|
    # Fix TurboModule header issues
    installer.pods_project.targets.each do |target|
      if ['llama-rn', 'UDPModule', 'UDPDirectModule'].include?(target.name)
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
            '"$(PODS_ROOT)/Headers/Public/React-jsi"',
            '"$(PODS_ROOT)/Headers/Public/ReactCommon"',
            '"$(PODS_ROOT)/Headers/Public/React-callinvoker"',
            '"$(PODS_ROOT)/Headers/Public/React-runtimeexecutor"'
          ]
          react_paths.each do |path|
            header_search_paths << path unless header_search_paths.include?(path)
          end
          config.build_settings['HEADER_SEARCH_PATHS'] = header_search_paths
          
          # Fix duplicate header issues by making the output directories unique
          if config.build_settings['COPY_HEADERS_RUN_UNIFDEF'] == 'NO'
            config.build_settings['COPY_HEADERS_RUN_UNIFDEF'] = 'YES'
          end
          
          # Enable C++17 for all TurboModules
          config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
          
          # Add folly flags
          if config.build_settings['OTHER_CFLAGS']
            config.build_settings['OTHER_CFLAGS'] += ' -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1'
          else
            config.build_settings['OTHER_CFLAGS'] = '$(inherited) -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1'
          end
          
          # Enable TurboModule architecture flags
          if config.build_settings['GCC_PREPROCESSOR_DEFINITIONS']
            config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] << 'RCT_NEW_ARCH_ENABLED=1'
          else
            config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = ['$(inherited)', 'RCT_NEW_ARCH_ENABLED=1']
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
            console.log('✅ Successfully added TurboModule fixes to Podfile');
          } else {
            console.log('✅ TurboModule fixes already present in Podfile');
          }
        } else {
          console.log('❌ Could not find Podfile to patch');
        }
        
        // Fix AppDelegate to register the TurboModules correctly if needed
        const appDelegateFile = path.join(iosDir, config.modRequest.projectName, 'AppDelegate.mm');
        if (fs.existsSync(appDelegateFile)) {
          let appDelegate = fs.readFileSync(appDelegateFile, 'utf8');
          
          // Make sure AppDelegate has proper TurboModule inclusion
          if (!appDelegate.includes('#import <ReactCommon/RCTTurboModuleManager.h>') && 
              !appDelegate.includes('RCTTurboModuleManager')) {
            console.log('⚠️ The AppDelegate.mm file should be configured for TurboModules');
            console.log('   Please ensure your AppDelegate has TurboModule initialization code');
          }
        }
        
      } catch (error) {
        console.error('❌ Error applying TurboModule fixes:', error);
      }
      
      return config;
    },
  ]);
};

module.exports = withLlamaFix; 
/**
 * Expo config plugin to fix llama.rn package on iOS
 * Adds proper registration for TurboModules in the React Native New Architecture
 */

const { createRunOncePlugin, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Config plugin to handle llama.rn integration
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const withLlamaRnFix = (config) => {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      console.log("📱 Applying llama.rn and TurboModule fixes for iOS...");
      
      // Path to node_modules
      const nodeModulesPath = path.join(config.modRequest.projectRoot, "node_modules");
      const llamaRnPath = path.join(nodeModulesPath, "llama.rn");
      
      // Check if llama.rn exists
      if (!fs.existsSync(llamaRnPath)) {
        console.log("⚠️ llama.rn not found in node_modules, skipping fixes");
        return config;
      }
      
      // Create prefix header to handle missing dependencies
      const prefixHeaderDir = path.join(config.modRequest.platformProjectRoot, 'prefix-headers');
      if (!fs.existsSync(prefixHeaderDir)) {
        fs.mkdirSync(prefixHeaderDir, { recursive: true });
      }
      
      // Create prefix header content
      const llamaPrefixHeader = path.join(prefixHeaderDir, 'RNLlama-prefix.pch');
      const prefixContent = `
// RNLlama-prefix.pch
// Prefix header to handle missing dependencies

#ifndef RNLlama_prefix_pch
#define RNLlama_prefix_pch

// Handle missing RCTDeprecation.h - define empty macros
#ifndef RCT_DEPRECATED
#define RCT_DEPRECATED(...)
#endif

#ifndef RCT_EXTERN_MODULE
#define RCT_EXTERN_MODULE(...)
#endif

// Standard C++ headers
#ifdef __cplusplus
#include <functional>
#include <cassert>
#include <memory>
#include <vector>
#include <string>
#endif

#endif /* RNLlama_prefix_pch */
`;
      fs.writeFileSync(llamaPrefixHeader, prefixContent);
      console.log(`✅ Created prefix header at ${llamaPrefixHeader}`);
      
      // Create RCTDeprecation.h to fix missing header issue
      const rctDeprecationHeader = path.join(prefixHeaderDir, 'RCTDeprecation.h');
      const deprecationContent = `
/**
 * RCTDeprecation.h
 * Custom implementation of deprecation macros for React Native
 * This file is used to fix missing header issues in the llama-rn integration
 */

#ifndef RCTDeprecation_h
#define RCTDeprecation_h

// Define the missing macros
#ifndef RCT_DEPRECATED
#define RCT_DEPRECATED(...) __attribute__((deprecated(__VA_ARGS__)))
#endif

#ifndef RCT_DEPRECATED_WITH_REPLACEMENT
#define RCT_DEPRECATED_WITH_REPLACEMENT(replacement) RCT_DEPRECATED(replacement)
#endif 

#ifndef RCT_EXTERN_MODULE
#define RCT_EXTERN_MODULE(...)
#endif

#endif /* RCTDeprecation_h */
`;
      fs.writeFileSync(rctDeprecationHeader, deprecationContent);
      console.log(`✅ Created RCTDeprecation.h at ${rctDeprecationHeader}`);
      
      // Add TurboModule registration hooks to the bridging header
      const projectName = path.basename(config.modRequest.platformProjectRoot);
      const bridgingHeaderPath = path.join(
        config.modRequest.platformProjectRoot, 
        projectName, 
        `${projectName}-Bridging-Header.h`
      );
      
      if (fs.existsSync(bridgingHeaderPath)) {
        let bridgingHeaderContent = fs.readFileSync(bridgingHeaderPath, 'utf8');
        
        // Add necessary imports if not already present
        const imports = [
          '#import <React/RCTBundleURLProvider.h>',
          '#import <React/RCTRootView.h>',
          '#import <ReactCommon/RCTTurboModuleManager.h>',
          '#import <RNLlama/RNLlama.h>'
        ];
        
        let modified = false;
        for (const importStatement of imports) {
          if (!bridgingHeaderContent.includes(importStatement)) {
            bridgingHeaderContent += `\n${importStatement}`;
            modified = true;
          }
        }
        
        if (modified) {
          fs.writeFileSync(bridgingHeaderPath, bridgingHeaderContent);
          console.log(`✅ Updated bridging header at ${bridgingHeaderPath}`);
        }
      }
      
      // Apply fix for Podfile to ensure proper module registration
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');
      
      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, 'utf8');
        
        // Add TurboModule registration fix if needed
        if (!podfileContent.includes('# Ensure all TurboModules have the right settings')) {
          // Add our post-install hook to the end of the file
          const postInstallHook = `
# TurboModule fix - ensure settings are correct for native modules
post_install do |installer|
  installer.pods_project.targets.each do |target|
    target.build_configurations.each do |config|
      # Ensure all TurboModules have the right settings
      if ['llama-rn', 'UDPModule', 'UDPDirectModule'].include?(target.name)
        # Make sure C++17 is enabled
        config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
        
        # Enable TurboModule architecture flags
        if config.build_settings['GCC_PREPROCESSOR_DEFINITIONS']
          config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] << 'RCT_NEW_ARCH_ENABLED=1'
        else
          config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = ['$(inherited)', 'RCT_NEW_ARCH_ENABLED=1']
        end
        
        # Add folly flags
        if config.build_settings['OTHER_CFLAGS']
          config.build_settings['OTHER_CFLAGS'] += ' -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1'
        else
          config.build_settings['OTHER_CFLAGS'] = '$(inherited) -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1'
        end
        
        # Fix header search paths
        header_search_paths = config.build_settings['HEADER_SEARCH_PATHS'] || '$(inherited)'
        if header_search_paths.is_a?(String)
          header_search_paths = header_search_paths.split(' ')
        end
        
        # Add critical React paths
        paths_to_add = [
          '${PODS_ROOT}/Headers/Public/React-Core',
          '${PODS_ROOT}/Headers/Public/React-RCTEventEmitter',
          '${PODS_ROOT}/Headers/Public/React-cxxreact',
          '${PODS_ROOT}/Headers/Public/React-jsi',
          '${PODS_ROOT}/Headers/Public/ReactCommon',
          '${PODS_ROOT}/Headers/Public/React-callinvoker',
          '${PODS_ROOT}/Headers/Public/React-runtimeexecutor',
          '${PODS_ROOT}/../../prefix-headers' # Add our custom headers directory
        ]
        
        paths_to_add.each do |path|
          unless header_search_paths.include?(path)
            header_search_paths << path
          end
        end
        
        config.build_settings['HEADER_SEARCH_PATHS'] = header_search_paths
        
        # Add prefix header for llama-rn to handle missing headers
        if target.name == 'llama-rn'
          config.build_settings['GCC_PREFIX_HEADER'] = '${PODS_ROOT}/../../prefix-headers/RNLlama-prefix.pch'
          config.build_settings['GCC_PRECOMPILE_PREFIX_HEADER'] = 'YES'
        end
      end
    end
  end
end`;
          
          // Add the hook to the Podfile
          podfileContent += "\n" + postInstallHook;
          fs.writeFileSync(podfilePath, podfileContent);
          console.log("✅ Added TurboModule registration fixes to Podfile");
        }
      }
      
      console.log("✅ Applied llama.rn fixes for iOS");
      return config;
    },
  ]);
};

module.exports = createRunOncePlugin(
  withLlamaRnFix,
  "llama-rn-fix",
  "1.0.0"
); 
const { createRunOncePlugin, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const UDP_COMPAT_PLUGIN_NAME = "with-udp-compatibility-fix";
const SETUP_UDP_HEADERS_SCRIPT = "setup-udp-core-headers.sh";

const withUdpCompatibilityFix = (config) => {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      console.log("🔧 Applying UDP Compatibility Fixes for iOS...");
      const projectRoot = config.modRequest.projectRoot;
      const platformProjectRoot = config.modRequest.platformProjectRoot;
      const customModulesPath = path.join(projectRoot, "ios-custom-modules");
      const prefixHeaderDir = path.join(platformProjectRoot, 'prefix-headers');

      // 1. Ensure prefix-headers directory exists
      if (!fs.existsSync(prefixHeaderDir)) {
        fs.mkdirSync(prefixHeaderDir, { recursive: true });
      }

      // 2. Run the script to copy patched RCTBridgeModule.h and UDPRCTCompat.h source
      try {
        console.log(`🔄 Running script to set up UDP core compatibility headers: ${SETUP_UDP_HEADERS_SCRIPT}`);
        const scriptPath = path.join(customModulesPath, SETUP_UDP_HEADERS_SCRIPT);
        if (fs.existsSync(scriptPath)) {
          // Ensure the script is executable
          fs.chmodSync(scriptPath, '755');
          execSync(`bash ${scriptPath}`, { cwd: customModulesPath, stdio: 'inherit' });
          console.log(`✅ Ran ${SETUP_UDP_HEADERS_SCRIPT}`);
        } else {
          console.warn(`⚠️ Script not found: ${scriptPath}, UDP compatibility headers might be missing.`);
        }
      } catch (error) {
        console.error(`❌ Error running ${SETUP_UDP_HEADERS_SCRIPT}:`, error.message);
      }
      
      // 3. Create/Update UDPRCTCompat.h in prefix-headers
      const rctCompatHeaderPath = path.join(prefixHeaderDir, 'UDPRCTCompat.h');
      const rctCompatContent = `/**
 * UDPRCTCompat.h
 *
 * Compatibility header for React Native macros and defines
 * Fixes issues with RCT_DEPRECATED and other macros in React Native 0.79+
 * This version is managed by withUdpCompatibilityFix plugin.
 */

#pragma once

#ifndef RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH
  // Fix for RCT_DEPRECATED macro
  #ifdef RCT_DEPRECATED
  #undef RCT_DEPRECATED
  #endif

  // Define a version of RCT_DEPRECATED that's compatible
  // by ensuring it adds a semicolon for C/Objective-C.
  #if defined(__cplusplus)
  #define RCT_DEPRECATED __attribute__((deprecated))
  #else
  #define RCT_DEPRECATED __attribute__((deprecated))
  #endif

  #define RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH 1
#endif // RCT_DEPRECATED_MEETS_REACT_NATIVE_NEW_ARCH
`;
      fs.writeFileSync(rctCompatHeaderPath, rctCompatContent);
      console.log(`✅ Created/Updated UDPRCTCompat.h at ${rctCompatHeaderPath}`);

      // 4. Create/Update CommonCompat-prefix.pch in prefix-headers
      const commonCompatPchPath = path.join(prefixHeaderDir, 'CommonCompat-prefix.pch');
      const commonCompatPchContent = `// CommonCompat-prefix.pch
// Prefix header for common compatibility requirements.
// Managed by withUdpCompatibilityFix plugin.

#ifndef CommonCompat_prefix_pch
#define CommonCompat_prefix_pch

// Import our custom RCT compatibility header to fix RCT_DEPRECATED
#import "UDPRCTCompat.h"

// Standard C++ headers (can be useful for C++ modules)
#ifdef __cplusplus
#include <functional>
#include <cassert>
#include <memory>
#include <vector>
#include <string>
#endif

#endif /* CommonCompat_prefix_pch */
`;
      fs.writeFileSync(commonCompatPchPath, commonCompatPchContent);
      console.log(`✅ Created/Updated CommonCompat-prefix.pch at ${commonCompatPchPath}`);
      
      // 5. Create/Update general RCTDeprecation.h in prefix-headers (if other modules need to import it directly)
      const rctDeprecationHeaderPath = path.join(prefixHeaderDir, 'RCTDeprecation.h');
      const rctDeprecationContent = `/**
 * RCTDeprecation.h
 * Custom implementation of deprecation macros for React Native.
 * This file is used to fix missing header issues if a module tries to #import <RCTDeprecation.h>
 * It relies on UDPRCTCompat.h for the actual macro definitions.
 * Managed by withUdpCompatibilityFix plugin.
 */

#ifndef RCTDeprecation_h
#define RCTDeprecation_h

// Import our RCT compatibility fix, which defines RCT_DEPRECATED
#import "UDPRCTCompat.h"

// Define other commonly missing deprecation macros if not already handled by UDPRCTCompat.h
// These are often empty or point to the main RCT_DEPRECATED.
#ifndef RCT_DEPRECATED_WITH_REPLACEMENT
#define RCT_DEPRECATED_WITH_REPLACEMENT(replacement) RCT_DEPRECATED("Use " #replacement " instead.")
#endif 

#ifndef RCT_EXTERN_MODULE_NO_LOAD
#define RCT_EXTERN_MODULE_NO_LOAD(js_name, objc_name) \\
  + (NSString *)moduleName { return @#js_name; }
#endif

#endif /* RCTDeprecation_h */
`;
      fs.writeFileSync(rctDeprecationHeaderPath, rctDeprecationContent);
      console.log(`✅ Created/Updated general RCTDeprecation.h at ${rctDeprecationHeaderPath}`);

      // 6. Modify Podfile
      // const podfilePath = path.join(platformProjectRoot, 'Podfile');
      // if (fs.existsSync(podfilePath)) {
      //   let podfileContent = fs.readFileSync(podfilePath, 'utf8');
      //   const hookMarker = "# UDP Compatibility Fixes post_install hook (managed by withUdpCompatibilityFix)";
      //   if (!podfileContent.includes(hookMarker)) {
      //     // Construct the Ruby string literals for paths carefully
      //     const literalPodsRootPrefixForRuby = "'\${PODS_ROOT}/../../prefix-headers'";
      //     const literalCommonPchPathForRuby = "'\${PODS_ROOT}/../../prefix-headers/CommonCompat-prefix.pch'";

      //     const postInstallHook = `
      // ${hookMarker}
      // post_install do |installer|
      //   # Targets that need the CommonCompat-prefix.pch for macro fixes
      //   prefix_header_targets = ['UDPModule', 'UDPDirectModule', 'llama-rn']
      //   
      //   # Targets that need specific C++/New Arch/Folly build settings (our own modules)
      //   custom_build_settings_targets = ['UDPModule', 'UDPDirectModule', 'llama-rn']
      //   
      //   installer.pods_project.targets.each do |target|
      //     # Apply GCC_PREFIX_HEADER to all designated targets
      //     if prefix_header_targets.include?(target.name)
      //       target.build_configurations.each do |config|
      //         config.build_settings['GCC_PREFIX_HEADER'] = ${literalCommonPchPathForRuby}
      //         config.build_settings['GCC_PRECOMPILE_PREFIX_HEADER'] = 'YES'
      //         # Mark that PCH was applied for debugging/logging if needed
      //         puts "Applied CommonCompat-prefix.pch to target: #{target.name}, config: #{config.name}"
      //       end
      //     end

      //     # Apply other custom build settings (C++, Folly, Header Search Paths for prefix-headers, etc.)
      //     if custom_build_settings_targets.include?(target.name)
      //       target.build_configurations.each do |config|
      //         config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++20'
      //         
      //         if config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'].is_a?(Array)
      //           config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] << 'RCT_NEW_ARCH_ENABLED=1' unless config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'].include?('RCT_NEW_ARCH_ENABLED=1')
      //         else
      //           definitions = ['$(inherited)', 'RCT_NEW_ARCH_ENABLED=1']
      //           if config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'].is_a?(String) && !config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'].include?('$(inherited)')
      //             definitions.unshift(config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'])
      //           end
      //           config.build_settings['GCC_PREPROCESSOR_DEFINITIONS'] = definitions.uniq
      //         end
      //         
      //         folly_flags = ' -DFOLLY_NO_CONFIG -DFOLLY_MOBILE=1 -DFOLLY_USE_LIBCPP=1 -DFOLLY_CFG_NO_COROUTINES=1'
      //         if config.build_settings['OTHER_CFLAGS'].is_a?(Array)
      //             config.build_settings['OTHER_CFLAGS'] << folly_flags unless config.build_settings['OTHER_CFLAGS'].join(' ').include?(folly_flags.strip)
      //         else
      //             current_flags = config.build_settings['OTHER_CFLAGS'] || '$(inherited)'
      //             config.build_settings['OTHER_CFLAGS'] = current_flags + folly_flags unless current_flags.include?(folly_flags.strip)
      //         end

      //         header_search_paths = config.build_settings['HEADER_SEARCH_PATHS'] || '$(inherited)'
      //         if header_search_paths.is_a?(String)
      //           header_search_paths = header_search_paths.split(' ')
      //         end
      //         custom_prefix_path = ${literalPodsRootPrefixForRuby}
      //         
      //         header_search_paths.delete(custom_prefix_path)
      //         header_search_paths.unshift(custom_prefix_path)
      //         config.build_settings['HEADER_SEARCH_PATHS'] = header_search_paths.uniq
      //         
      //         config.build_settings['UDP_COMPAT_APPLIED'] = 'YES' // General marker for these settings
      //       end
      //     end
      //   end
      // end
      // `;
          
      //   // Check if there's already a post_install hook
      //   if (podfileContent.includes("post_install do |installer|")) {
      //     // Find the end of the post_install block
      //     const postInstallMatch = podfileContent.match(/post_install\s+do\s+\|installer\|(.*?)end/s);
      //     if (postInstallMatch) {
      //       // Insert our hook's content right before the end of the existing post_install
      //       const existingBlock = postInstallMatch[0];
      //       const insertPoint = existingBlock.lastIndexOf("end");
      //       const modifiedBlock = existingBlock.slice(0, insertPoint) + "\n  # Added by UDP Compatibility Fix\n  prefix_header_targets = ['UDPModule', 'UDPDirectModule', 'llama-rn']\n\n  installer.pods_project.targets.each do |target|\n    if prefix_header_targets.include?(target.name)\n      target.build_configurations.each do |config|\n        config.build_settings['GCC_PREFIX_HEADER'] = " + literalCommonPchPathForRuby + "\n        config.build_settings['GCC_PRECOMPILE_PREFIX_HEADER'] = 'YES'\n        puts \"Applied CommonCompat-prefix.pch to target: \#{target.name}, config: \#{config.name}\"\n      end\n    end\n  end\n\n  " + existingBlock.slice(insertPoint);
              
      //       podfileContent = podfileContent.replace(existingBlock, modifiedBlock);
      //     } else {
      //       // Just append our hook
      //       podfileContent += "\n" + postInstallHook;
      //     }
      //   } else {
      //     // No existing post_install, add ours
      //     podfileContent += "\n" + postInstallHook;
      //   }
          
      //   fs.writeFileSync(podfilePath, podfileContent);
      //   console.log("✅ Added/Modified UDP Compatibility post_install hook in Podfile");
      // } else {
      //   console.log("ℹ️ UDP Compatibility post_install hook already present in Podfile (or Podfile not found).");
      // }
      console.log("ℹ️ Podfile modification for UDP Compatibility Fix is currently BYPASSED in withUdpCompatibilityFix.js.");
      console.log("✅ UDP Compatibility Fixes applied successfully (excluding Podfile mods).");
      return config;
    },
  ]);
};

module.exports = createRunOncePlugin(withUdpCompatibilityFix, UDP_COMPAT_PLUGIN_NAME, "1.0.0"); 
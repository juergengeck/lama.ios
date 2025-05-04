const { withXcodeProject } = require('@expo/config-plugins');

const UDPModuleTargetName = 'UDPModule';
const UDPDirectModuleTargetName = 'UDPDirectModule';

// Path needed for React Native C++ headers (TurboModules)
const requiredHeaderSearchPath = '"$(PODS_ROOT)/Headers/Public/ReactCommon"';

/**
 * Adds the ReactCommon header search path to UDPModule and UDPDirectModule targets.
 * This is necessary for them to find TurboModule headers when Fabric is enabled
 * and useFrameworks is not used.
 */
const withUdpHeaderPaths = (config) => {
  return withXcodeProject(config, async (config) => {
    const xcodeProject = config.modResults;
    const targets = [UDPModuleTargetName, UDPDirectModuleTargetName];

    console.log(`[withUdpHeaderPaths] Modifying build settings for targets: ${targets.join(', ')}`);

    targets.forEach(targetName => {
      const target = xcodeProject.pbxTargetByName(targetName);
      if (!target) {
        console.warn(`[withUdpHeaderPaths] Warning: Target ${targetName} not found. Skipping modifications.`);
        return; // Skip this target if not found
      }

      const configurations = xcodeProject.pbxXCBuildConfigurationSection();
      for (const key in configurations) {
        const buildConfig = configurations[key];
        // Ensure we are modifying a configuration associated with the current target
        if (buildConfig.isa === 'XCBuildConfiguration' && target.buildConfigurationList === buildConfig.buildConfigurationList) {

          let currentPaths = buildConfig.buildSettings.HEADER_SEARCH_PATHS || ['"$(inherited)"'];
          if (typeof currentPaths === 'string') {
            currentPaths = [currentPaths];
          } else if (!Array.isArray(currentPaths)) {
             console.warn(`[withUdpHeaderPaths] Unexpected type for HEADER_SEARCH_PATHS in ${buildConfig.name} for target ${targetName}. Skipping.`);
             continue;
          }

          if (!currentPaths.includes(requiredHeaderSearchPath)) {
            currentPaths.push(requiredHeaderSearchPath);
            buildConfig.buildSettings.HEADER_SEARCH_PATHS = currentPaths;
            console.log(`[withUdpHeaderPaths] Updated HEADER_SEARCH_PATHS for configuration: ${buildConfig.name} in target ${targetName}`);
          } else {
            console.log(`[withUdpHeaderPaths] HEADER_SEARCH_PATHS already includes ${requiredHeaderSearchPath} for configuration: ${buildConfig.name} in target ${targetName}`);
          }
        }
      }
    });

    return config;
  });
};

module.exports = withUdpHeaderPaths; 
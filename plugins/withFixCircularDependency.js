const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Fix circular dependency between EXConstants and main app target
 * by removing the build script that generates app.config
 */
const withFixCircularDependency = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      const podfilePath = path.join(config.modRequest.platformProjectRoot, 'Podfile');

      if (fs.existsSync(podfilePath)) {
        let podfileContent = fs.readFileSync(podfilePath, 'utf8');

        // Add post_install hook to remove circular dependencies
        const postInstallFix = `
    # Fix circular dependencies in Expo SDK
    installer.pods_project.targets.each do |target|
      # Remove app.config generation from EXConstants
      if target.name == 'EXConstants'
        phases_to_remove = []
        target.build_phases.each do |phase|
          if phase.is_a?(Xcodeproj::Project::Object::PBXShellScriptBuildPhase) &&
             phase.name && phase.name.include?('Generate app.config')
            phases_to_remove << phase
            puts "[CircularDepFix] Removing '#{phase.name}' from #{target.name}"
          end
        end
        phases_to_remove.each { |phase| target.build_phases.delete(phase) }
      end

      # Remove circular dependencies between ReactCodegen and ExpoModulesCore
      if target.name == 'ReactCodegen' || target.name == 'ExpoModulesCore'
        deps_to_remove = []
        target.dependencies.each do |dep|
          if dep.target && ((target.name == 'ReactCodegen' && dep.target.name == 'ExpoModulesCore') ||
                           (target.name == 'ExpoModulesCore' && dep.target.name == 'ReactCodegen'))
            deps_to_remove << dep
            puts "[CircularDepFix] Breaking #{target.name} -> #{dep.target.name} dependency"
          end
        end
        deps_to_remove.each { |dep| target.dependencies.delete(dep) }

        # Reorder build phases: Headers before Compile Sources
        headers_phase = target.build_phases.find { |p| p.is_a?(Xcodeproj::Project::Object::PBXHeadersBuildPhase) }
        sources_phase = target.build_phases.find { |p| p.is_a?(Xcodeproj::Project::Object::PBXSourcesBuildPhase) }

        if headers_phase && sources_phase
          target.build_phases.delete(headers_phase)
          sources_index = target.build_phases.index(sources_phase)
          target.build_phases.insert(sources_index, headers_phase)
          puts "[CircularDepFix] Moved Headers phase before Compile Sources in #{target.name}"
        end
      end
    end

    # Configure build settings to allow circular dependencies
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        config.build_settings['VALIDATE_WORKSPACE'] = 'NO'
        config.build_settings['DISABLE_DIAMOND_PROBLEM_DIAGNOSTIC'] = 'YES'
        # Suppress cycle warning
        other_ldflags = config.build_settings['OTHER_LDFLAGS'] || ['$(inherited)']
        config.build_settings['OTHER_LDFLAGS'] = other_ldflags
      end
    end

    # Also set on the main project
    installer.pods_project.build_configurations.each do |config|
      config.build_settings['VALIDATE_WORKSPACE'] = 'NO'
      config.build_settings['DISABLE_DIAMOND_PROBLEM_DIAGNOSTIC'] = 'YES'
    end

    puts "[CircularDepFix] Disabled workspace validation and diamond problem diagnostics"
`;

        // Insert before the last two 'end' statements
        if (podfileContent.includes('post_install do |installer|')) {
          // Find the last occurrence of the nested end statements
          const lastEndIndex = podfileContent.lastIndexOf('\n  end\nend');
          if (lastEndIndex !== -1) {
            podfileContent =
              podfileContent.substring(0, lastEndIndex) +
              postInstallFix +
              podfileContent.substring(lastEndIndex);

            fs.writeFileSync(podfilePath, podfileContent, 'utf8');
            console.log('[withFixCircularDependency] Added circular dependency fix to Podfile');
          }
        }
      }

      return config;
    },
  ]);
};

module.exports = withFixCircularDependency;

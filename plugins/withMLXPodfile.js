const { withPodfile } = require('@expo/config-plugins');

/**
 * Config plugin to add MLX SPM packages to lama-mlx pod target via Podfile post_install hook
 */
module.exports = function withMLXPodfile(config) {
  return withPodfile(config, (config) => {
    const podfileContent = config.modResults.contents;

    // Check if our MLX SPM hook is already present
    if (podfileContent.includes('# MLX SPM Package Integration for lama-mlx pod')) {
      console.log('[withMLXPodfile] MLX SPM integration already present in Podfile');
      return config;
    }

    // Find the end of the post_install block (before the final "end")
    const postInstallEndRegex = /(\s+end\s+end)$/m;

    if (!postInstallEndRegex.test(podfileContent)) {
      console.error('[withMLXPodfile] Could not find post_install block end in Podfile');
      return config;
    }

    // MLX SPM integration code to inject
    const mlxIntegration = `
    # MLX SPM Package Integration for lama-mlx pod
    # This adds the MLX Swift Package Manager dependencies to the Pods project
    # and links them to the lama-mlx target so it can compile Swift files that import MLX
    puts "[Podfile] Adding MLX SPM packages to Pods project for lama-mlx target..."

    begin
      # Find the lama-mlx target
      lama_mlx_target = installer.pods_project.targets.find { |t| t.name == 'lama-mlx' }

      if lama_mlx_target
        puts "[Podfile] Found lama-mlx target: #{lama_mlx_target.uuid}"

        # Get the main Pods project
        pods_project = installer.pods_project

        # Define MLX SPM packages (matching withMLXSwiftPackages.js)
        mlx_packages = [
          {
            url: 'https://github.com/ml-explore/mlx-swift',
            name: 'mlx-swift',
            requirement: { kind: 'exactVersion', version: '0.29.1' },
            products: ['MLX', 'MLXNN', 'MLXRandom', 'MLXFast', 'MLXOptimizers', 'MLXFFT', 'MLXLinalg']
          },
          {
            url: 'https://github.com/ml-explore/mlx-swift-examples',
            name: 'mlx-swift-examples',
            requirement: { kind: 'branch', branch: 'main' },
            products: ['MLXLLM', 'MLXLMCommon', 'Hub', 'Tokenizers']
          }
        ]

        # Add each package to the Pods project
        mlx_packages.each do |pkg|
          # Create package reference
          package_ref = pods_project.new(Xcodeproj::Project::Object::XCRemoteSwiftPackageReference)
          package_ref.repositoryURL = pkg[:url]
          package_ref.requirement = pkg[:requirement]

          # Add to project's package references
          pods_project.root_object.package_references << package_ref

          puts "[Podfile] Added package reference: #{pkg[:name]}"

          # Add each product dependency to the lama-mlx target
          pkg[:products].each do |product_name|
            # Create product dependency
            product_dep = pods_project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
            product_dep.product_name = product_name
            product_dep.package = package_ref

            # Add to target's package product dependencies
            lama_mlx_target.package_product_dependencies << product_dep

            puts "[Podfile] Linked #{product_name} to lama-mlx target"
          end
        end

        # Save the modified Pods project
        pods_project.save
        puts "[Podfile] Successfully added MLX SPM packages to lama-mlx target"
      else
        puts "[Podfile] WARNING: lama-mlx target not found in Pods project"
      end
    rescue => e
      puts "[Podfile] ERROR adding MLX packages: #{e.message}"
      puts e.backtrace.first(5).join("\\n")
    end

    # Add framework search path for lama-mlx framework to all aggregate targets
    puts "[Podfile] Adding lama-mlx framework search path to aggregate targets..."
    installer.aggregate_targets.each do |aggregate_target|
      aggregate_target.xcconfigs.each do |config_name, xcconfig|
        framework_search_paths = xcconfig.attributes['FRAMEWORK_SEARCH_PATHS'] || '$(inherited)'
        unless framework_search_paths.include?('$(PODS_CONFIGURATION_BUILD_DIR)/lama-mlx')
          xcconfig.attributes['FRAMEWORK_SEARCH_PATHS'] = "#{framework_search_paths} $(PODS_CONFIGURATION_BUILD_DIR)/lama-mlx"
          puts "[Podfile] Added lama-mlx framework search path to #{aggregate_target.name} (#{config_name})"
        end
      end
    end
`;

    // Inject before the final "end end"
    const modifiedPodfile = podfileContent.replace(
      postInstallEndRegex,
      mlxIntegration + '\n$1'
    );

    config.modResults.contents = modifiedPodfile;
    console.log('[withMLXPodfile] ✅ Added MLX SPM integration to Podfile post_install hook');

    return config;
  });
};

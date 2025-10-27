const { withXcodeProject } = require('@expo/config-plugins');

/**
 * Config plugin to add MLX Swift Package Manager dependencies to the Xcode project
 * NOTE: This only adds SPM packages to the main app target.
 * The lama-mlx pod target needs SPM packages linked via Podfile post_install hook.
 */
module.exports = function withMLXSwiftPackages(config) {
  return withXcodeProject(config, (config) => {
    const xcodeProject = config.modResults;

    console.log('[withMLXSwiftPackages] Adding MLX Swift Package Manager dependencies');

    // Define the SPM packages we need
    // Note: swift-transformers is a transitive dependency of mlx-swift-examples
    // and will be automatically included with the correct version (1.1.0+)
    const packages = [
      {
        repositoryURL: 'https://github.com/ml-explore/mlx-swift',
        repoName: 'mlx-swift',
        version: '0.29.1',
        versionRequirement: {
          kind: 'exactVersion',
          version: '0.29.1'
        },
        productNames: ['MLX', 'MLXNN', 'MLXRandom', 'MLXFast', 'MLXOptimizers', 'MLXFFT', 'MLXLinalg']
      },
      {
        repositoryURL: 'https://github.com/ml-explore/mlx-swift-examples',
        repoName: 'mlx-swift-examples',
        versionRequirement: {
          kind: 'branch',
          branch: 'main'
        },
        productNames: ['MLXLLM', 'MLXLMCommon', 'Hub', 'Tokenizers']
      }
    ];

    // Initialize XCRemoteSwiftPackageReference if it doesn't exist
    if (!xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference']) {
      xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference'] = {};
    }

    // Initialize XCSwiftPackageProductDependency if it doesn't exist
    if (!xcodeProject.hash.project.objects['XCSwiftPackageProductDependency']) {
      xcodeProject.hash.project.objects['XCSwiftPackageProductDependency'] = {};
    }

    // Get PBXProject
    const projectId = Object.keys(xcodeProject.hash.project.objects['PBXProject'])[0];
    if (!xcodeProject.hash.project.objects['PBXProject'][projectId]['packageReferences']) {
      xcodeProject.hash.project.objects['PBXProject'][projectId]['packageReferences'] = [];
    }

    // Get PBXFrameworksBuildPhase
    const buildPhaseId = Object.keys(xcodeProject.hash.project.objects['PBXFrameworksBuildPhase'])[0];
    if (!xcodeProject.hash.project.objects['PBXFrameworksBuildPhase'][buildPhaseId]['files']) {
      xcodeProject.hash.project.objects['PBXFrameworksBuildPhase'][buildPhaseId]['files'] = [];
    }

    packages.forEach(pkg => {
      // Step 1: Add XCRemoteSwiftPackageReference
      const packageReferenceUUID = xcodeProject.generateUuid();
      xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference'][
        `${packageReferenceUUID} /* XCRemoteSwiftPackageReference "${pkg.repoName}" */`
      ] = {
        isa: 'XCRemoteSwiftPackageReference',
        repositoryURL: pkg.repositoryURL,
        requirement: pkg.versionRequirement
      };

      // Step 2: Update PBXProject packageReferences
      xcodeProject.hash.project.objects['PBXProject'][projectId]['packageReferences'].push(
        `${packageReferenceUUID} /* XCRemoteSwiftPackageReference "${pkg.repoName}" */`
      );

      console.log(`[withMLXSwiftPackages] Added package reference: ${pkg.repositoryURL}`);

      // Step 3: Add XCSwiftPackageProductDependency and framework build file for each product
      pkg.productNames.forEach(productName => {
        const packageUUID = xcodeProject.generateUuid();
        xcodeProject.hash.project.objects['XCSwiftPackageProductDependency'][
          `${packageUUID} /* ${productName} */`
        ] = {
          isa: 'XCSwiftPackageProductDependency',
          package: `${packageReferenceUUID} /* XCRemoteSwiftPackageReference "${pkg.repoName}" */`,
          productName: productName
        };

        // Step 4: Add PBXBuildFile entry
        const frameworkUUID = xcodeProject.generateUuid();
        xcodeProject.hash.project.objects['PBXBuildFile'][`${frameworkUUID}_comment`] =
          `${productName} in Frameworks`;
        xcodeProject.hash.project.objects['PBXBuildFile'][frameworkUUID] = {
          isa: 'PBXBuildFile',
          productRef: packageUUID,
          productRef_comment: productName
        };

        // Step 5: Update PBXFrameworksBuildPhase
        xcodeProject.hash.project.objects['PBXFrameworksBuildPhase'][buildPhaseId]['files'].push(
          `${frameworkUUID} /* ${productName} in Frameworks */`
        );

        console.log(`[withMLXSwiftPackages] Added product: ${productName}`);
      });
    });

    console.log('[withMLXSwiftPackages] Completed adding SPM packages to main app target');
    console.log('[withMLXSwiftPackages] NOTE: Pod targets need SPM packages linked via Podfile post_install hook');

    return config;
  });
};

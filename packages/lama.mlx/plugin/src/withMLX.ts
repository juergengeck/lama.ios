import {
  ConfigPlugin,
  withXcodeProject,
  XcodeProject,
} from '@expo/config-plugins';
import path from 'path';
import fs from 'fs';

/**
 * Add SPM packages to the Xcode project and link them to the target.
 */
function addSPMPackages(xcodeProject: XcodeProject, targetUuid: string): void {
  const pbxProject = xcodeProject.pbxProjectSection();
  const projectUuid = Object.keys(pbxProject).find(key => !key.endsWith('_comment')) || '';

  if (!projectUuid) {
    console.warn('[withMLX] Could not find project UUID');
    return;
  }

  // Define SPM packages to add
  const packages = [
    {
      name: 'swift-numerics',
      url: 'https://github.com/apple/swift-numerics.git',
      version: '1.0.2',
      products: ['Numerics']
    },
    {
      name: 'mlx-swift',
      url: 'https://github.com/ml-explore/mlx-swift',
      version: '0.29.1',
      products: ['MLX', 'MLXNN', 'MLXRandom', 'MLXFast', 'MLXOptimizers', 'MLXFFT', 'MLXLinalg']
    },
    {
      name: 'mlx-swift-examples',
      url: 'https://github.com/ml-explore/mlx-swift-examples',
      branch: 'main',
      products: ['MLXLLM', 'MLXLMCommon', 'Hub', 'Tokenizers']
    }
  ];

  console.log('[withMLX] Adding SPM packages to Xcode project');

  for (const pkg of packages) {
    // Add package reference to project
    const packageRefUuid = xcodeProject.generateUuid();

    // Determine requirement based on version or branch
    const requirement = (pkg as any).branch
      ? { kind: 'branch', branch: (pkg as any).branch }
      : { kind: 'exactVersion', version: (pkg as any).version };

    const packageRef = {
      isa: 'XCRemoteSwiftPackageReference',
      repositoryURL: pkg.url,
      requirement
    };

    // Add to project's package references
    if (!pbxProject[projectUuid].packageReferences) {
      pbxProject[projectUuid].packageReferences = [];
    }

    pbxProject[projectUuid].packageReferences.push({
      value: packageRefUuid,
      comment: pkg.name
    });

    // Create the package reference object
    if (!xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference']) {
      xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference'] = {};
    }

    xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference'][packageRefUuid] = packageRef;
    xcodeProject.hash.project.objects['XCRemoteSwiftPackageReference'][`${packageRefUuid}_comment`] = pkg.name;

    console.log(`[withMLX] Added package reference: ${pkg.name}`);

    // Add product dependencies to target
    for (const product of pkg.products) {
      const productDepUuid = xcodeProject.generateUuid();
      const productDep = {
        isa: 'XCSwiftPackageProductDependency',
        package: packageRefUuid,
        productName: product
      };

      // Create product dependency object
      if (!xcodeProject.hash.project.objects['XCSwiftPackageProductDependency']) {
        xcodeProject.hash.project.objects['XCSwiftPackageProductDependency'] = {};
      }

      xcodeProject.hash.project.objects['XCSwiftPackageProductDependency'][productDepUuid] = productDep;
      xcodeProject.hash.project.objects['XCSwiftPackageProductDependency'][`${productDepUuid}_comment`] = product;

      // Add to target's packageProductDependencies
      const nativeTargets = xcodeProject.hash.project.objects['PBXNativeTarget'];
      if (nativeTargets && nativeTargets[targetUuid]) {
        if (!nativeTargets[targetUuid].packageProductDependencies) {
          nativeTargets[targetUuid].packageProductDependencies = [];
        }

        nativeTargets[targetUuid].packageProductDependencies.push({
          value: productDepUuid,
          comment: product
        });

        console.log(`[withMLX] Linked product ${product} to target`);
      }
    }
  }

  console.log('[withMLX] SPM packages added successfully');
}

/**
 * Expo config plugin to add MLX Swift files and SPM packages to the main app target.
 *
 * MLX is an SPM package that can only be accessed from the main app target,
 * not from CocoaPods. This plugin:
 * 1. Adds MLX and Numerics SPM packages to the Xcode project
 * 2. Links the packages to the main app target
 * 3. Adds our Swift implementation files to the main app target
 */
const withMLX: ConfigPlugin = (config) => {
  return withXcodeProject(config, async (config) => {
    const xcodeProject = config.modResults;
    const projectRoot = config.modRequest.projectRoot;
    const platformProjectRoot = config.modRequest.platformProjectRoot;

    // Get the main app target
    const mainTarget = xcodeProject.getFirstTarget();
    if (!mainTarget) {
      throw new Error('[withMLX] Could not find main app target');
    }

    const targetUuid = (mainTarget as any).uuid;
    const targetName = (mainTarget as any).name || 'Unknown';
    console.log(`[withMLX] Found target: ${targetName} (${targetUuid})`);

    // Add SPM packages
    addSPMPackages(xcodeProject, targetUuid);

    // Swift files - manually add to avoid absolute path resolution
    const swiftFiles = [
      { name: 'MLXModule.swift', relativePath: '../packages/lama.mlx/ios/MLXModule.swift' },
      { name: 'LLMEvaluator.swift', relativePath: '../packages/lama.mlx/ios/LLMEvaluator.swift' }
    ];

    console.log('[withMLX] Manually adding MLX Swift files to target with relative paths');

    // Get target's build phase
    const nativeTargets = xcodeProject.hash.project.objects['PBXNativeTarget'];
    const target = nativeTargets[targetUuid];

    // Find Sources build phase
    const buildPhases = xcodeProject.hash.project.objects['PBXSourcesBuildPhase'];
    let sourcesBuildPhase: any;

    for (const phaseUuid in buildPhases) {
      if (phaseUuid.endsWith('_comment')) continue;
      const phase = buildPhases[phaseUuid];
      if (phase && target.buildPhases?.some((bp: any) => bp.value === phaseUuid)) {
        sourcesBuildPhase = phase;
        break;
      }
    }

    if (!sourcesBuildPhase) {
      console.error('[withMLX] Could not find Sources build phase');
      return config;
    }

    // Manually create file references and build files
    for (const file of swiftFiles) {
      // Create PBXFileReference with relative path
      const fileRefUuid = xcodeProject.generateUuid();
      xcodeProject.hash.project.objects['PBXFileReference'] = xcodeProject.hash.project.objects['PBXFileReference'] || {};
      xcodeProject.hash.project.objects['PBXFileReference'][fileRefUuid] = {
        isa: 'PBXFileReference',
        lastKnownFileType: 'sourcecode.swift',
        name: file.name,
        path: file.relativePath,
        sourceTree: '"<group>"'
      };
      xcodeProject.hash.project.objects['PBXFileReference'][`${fileRefUuid}_comment`] = file.name;

      // Create PBXBuildFile
      const buildFileUuid = xcodeProject.generateUuid();
      xcodeProject.hash.project.objects['PBXBuildFile'] = xcodeProject.hash.project.objects['PBXBuildFile'] || {};
      xcodeProject.hash.project.objects['PBXBuildFile'][buildFileUuid] = {
        isa: 'PBXBuildFile',
        fileRef: fileRefUuid
      };
      xcodeProject.hash.project.objects['PBXBuildFile'][`${buildFileUuid}_comment`] = `${file.name} in Sources`;

      // Add to Sources build phase
      sourcesBuildPhase.files = sourcesBuildPhase.files || [];
      sourcesBuildPhase.files.push({
        value: buildFileUuid,
        comment: `${file.name} in Sources`
      });

      console.log(`[withMLX]   ✓ Added ${file.name} with relative path`);
    }

    return config;
  });
};

export default withMLX;

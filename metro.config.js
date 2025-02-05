const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const fs = require('fs');

// Find the project and workspace roots
const projectRoot = __dirname;
const workspaceRoot = path.resolve(__dirname, '..');

// Check if isomorphic-gecko exists in workspace
const isomorphicGeckoWorkspacePath = path.resolve(workspaceRoot, 'isomorphic-gecko');
const hasWorkspaceIsomorphicGecko = fs.existsSync(isomorphicGeckoWorkspacePath);

const defaultConfig = getDefaultConfig(__dirname);

module.exports = {
  ...defaultConfig,
  watchFolders: [
    projectRoot,
    path.resolve(workspaceRoot, 'one.core'),
    path.resolve(workspaceRoot, 'one.models'),
    path.resolve(workspaceRoot, 'one.leute'),
    path.resolve(workspaceRoot, 'one.lama.mlx'),
    ...(hasWorkspaceIsomorphicGecko ? [isomorphicGeckoWorkspacePath] : [])
  ],
  resolver: {
    ...defaultConfig.resolver,
    sourceExts: [...defaultConfig.resolver.sourceExts, 'json'],
    extraNodeModules: {
      '@app': path.resolve(projectRoot, 'app'),
      '@src': path.resolve(projectRoot, 'src'),
      '@': path.resolve(projectRoot, 'src'),
      '@refinio/one.core': path.resolve(workspaceRoot, 'one.core'),
      '@refinio/one.models': path.resolve(workspaceRoot, 'one.models'),
      '@refinio/one.leute': path.resolve(workspaceRoot, 'one.leute'),
      '@refinio/one.lama.mlx': path.resolve(workspaceRoot, 'one.lama.mlx'),
      'expo-asset': path.resolve(projectRoot, 'node_modules/expo-asset'),
      'isomorphic-gecko': hasWorkspaceIsomorphicGecko 
        ? isomorphicGeckoWorkspacePath 
        : path.resolve(projectRoot, 'node_modules/isomorphic-gecko'),
      'entities/lib/maps/entities.json': path.resolve(__dirname, 'node_modules/entities/lib/maps/entities.json')
    },
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'one.core/node_modules'),
      path.resolve(workspaceRoot, 'one.models/node_modules'),
      path.resolve(workspaceRoot, 'one.leute/node_modules'),
      path.resolve(workspaceRoot, 'one.lama.mlx/node_modules'),
      workspaceRoot
    ],
    unstable_enableSymlinks: true,
    unstable_enablePackageExports: true,
    disableHierarchicalLookup: true
  }
};
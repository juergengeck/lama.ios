/**
 * Metro configuration for React Native with Expo
 * https://github.com/facebook/react-native
 *
 * @format
 */
const path = require('path');
const { getDefaultConfig } = require('@expo/metro-config');
const fs = require('fs');

// Find the project and workspace roots
const projectRoot = __dirname;
const workspaceRoot = path.resolve(__dirname, '..');

// Check if isomorphic-gecko exists in workspace
const isomorphicGeckoWorkspacePath = path.resolve(workspaceRoot, 'isomorphic-gecko');
const hasWorkspaceIsomorphicGecko = fs.existsSync(isomorphicGeckoWorkspacePath);

// Path to npm package llama.rn
const llamaRNPath = path.join(projectRoot, 'node_modules/llama.rn');
console.log('Metro config: Project root is', projectRoot);

// Helper to only include paths that actually exist
const includeIfExists = (dirPath) => {
  return fs.existsSync(dirPath) ? [dirPath] : [];
};

const config = getDefaultConfig(projectRoot);

// Explicitly find react-native path
const reactNativePath = path.resolve(projectRoot, 'node_modules/react-native');
console.log('Metro config: React Native path is', reactNativePath);

// Adjust the Metro configuration to properly handle modules
// This is necessary for proper ES modules support
config.resolver.extraNodeModules = {
  // Symlink to the actual node_modules location
  ...config.resolver.extraNodeModules,
  '@app': path.resolve(projectRoot, 'app'),
  '@src': path.resolve(projectRoot, 'src'),
  '@': path.resolve(projectRoot, 'src'),
  // Workspace development: prioritize local packages when available
  '@refinio/one.core': path.resolve(workspaceRoot, 'one.core'),
  '@refinio/one.models': path.resolve(workspaceRoot, 'one.models'),
  'expo-asset': path.resolve(projectRoot, 'node_modules/expo-asset'),
  'isomorphic-gecko': hasWorkspaceIsomorphicGecko 
    ? isomorphicGeckoWorkspacePath 
    : path.resolve(projectRoot, 'node_modules/isomorphic-gecko'),
  'entities/lib/maps/entities.json': path.resolve(__dirname, 'node_modules/entities/lib/maps/entities.json'),
  // Ensure llama.rn resolves to the npm package
  'llama.rn': llamaRNPath,
  'events': path.resolve(projectRoot, 'node_modules/events'),
  // Explicitly include react-native to ensure proper resolution
  'react-native': reactNativePath,
  'react': path.resolve(projectRoot, 'node_modules/react')
};

// Force Metro to prioritize extraNodeModules mappings over node_modules discovery
// This ensures consistent resolution to workspace packages
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
];

// Ensure consistent module resolution to prevent dual-path resolution
config.resolver.resolverMainFields = ['react-native', 'browser', 'main'];
config.resolver.platforms = ['ios', 'android', 'native', 'web'];

// Add resolver configuration to handle workspace packages consistently
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // For @refinio packages, ensure we always resolve to the workspace version
  // This prevents Metro from mixing workspace and node_modules versions
  if (moduleName.startsWith('@refinio/one.core') || moduleName.startsWith('@refinio/one.models')) {
    const workspacePath = moduleName.startsWith('@refinio/one.core') 
      ? path.resolve(workspaceRoot, 'one.core')
      : path.resolve(workspaceRoot, 'one.models');
    
    // Check if this is a submodule import like '@refinio/one.core/lib/...'
    if (moduleName.includes('/lib/')) {
      const subPath = moduleName.split('/lib/')[1];
      const fullPath = path.join(workspacePath, 'lib', subPath);
      
      // Return the resolved path to ensure consistent resolution
      return {
        filePath: fullPath,
        type: 'sourceFile'
      };
    }
  }
  
  // Fall back to default resolution for all other modules
  return context.resolveRequest(context, moduleName, platform);
};

// Add the paths for our sibling projects - only include directories that exist
config.watchFolders = [
  // This allows Metro to resolve modules from these directories
  ...config.watchFolders || [],
  ...includeIfExists(path.resolve(projectRoot, '..', 'one.core')),
  ...includeIfExists(path.resolve(projectRoot, '..', 'one.models')),
  ...includeIfExists(path.resolve(projectRoot, '..', 'one.leute')),
  ...includeIfExists(llamaRNPath),
  ...includeIfExists(path.resolve(workspaceRoot, 'one.core')),
  ...includeIfExists(path.resolve(workspaceRoot, 'one.models')),
  ...(hasWorkspaceIsomorphicGecko ? [isomorphicGeckoWorkspacePath] : []),
  // Watch the platform target directories
  path.resolve(__dirname, 'ios'),
  path.resolve(__dirname, 'android'),
];

// Fix: Make sure we're using a resolver that supports ESM properly
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

// Ensure the metro minifier properly handles ES modules
config.transformer.minifierConfig = {
  ...config.transformer.minifierConfig,
  ecma: 8, // ES2017 support
  keep_classnames: true,
  keep_fnames: true,
  module: true, // Preserve ES modules
  toplevel: true,
};

// Enable source extensions for all module types
config.resolver.sourceExts = [...new Set([
  ...config.resolver.sourceExts || [],
  'jsx', 'js', 'ts', 'tsx', 'json',
])];

module.exports = config;

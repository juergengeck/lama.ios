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

// Check if workspace packages exist
const hasWorkspaceOneCore = fs.existsSync(path.resolve(workspaceRoot, 'one.core'));
const hasWorkspaceOneModels = fs.existsSync(path.resolve(workspaceRoot, 'one.models'));
const hasWorkspaceIsomorphicGecko = fs.existsSync(path.resolve(workspaceRoot, 'isomorphic-gecko'));

console.log('Metro config: Project root is', projectRoot);
console.log('Metro config: React Native path is', path.resolve(projectRoot, 'node_modules/react-native'));

// Helper to only include paths that actually exist
const includeIfExists = (dirPath) => {
  return fs.existsSync(dirPath) ? [dirPath] : [];
};

// Get the default Expo configuration
const config = getDefaultConfig(projectRoot);

// Configure resolver for workspace packages and Node.js compatibility
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@app': path.resolve(projectRoot, 'app'),
  '@src': path.resolve(projectRoot, 'src'),
  '@': path.resolve(projectRoot, 'src'),
  // Prevent Node.js packages from being bundled - use platform abstractions instead
  'ws': false, // Use one.core WebSocket platform abstraction
  'url': false, // Use React Native URL implementation
  'fs': false, // Not available in React Native
  'path': false, // Use React Native path implementation
  'crypto': false, // Use one.core crypto platform abstraction
};

// Add proper module resolution for @refinio packages
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot),
];

// Configure resolverMainFields to prioritize the correct entry points
config.resolver.resolverMainFields = ['react-native', 'browser', 'main'];

// Add platform extensions
config.resolver.platforms = ['ios', 'android', 'native', 'web'];

// DO NOT resolve from workspace - this is causing the double-initialization issue
// if (hasWorkspaceOneModels) {
//   config.resolver.extraNodeModules['@refinio/one.models'] = path.resolve(workspaceRoot, 'one.models');
// }
if (hasWorkspaceIsomorphicGecko) {
  config.resolver.extraNodeModules['isomorphic-gecko'] = path.resolve(workspaceRoot, 'isomorphic-gecko');
}

// Watch workspace folders for development
config.watchFolders = [
  ...config.watchFolders || [],
  ...includeIfExists(path.resolve(workspaceRoot, 'one.core')),
  ...includeIfExists(path.resolve(workspaceRoot, 'one.models')),
  ...includeIfExists(path.resolve(workspaceRoot, 'one.leute')),
  ...(hasWorkspaceIsomorphicGecko ? [path.resolve(workspaceRoot, 'isomorphic-gecko')] : []),
];

// Enhanced transformer configuration for better ES module support
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: true,
    inlineRequires: true,
  },
});

module.exports = config;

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

// Find the paths for the target (built) modules, not the staging areas
const iosLlamaPath = path.join(projectRoot, 'ios/llama.rn');
const androidLlamaPath = path.join(projectRoot, 'android/app/src/main/java/com/rnllama');
console.log('Metro config: iOS Llama path is', iosLlamaPath);
console.log('Metro config: Android Llama path is', androidLlamaPath);

const config = getDefaultConfig(projectRoot);

// Log some debug info about the config
console.log('Metro config: Project root is', projectRoot);

// Create directories if they don't exist to prevent Metro errors
const ensureDirectoryExists = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`Created directory: ${dirPath}`);
  }
};

// Ensure needed directories exist
// This prevents Metro from failing when it tries to watch non-existent directories
[iosLlamaPath, path.join(projectRoot, 'ios/UDPModule'), path.join(projectRoot, 'ios/UDPDirectModule')].forEach(ensureDirectoryExists);

// Adjust the Metro configuration to properly handle modules
// This is necessary for proper ES modules support
config.resolver.extraNodeModules = {
  // Symlink to the actual node_modules location
  ...config.resolver.extraNodeModules,
  'llama-rn': iosLlamaPath, // Reference the built iOS module directory
  '@app': path.resolve(projectRoot, 'app'),
  '@src': path.resolve(projectRoot, 'src'),
  '@': path.resolve(projectRoot, 'src'),
  '@refinio/one.core': path.resolve(workspaceRoot, 'one.core'),
  '@refinio/one.models': path.resolve(workspaceRoot, 'one.models'),
  'expo-asset': path.resolve(projectRoot, 'node_modules/expo-asset'),
  'isomorphic-gecko': hasWorkspaceIsomorphicGecko 
    ? isomorphicGeckoWorkspacePath 
    : path.resolve(projectRoot, 'node_modules/isomorphic-gecko'),
  'entities/lib/maps/entities.json': path.resolve(__dirname, 'node_modules/entities/lib/maps/entities.json'),
  // Use the iOS path for llama-module reference
  '@lama/llama-module': iosLlamaPath,
  'events': path.resolve(projectRoot, 'node_modules/events')
};

// Add the paths for our sibling projects
config.watchFolders = [
  // This allows Metro to resolve modules from these directories
  ...config.watchFolders || [],
  path.resolve(projectRoot, '..', 'one.core'),
  path.resolve(projectRoot, '..', 'one.models'),
  path.resolve(projectRoot, '..', 'one.leute'),
  iosLlamaPath,
  androidLlamaPath,
  path.resolve(workspaceRoot, 'one.core'),
  path.resolve(workspaceRoot, 'one.models'),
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

// Emit source maps for easier debugging
config.transformer.sourceExts = ['jsx', 'js', 'ts', 'tsx', 'json']; 

module.exports = config;
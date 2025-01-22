const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const fs = require('fs');

// Find the project and workspace roots
const projectRoot = __dirname;
const workspaceRoot = path.resolve(__dirname, '..');

// Check if isomorphic-gecko exists in workspace
const isomorphicGeckoWorkspacePath = path.resolve(workspaceRoot, 'isomorphic-gecko');
const hasWorkspaceIsomorphicGecko = fs.existsSync(isomorphicGeckoWorkspacePath);

const config = getDefaultConfig(projectRoot);

// 1. Watch all files in the monorepo
config.watchFolders = [
  projectRoot,
  path.resolve(workspaceRoot, 'one.core'),
  path.resolve(workspaceRoot, 'one.models'),
  path.resolve(workspaceRoot, 'one.leute'),
  // Only add workspace isomorphic-gecko if it exists
  ...(hasWorkspaceIsomorphicGecko ? [isomorphicGeckoWorkspacePath] : [])
];

// 2. Configure module resolution paths
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'one.core/node_modules'),
  path.resolve(workspaceRoot, 'one.models/node_modules'),
  path.resolve(workspaceRoot, 'one.leute/node_modules'),
  workspaceRoot
];

// 3. Configure module aliases and resolution
config.resolver.extraNodeModules = {
  '@app': path.resolve(projectRoot, 'app'),
  '@src': path.resolve(projectRoot, 'src'),
  '@': path.resolve(projectRoot, 'src'),
  '@refinio/one.core': path.resolve(workspaceRoot, 'one.core'),
  '@refinio/one.models': path.resolve(workspaceRoot, 'one.models'),
  '@refinio/one.leute': path.resolve(workspaceRoot, 'one.leute'),
  // Use workspace version if available, otherwise fall back to node_modules
  'isomorphic-gecko': hasWorkspaceIsomorphicGecko 
    ? isomorphicGeckoWorkspacePath 
    : path.resolve(projectRoot, 'node_modules/isomorphic-gecko')
};

// 4. Enable symlinks and package exports
config.resolver.unstable_enableSymlinks = true;
config.resolver.unstable_enablePackageExports = true;

// 5. Custom resolver for handling relative paths
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Handle relative paths to isomorphic-gecko
  if (moduleName.includes('isomorphic-gecko')) {
    const targetPath = hasWorkspaceIsomorphicGecko
      ? isomorphicGeckoWorkspacePath
      : path.resolve(projectRoot, 'node_modules/isomorphic-gecko');
      
    // Handle both relative and absolute paths
    const relativePath = moduleName.includes('../../../../../isomorphic-gecko')
      ? moduleName.replace('../../../../../isomorphic-gecko', targetPath)
      : moduleName.includes('isomorphic-gecko/node')
        ? path.resolve(targetPath, 'node')
        : null;
        
    if (relativePath) {
      return {
        filePath: relativePath,
        type: 'sourceFile',
      };
    }
  }
  
  // Let Metro handle other cases
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
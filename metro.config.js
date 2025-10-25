// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

// Add external packages for Metro to watch
const watchFolders = [
  path.resolve(projectRoot, '../lama.core'),
  path.resolve(projectRoot, '../chat.core'),
];

module.exports = {
  ...config,
  projectRoot,
  watchFolders,
  resolver: {
    ...config.resolver,
    // Enable package exports for @lama/core and @chat/core
    unstable_enablePackageExports: true,
    unstable_enableSymlinks: false,
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(projectRoot, '../lama.core/node_modules'),
      path.resolve(projectRoot, '../chat.core/node_modules'),
    ],
    extraNodeModules: {
      buffer: require.resolve('buffer'),
      '@lama/core': path.resolve(projectRoot, '../lama.core'),
      '@chat/core': path.resolve(projectRoot, '../chat.core'),
    },
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@src': path.resolve(__dirname, 'src'),
      '@app': path.resolve(__dirname, 'app'),
    },
  },
};
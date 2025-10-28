// Export a function that receives the config from Expo
module.exports = ({ config }) => {
  // Set up plugins array if it doesn't exist
  if (!config.plugins) {
    config.plugins = [];
  }

  // Add expo-secure-store plugin
  config.plugins.push('expo-secure-store');

  // Add Expo configure fix plugin to prevent sandbox errors
  config.plugins.push('./plugins/withExpoConfigureFix');

  // MLX support is now handled by the ./packages/lama.mlx/plugin config plugin
  // registered in app.json. The old plugins below have been removed to avoid conflicts:
  // - ./plugins/withMLX (duplicate file addition)
  // - ./plugins/withMLXSwiftPackages (redundant, SPM declared in expo-module.config.json)
  // - ./plugins/withMLXPodfile (corrupts project)

  return config;
};
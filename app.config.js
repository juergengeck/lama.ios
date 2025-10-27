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

  // Add MLX plugin for Apple MLX Framework support
  config.plugins.push('./plugins/withMLX');

  // Add MLX Swift Package Manager dependencies
  config.plugins.push('./plugins/withMLXSwiftPackages');

  // Add MLX Podfile integration for lama-mlx pod target
  // DISABLED: This plugin corrupts Pods.xcodeproj by adding SPM to CocoaPods target
  // config.plugins.push('./plugins/withMLXPodfile');

  return config;
};
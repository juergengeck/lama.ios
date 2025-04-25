const withLlamaRnFix = config => {
  // Make sure we have a plugins array
  if (!config.plugins) {
    config.plugins = [];
  }

  // No custom configuration needed anymore since we're using the npm package directly
  // This plugin now exists only to maintain compatibility with existing app.config.js

  // Setup specific iOS configuration if needed
  if (!config.ios) {
    config.ios = {};
  }

  // Add any necessary iOS-specific configuration
  if (!config.ios.infoPlist) {
    config.ios.infoPlist = {};
  }

  // Add necessary permissions for llama.rn
  config.ios.infoPlist.UIFileSharingEnabled = true;

  // Add Android configuration if needed
  if (!config.android) {
    config.android = {};
  }

  return config;
};

module.exports = withLlamaRnFix; 
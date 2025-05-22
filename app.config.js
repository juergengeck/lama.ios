const withUDPDirectModule = require('./plugins/udp-direct-module-plugin');
const { withRNDeprecationFix, withPodfileFixForFrameworkIssues, withFollyCoroutinesFix } = require('./plugins');
// Remove all "fix" plugins that try to patch React Native internals
const withLlamaRnPlugin = require('./llama-rn-plugin');

// Export a function that receives the config from Expo
module.exports = ({ config }) => {
  // Add only our custom modules, don't try to patch React Native
  config = withUDPDirectModule(config);
  config = withLlamaRnPlugin(config);
  
  // Set up plugins array if it doesn't exist
  if (!config.plugins) {
    config.plugins = [];
  }
  
  // Ensure RCTDeprecation header search paths are patched for Interface Builder
  config.plugins.push(withRNDeprecationFix);
  config.plugins.push(withPodfileFixForFrameworkIssues);
  
  // Add the folly coroutine fix - critical for build to succeed
  config.plugins.push(withFollyCoroutinesFix);
  
  return config;
}; 
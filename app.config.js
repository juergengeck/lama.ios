const withUDPModule = require('./plugins/udp-module-plugin');
const withUDPDirectModule = require('./plugins/udp-direct-module-plugin');
const withLlamaRnFix = require('./plugins/withLlamaFix');
const withUdpFix = require('./plugins/withUdpFix');

// Export a function that receives the config from Expo
module.exports = ({ config }) => {
  // Apply specific fixes first
  config = withLlamaRnFix(config);
  config = withUdpFix(config);

  // Then apply the main module plugins
  config = withUDPModule(config);
  config = withUDPDirectModule(config);

  // Set up plugins array if it doesn't exist
  if (!config.plugins) {
    config.plugins = [];
  }
  
  // Remove any reference to llama.rn from plugins as it's not a valid plugin
  // and is now handled by its own dedicated plugin withLlamaRnFix.
  config.plugins = config.plugins.filter(plugin => {
    if (typeof plugin === 'string') {
      return plugin !== 'llama.rn';
    }
    if (Array.isArray(plugin) && plugin.length > 0 && typeof plugin[0] === 'string') {
      return plugin[0] !== 'llama.rn';
    }
    return true;
  });

  // Ensure we only add expo-camera once
  if (!config.plugins.some(plugin => 
    typeof plugin === 'string' && plugin === 'expo-camera')) {
    config.plugins.push('expo-camera');
  }

  // Log the final configuration for debugging
  console.log('Final Expo configuration:');
  console.log('Plugins:', config.plugins.length);
  
  return config;
}; 
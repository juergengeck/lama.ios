const withUDPModule = require('./udp-module-plugin');
const withUDPDirectModule = require('./udp-direct-module-plugin');
const withLlamaRnFix = require('./llama-rn-plugin');

// Export a function that receives the config from Expo
module.exports = ({ config }) => {
  // Apply the UDPModule plugin to the config
  config = withUDPModule(config);
  
  // Then apply the UDPDirectModule plugin
  config = withUDPDirectModule(config);

  // Apply llama.rn configuration
  config = withLlamaRnFix(config);

  // Set up plugins array if it doesn't exist
  if (!config.plugins) {
    config.plugins = [];
  }
  
  // Remove any reference to llama.rn from plugins as it's not a valid plugin
  config.plugins = config.plugins.filter(plugin => {
    return typeof plugin === 'string' ? plugin !== 'llama.rn' : true;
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